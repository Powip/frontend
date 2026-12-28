import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import axios from "@/lib/axiosAuth";
import { trackShalomMassive } from "@/services/shalomService";
import GuideDetailsModal from "../GuideDetailsModal";

type ShalomProps = { open: boolean; orders: { id: string }[]; guiasV23?: { pending: number; vencidos?: ReadonlySet<string> } | null };
const shalom: { props: ShalomProps | null } = { props: null };

jest.mock("@/components/order-labels/useOrderLabelPrint", () => ({
  useOrderLabelPrint: () => ({ enabled: false, open: jest.fn(), close: jest.fn(), dialog: null, currentTab: () => null }),
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/api", () => ({ API: { courier: "https://courier.test", integrations: "https://integrations.test", ventas: "https://ventas.test" } }));
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), patch: jest.fn(), post: jest.fn(), delete: jest.fn() } }));
jest.mock("@/services/shalomService", () => ({ trackShalomMassive: jest.fn() }));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), warning: jest.fn(), success: jest.fn(), info: jest.fn() } }));
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => true }));
jest.mock("@/hooks/useInvalidateBusinessData", () => ({ useInvalidateBusinessData: () => jest.fn() }));
jest.mock("@/components/operaciones/estado-manual/NotaMarcado", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  DialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock("@/components/modals/PaymentVerificationModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/shalom/SendToShalomModal", () => ({
  __esModule: true,
  default: (props: ShalomProps) => {
    shalom.props = props;
    return props.open ? <div data-testid="shalom-pro">{props.orders.map((o) => o.id).join(",")}</div> : null;
  },
}));
jest.mock("@/components/olva/send-to-olva/SendToOlvaModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/aliclik/SendToAliclikGuideModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/eva/SendToEvaGuideModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/modals/ShalomShippingLabelsModal", () => ({ __esModule: true, default: () => null }));

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const ids = ["vencido", "vigente", "verificar"];
const pedido = (id: string) => ({
  id, orderId: id, companyId: "company-1", orderNumber: `PED-${id}`, status: "EN_ENVIO", grandTotal: 100,
  shalomStatus: id === "verificar" ? "FALLIDO" : "PENDIENTE",
  externalTrackingNumber: { vencido: "11111111", vigente: "22222222" }[id] ?? null,
  shippingCode: id === "verificar" ? null : "AAAA", shippingOffice: "TACNA",
  customer: { fullName: "Cliente", phoneNumber: "999999999", address: "Dirección" }, payments: [],
  items: [{ productName: "Producto", sku: "P", quantity: 1, unitPrice: 100, trackingMode: "NONE" }],
});
const registro = (over: object) => ({
  id: "r", orderId: "vigente", intento: 1, origen: "api", estado: "vigente", numeroGuia: null, codigo: null, oficina: null,
  costoEnvio: null, errorMensaje: null, creadoEn: ago(2), ...over,
});
const historial = [
  registro({ id: "r1", orderId: "verificar", estado: "por_verificar", errorMensaje: "sin respuesta" }),
  registro({ id: "r3", intento: 2, origen: "manual", numeroGuia: "22222222", codigo: "AAAA", oficina: "TACNA", costoEnvio: "12.50" }),
  registro({ id: "r2", estado: "anulado", numeroGuia: "33333333", codigo: "BBBB" }),
];
const track = (statusKey: string) => ({ data: { statusKey, registeredAt: ago(30), syncedAt: ago(0) } });

async function setup() {
  render(<GuideDetailsModal open guideId="guide-1" onClose={jest.fn()} />);
  await screen.findByText("Por verificar");
  await screen.findByText("Registro vencido");
}

beforeEach(() => {
  jest.clearAllMocks();
  shalom.props = null;
  jest.mocked(useAuth).mockReturnValue({
    auth: { accessToken: "t", company: { id: "company-1", name: "Empresa", stores: [] }, user: { id: "u" } },
  } as unknown as ReturnType<typeof useAuth>);
  process.env.NEXT_PUBLIC_API_VENTAS = "https://ventas.test";
  process.env.NEXT_PUBLIC_API_COURIER = "https://courier.test";
  jest.mocked(axios.get).mockImplementation(async (url) => {
    const target = String(url);
    if (target.endsWith("/registros")) return { data: { registros: historial } };
    if (target.includes("shipping-guides"))
      return { data: { id: "guide-1", companyId: "company-1", guideNumber: "GE-1", storeId: "s", courierName: "Shalom", orderIds: ids, status: "APROBADA", created_at: ago(40), updated_at: ago(40) } };
    return { data: pedido(target.match(/manual\/([^/]+)\/receipt/)![1]) };
  });
  jest.mocked(trackShalomMassive).mockResolvedValue([
    { orderNumber: "11111111", statusKey: "origen", registeredAt: ago(30), syncedAt: ago(1) },
    { orderNumber: "22222222", statusKey: "registrado", registeredAt: ago(2), syncedAt: ago(1) },
  ] as never);
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

/** FEAT-43 T1c — historial de guías, registros vencidos y sin confirmar. */
describe("GuideDetailsModal · historial de guías de Shalom (v2.3)", () => {
  it("el vencido cuenta como pendiente; el que está por verificar no se registra ni se quita", async () => {
    await setup();
    expect(screen.getByRole("region", { name: "Pedidos por registrar en Shalom" })).toHaveTextContent("1 pedido no salió en Shalom.");
    expect(screen.getAllByTitle("Desvincular pedido de esta guía")).toHaveLength(1);
    expect(screen.queryByTitle("Reintentar envío a Shalom")).not.toBeInTheDocument();
  });

  it("antes de registrar un vencido consulta a Shalom y lo manda como guía nueva", async () => {
    jest.mocked(axios.post).mockResolvedValue(track("origen"));
    await setup();
    fireEvent.click(screen.getByRole("button", { name: "Registrar en Shalom (1)" }));
    expect(await screen.findByTestId("shalom-pro")).toHaveTextContent(/^vencido$/);
    expect(axios.post).toHaveBeenCalledWith("https://integrations.test/shalom/track", expect.objectContaining({ orderNumber: "11111111", refresh: true }));
    expect([...shalom.props!.guiasV23!.vencidos!]).toEqual(["vencido"]);
  });

  it.each([["transito", "info"], ["", "warning"]] as const)("si Shalom responde «%s» no abre el envío", async (estado, aviso) => {
    jest.mocked(axios.post).mockResolvedValue(track(estado));
    await setup();
    fireEvent.click(screen.getByRole("button", { name: "Registrar en Shalom (1)" }));
    await waitFor(() => expect(toast[aviso]).toHaveBeenCalledWith(expect.stringContaining("PED-vencido")));
    expect(screen.queryByTestId("shalom-pro")).not.toBeInTheDocument();
  });

  it("por verificar: se confirma que no se creó y se recarga la guía", async () => {
    jest.mocked(axios.post).mockResolvedValue({ data: {} });
    await setup();
    fireEvent.click(screen.getByRole("button", { name: "No se creó" }));
    expect(axios.post).not.toHaveBeenCalled();
    jest.mocked(axios.get).mockClear();
    fireEvent.click(await screen.findByRole("button", { name: "Sí, no se creó" }));
    await waitFor(() => expect(axios.post).toHaveBeenCalledWith("https://courier.test/shipping-guides/guide-1/registros/verificar/no-creada"));
    await waitFor(() => expect(axios.get).toHaveBeenCalled());
  });

  it("Datos de Tracking es solo lectura en Shalom y dice dónde se corrige", async () => {
    await setup();
    await act(async () => fireEvent.click(screen.getByText("PED-vigente")));
    expect(screen.getByDisplayValue("22222222")).toHaveAttribute("readonly");
    expect(screen.getByDisplayValue("TACNA")).toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: "Guardar Tracking" })).not.toBeInTheDocument();
    expect(screen.getByText(/Solo lectura/)).toBeInTheDocument();
  });

  /** Registro del pedido «vigente» con los datos que suma el servidor en C2. */
  const conRegistro = (over: object) => {
    const previo = jest.mocked(axios.get).getMockImplementation()!;
    jest.mocked(axios.get).mockImplementation(async (url, config) =>
      String(url).endsWith("/registros")
        ? { data: { registros: [historial[0], registro({ id: "r3", origen: "manual", numeroGuia: "22222222", codigo: "AAAA", ingresoEn: null, vencidoEn: null, consultaShalom: "pendiente", ...over })] } }
        : previo(url, config),
    );
  };

  it("el que marcó el servidor también está vencido: cuenta como pendiente y no se corrige ni se elimina", async () => {
    conRegistro({ vencidoEn: ago(1), venceEn: ago(1) });
    render(<GuideDetailsModal open guideId="guide-1" onClose={jest.fn()} />);
    await waitFor(() => expect(screen.getAllByText("Registro vencido")).toHaveLength(2));
    expect(screen.getByRole("button", { name: "Registrar en Shalom (2)" })).toBeInTheDocument();
    expect(screen.queryByText(/Volver a registrar: disponible/)).not.toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByText("PED-vigente")));
    expect(screen.getByText("Guías de Shalom (1)")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Corregir" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Eliminar" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Trayendo de API/)).not.toBeInTheDocument();
  });

  /** `vigente` lo marcó el servidor; `vencido` solo lo calcula la pantalla. */
  const registrarLosDos = async (segunShalom: Record<string, string>) => {
    conRegistro({ vencidoEn: ago(1), venceEn: ago(1) });
    jest.mocked(axios.post).mockImplementation(async (_url, body) => track(segunShalom[(body as { orderNumber: string }).orderNumber]));
    render(<GuideDetailsModal open guideId="guide-1" onClose={jest.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Registrar en Shalom (2)" }));
  };

  it("si Shalom ya borró la guía, alcanza con que el servidor la haya dado por vencida", async () => {
    await registrarLosDos({ "11111111": "", "22222222": "" });
    await screen.findByTestId("shalom-pro");
    expect([...shalom.props!.guiasV23!.vencidos!]).toEqual(["vigente"]);
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining("PED-vencido"));
  });

  it("si ya ingresó no se registra otra vez, aunque el servidor la haya dado por vencida", async () => {
    await registrarLosDos({ "11111111": "origen", "22222222": "transito" });
    await screen.findByTestId("shalom-pro");
    expect([...shalom.props!.guiasV23!.vencidos!]).toEqual(["vencido"]);
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining("PED-vigente"));
  });

  it("si Shalom ya movió el paquete no se da por vencido", async () => {
    conRegistro({ vencidoEn: ago(1) });
    jest.mocked(trackShalomMassive).mockResolvedValue([
      { orderNumber: "11111111", statusKey: "origen", registeredAt: ago(30), syncedAt: ago(1) },
      { orderNumber: "22222222", statusKey: "transito", registeredAt: ago(30), syncedAt: ago(1) },
    ] as never);
    await setup();
    expect(screen.getByRole("button", { name: "Registrar en Shalom (1)" })).toBeInTheDocument();
  });

  it("muestra a qué hora vence, en hora de Lima, y que el costo está por llegar", async () => {
    const venceEn = new Date(Date.now() + 5 * 3_600_000);
    conRegistro({ venceEn: venceEn.toISOString() });
    await setup();
    const lima = new Date(venceEn.getTime() - 5 * 3_600_000).toISOString();
    const hora = `${lima.slice(8, 10)}/${lima.slice(5, 7)} ${lima.slice(11, 16)}`;
    expect(await screen.findByText(`Guía Shalom 22222222. Vence ${hora}, si no ingresa antes`)).toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByText("PED-vigente")));
    expect(screen.getByText(new RegExp(`Envío: Trayendo de API · Vence ${hora}`))).toBeInTheDocument();
  });

  it("si ya ingresó no muestra vencimiento; si Shalom no la encuentra, lo dice", async () => {
    conRegistro({ venceEn: ago(-5), ingresoEn: ago(1), consultaShalom: "no_encontrada" });
    await setup();
    await act(async () => fireEvent.click(screen.getByText("PED-vigente")));
    expect(screen.getByText(/Envío — · No encontrada en Shalom/)).toBeInTheDocument();
    expect(screen.queryByText(/Vence /)).not.toBeInTheDocument();
  });

  it("al desplegar muestra las guías y deja corregir o eliminar la escrita a mano", async () => {
    jest.mocked(axios.patch).mockResolvedValue({ data: {} });
    jest.mocked(axios.delete).mockRejectedValue({ response: { data: { message: "Este pedido ya ingresó a Shalom." } } });
    await setup();
    await act(async () => fireEvent.click(screen.getByText("PED-vigente")));
    expect(screen.getByText("Guías de Shalom (2)")).toBeInTheDocument();
    expect(screen.getByText("33333333 · BBBB")).toHaveClass("line-through");
    expect(screen.getByText(/A mano · TACNA · Envío S\/ 12\.50/)).toBeInTheDocument();
    // Un ms-courier anterior no manda los datos de C2: la fila queda como antes.
    expect(screen.queryByText(/Trayendo de API|Vence /)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Eliminar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Eliminar guía" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Este pedido ya ingresó a Shalom."));

    fireEvent.click(await screen.findByRole("button", { name: "Corregir" }));
    fireEvent.change(screen.getByLabelText("Número de guía"), { target: { value: "44444444" } });
    fireEvent.change(screen.getByLabelText("Clave (opcional)"), { target: { value: "4821" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar guía" }));
    await waitFor(() =>
      expect(axios.patch).toHaveBeenCalledWith("https://courier.test/shipping-guides/guide-1/registros/vigente/manual", {
        numero: "44444444", codigo: "AAAA", oficina: "TACNA", clave: "4821",
      }),
    );
  });
});

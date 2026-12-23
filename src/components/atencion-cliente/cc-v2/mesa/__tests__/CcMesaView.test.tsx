import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { MesaItem, MesaResponse } from "@/services/atencionClienteService";

jest.mock("@/hooks/useCcMesa", () => ({ useCcMesa: jest.fn() }));
jest.mock("@/hooks/useCrmOrderPanel", () => ({ useStorePolicy: jest.fn() }));
jest.mock("@/hooks/useSaleLifecycleRouting", () => ({ useSaleLifecycleRouting: () => async () => false }));
jest.mock("@/components/registrar-venta/SaleUnitLifecycleModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/orders/OrderDetailModal", () => ({ useOrderDetailModal: () => ({ openOrderDetail: jest.fn() }) }));
jest.mock("@/components/atencion-cliente/cc-v2/mesa/CcMesaChat", () => ({
  CcMesaChat: ({ item }: { item: MesaItem }) => <div data-testid="mesa-chat">{item.order.orderNumber}</div>,
}));
jest.mock("@/components/atencion-cliente/cc-v2/mesa/CcMesaHistorial", () => ({ CcMesaHistorial: () => null }));
jest.mock("@/components/atencion-cliente/cc-v2/DatosIncompletosBlock", () => ({ DatosIncompletosBlock: () => null }));
jest.mock("@/components/atencion-cliente/cc-v2/CcShalomAgencyPicker", () => ({ CcShalomAgencyPicker: () => null }));
jest.mock("@/components/atencion-cliente/cc-v2/CcSaleConfirmationPanel", () => ({
  CcSaleConfirmationPanel: () => <div data-testid="confirm-panel" />,
}));
jest.mock("@/services/atencionClienteService", () => ({
  ...jest.requireActual("@/services/atencionClienteService"),
  updateSubEstadoCC: jest.fn(),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn(), info: jest.fn() } }));

import { CcMesaView } from "../CcMesaView";
import { useCcMesa } from "@/hooks/useCcMesa";
import { useStorePolicy } from "@/hooks/useCrmOrderPanel";
import { updateSubEstadoCC } from "@/services/atencionClienteService";
import { toast } from "sonner";

const order = (id: string, nombre: string, over: Record<string, unknown> = {}) => ({
  id,
  orderNumber: `ORD-${id}`,
  storeId: "s1",
  grandTotal: 120,
  canalOrigen: "shopify_cod",
  callAttempts: 0,
  subEstadoCc: "por_confirmar",
  customer: { fullName: nombre, phoneNumber: "913871507", city: "Lima", province: "Lima", district: "Miraflores", address: "Av. 1" },
  items: [{ id: `${id}-i`, productName: "Polo Aura", quantity: 1, subtotal: 120 }],
  ...over,
});
const mesaItem = (id: string, nombre: string, over: Partial<MesaItem> = {}, orderOver: Record<string, unknown> = {}): MesaItem =>
  ({
    grupo: "llamar",
    faltan: [],
    adelanto: { estado: "no", monto: 0 },
    envio: "domicilio",
    agencia: null,
    dni: "12345678",
    order: order(id, nombre, orderOver),
    ...over,
  }) as unknown as MesaItem;

let data: MesaResponse;
function setup(props: Partial<Parameters<typeof CcMesaView>[0]> = {}) {
  jest.mocked(useCcMesa).mockImplementation(() => ({ data, isLoading: false, isError: false, isSuccess: true }) as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <CcMesaView
        storeIds={["s1"]}
        stores={[{ id: "s1", name: "Tienda Uno" }]}
        userId="u1"
        esSupervisor={false}
        puedeGestionar={() => true}
        onRegistrarPago={jest.fn()}
        {...props}
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useStorePolicy).mockReturnValue({ data: { depositEnabled: true, depositAmount: 25 }, isLoading: false } as never);
  jest.mocked(updateSubEstadoCC).mockResolvedValue({ autoCanceled: false } as never);
  data = {
    items: [
      mesaItem("1", "Ana Torres"),
      mesaItem("2", "Beto Ruiz", { grupo: "listo", adelanto: { estado: "pagado", monto: 25 } }),
      mesaItem("3", "Carla Díaz", { grupo: "agenda" }, { subEstadoCc: "reprogramado", callbackAt: "2030-01-01T15:00:00.000Z" }),
    ],
    counts: { llamar: 1, listo: 1, val: 0, agenda: 1, pau: 0, nc: 0 },
    total: 3,
    truncated: false,
    horas: 2,
    generatedAt: "2026-12-16T12:00:00.000Z",
  } as MesaResponse;
});

describe("CcMesaView", () => {
  it("agrupa la cola, elige el primero y cambia al hacer clic", async () => {
    setup();
    const cola = screen.getByRole("complementary", { name: "Cola" });
    expect(within(cola).getByRole("region", { name: "Llamar ahora" })).toBeInTheDocument();
    expect(within(cola).getByRole("region", { name: "Listos para confirmar" })).toBeInTheDocument();
    expect(within(cola).getByRole("region", { name: "Rellamadas agendadas" })).toBeInTheDocument();
    expect(within(cola).queryByRole("region", { name: "Pago por validar" })).not.toBeInTheDocument();
    expect(await screen.findByTestId("mesa-chat")).toHaveTextContent("ORD-1");
    await userEvent.click(within(cola).getByRole("button", { name: /Beto Ruiz/ }));
    expect(screen.getByTestId("mesa-chat")).toHaveTextContent("ORD-2");
  });

  it("el enlace de «Ver pedido» abre la Mesa con ese pedido elegido (cap. 22.6)", async () => {
    setup({ pedidoInicial: "3" });
    expect(await screen.findByTestId("mesa-chat")).toHaveTextContent("ORD-3");
  });

  it("si el pedido del enlace ya no está en la cola, elige el primero", async () => {
    setup({ pedidoInicial: "no-existe" });
    expect(await screen.findByTestId("mesa-chat")).toHaveTextContent("ORD-1");
  });

  it("sin adelanto no deja confirmar; con adelanto pagado sí", async () => {
    setup();
    expect(await screen.findByText("Para confirmar falta: adelanto")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Confirmar pedido · pasa a Ventas/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Confirmar sin adelanto" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Beto Ruiz/ }));
    expect(screen.getByTestId("confirm-panel")).toBeInTheDocument();
  });

  it("el supervisor puede confirmar sin adelanto", async () => {
    setup({ esSupervisor: true });
    await userEvent.click(await screen.findByRole("button", { name: "Confirmar sin adelanto" }));
    expect(screen.getByTestId("confirm-panel")).toBeInTheDocument();
  });

  it("No contesta registra el intento con la vía", async () => {
    setup();
    await userEvent.click(await screen.findByRole("button", { name: /No contesta \(1\/3\)/ }));
    await waitFor(() =>
      expect(updateSubEstadoCC).toHaveBeenCalledWith("1", "no_contesta", "No contesta (1/3) · llamada por teléfono"),
    );
  });

  it("rellamada: rechaza fecha pasada y guarda la futura con callbackAt", async () => {
    setup();
    const fecha = await screen.findByLabelText("Fecha y hora de la rellamada");
    await userEvent.type(fecha, "2020-01-01T10:00");
    await userEvent.click(screen.getByRole("button", { name: /Agendar rellamada/ }));
    expect(toast.error).toHaveBeenCalled();
    expect(updateSubEstadoCC).not.toHaveBeenCalled();
    await userEvent.clear(fecha);
    await userEvent.type(fecha, "2030-05-02T10:30");
    await userEvent.click(screen.getByRole("button", { name: /Agendar rellamada/ }));
    await waitFor(() =>
      expect(updateSubEstadoCC).toHaveBeenCalledWith("1", "reprogramado", expect.stringContaining("Rellamada agendada"), new Date("2030-05-02T10:30").toISOString()),
    );
  });

  it("anular con motivo y pasa al siguiente pedido", async () => {
    setup();
    await userEvent.click(await screen.findByRole("button", { name: "Anular pedido" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByLabelText("Canceló"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Anular pedido" }));
    await waitFor(() => expect(updateSubEstadoCC).toHaveBeenCalledWith("1", "anulado_cc", "Anulado · Canceló"));
    await waitFor(() => expect(screen.getByTestId("mesa-chat")).toHaveTextContent("ORD-2"));
  });

  it("avisa cuando la Mesa recorta la cola", () => {
    data = { ...data, truncated: true, total: 250 };
    setup();
    expect(screen.getByText(/Usa la Lista para ver el resto/)).toBeInTheDocument();
  });
});

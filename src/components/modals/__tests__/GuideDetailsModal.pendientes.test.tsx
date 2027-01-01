import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import axios from "@/lib/axiosAuth";
import GuideDetailsModal, { type OrderDetail, type ShippingGuide } from "../GuideDetailsModal";

const shalom: { props: null | { open: boolean; orders: { id: string }[]; onClose: () => void } } = { props: null };

let mockV23 = true;
jest.mock("next/link", () => ({ __esModule: true, default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), patch: jest.fn(), post: jest.fn() } }));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), warning: jest.fn(), success: jest.fn(), info: jest.fn() } }));
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => mockV23 }));
jest.mock("@/hooks/useInvalidateBusinessData", () => ({ useInvalidateBusinessData: () => jest.fn() }));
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
  default: (props: NonNullable<typeof shalom.props>) => {
    shalom.props = props;
    return props.open ? <div data-testid="shalom-pro">{props.orders.map((o) => o.id).join(",")}</div> : null;
  },
}));
jest.mock("@/components/aliclik/SendToAliclikGuideModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/eva/SendToEvaGuideModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/olva/send-to-olva/SendToOlvaModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/olva/OlvaOrderShipmentCell", () => ({ OlvaOrderShipmentCell: () => null }));
jest.mock("@/components/modals/ShalomShippingLabelsModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/utils/printShippingGuide", () => ({ printShippingGuide: jest.fn().mockResolvedValue(undefined) }));

const baseGuide: ShippingGuide = {
  id: "guide-1", companyId: "company-1", guideNumber: "GUIA-001", storeId: "store-1", courierName: "Shalom",
  orderIds: ["order-1", "order-2", "order-3"], status: "APROBADA", created_at: "2026-12-05T12:00:00Z", updated_at: "2026-12-05T12:00:00Z",
};
const receipt = (id: string, shalomStatus: string | null, status = "EN_ENVIO"): OrderDetail => ({
  id, orderId: id, companyId: "company-1", orderNumber: `PED-${id}`, status, grandTotal: 100, shalomStatus, shalomError: shalomStatus === "FALLIDO" ? "Agencia sin servicio" : null,
  customer: { fullName: "Cliente", phoneNumber: "999999999", address: "Dirección" }, payments: [],
  unitCatalogValidated: true, unitAssignmentStatus: "CONFIRMED", stockVersion: 1, confirmedStockVersion: 1,
  items: [{ productName: "Producto", sku: "P", quantity: 1, unitPrice: 100, trackingMode: "NONE" }],
} as unknown as OrderDetail);
const statuses: Record<string, string | null> = { "order-1": "EXITOSO", "order-2": "FALLIDO", "order-3": null, "order-4": null };
// order-4: entregado y registrado fuera de Powip (sin estado de Shalom).
const orderStatuses: Record<string, string> = { "order-4": "ENTREGADO" };
const auth = (accessToken: string) =>
  ({ auth: { accessToken, company: { id: "company-1", name: "Empresa", stores: [] }, user: { id: "user-1" } } }) as unknown as ReturnType<typeof useAuth>;

const Providers = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;

function setup(props: { initialAction?: "shalom"; guide?: Partial<ShippingGuide> } = {}) {
  const guide = { ...baseGuide, ...props.guide };
  jest.mocked(axios.get).mockImplementation(async (url) => {
    const target = String(url);
    if (target.includes("shipping-guides")) return { data: guide };
    const id = target.match(/manual\/([^/]+)\/receipt/)![1];
    return { data: receipt(id, statuses[id], orderStatuses[id]) };
  });
  const onClose = jest.fn();
  const view = render(<GuideDetailsModal open guideId="guide-1" onClose={onClose} initialAction={props.initialAction} />, { wrapper: Providers });
  return { ...view, onClose, guide };
}

beforeEach(() => {
  jest.clearAllMocks();
  shalom.props = null;
  mockV23 = true;
  jest.mocked(useAuth).mockReturnValue(auth("token"));
  process.env.NEXT_PUBLIC_API_VENTAS = "https://ventas.test";
  process.env.NEXT_PUBLIC_API_COURIER = "https://courier.test";
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

/** FEAT-43 T1 — aviso de los pedidos que no salieron: registrar solo esos o quitarlos de la guía. */
describe("GuideDetailsModal · pedidos que no salieron (v2.3)", () => {
  const notice = () => screen.findByRole("region", { name: "Pedidos por registrar en Shalom" });
  const mark = (id: string) => {
    const row = screen.getByText(`PED-${id}`).closest(".hover\\:bg-muted\\/30") as HTMLElement;
    fireEvent.click(within(row).getByRole("checkbox"));
  };

  it("dice cuántos salieron, el motivo del fallo y pone los pendientes primero", async () => {
    setup();
    expect(await notice()).toHaveTextContent("2 pedidos no salieron en Shalom.");
    expect(screen.getByText("Salieron 1 de 3")).toBeInTheDocument();
    expect(screen.getByText("Shalom rechazó el registro: Agencia sin servicio")).toBeInTheDocument();
    expect(screen.getAllByText(/^PED-/).map((node) => node.textContent)).toEqual(["PED-order-2", "PED-order-3", "PED-order-1"]);
  });

  it("sin marcar registra todos, y al cerrar Shalom Pro no quedan marcados para quitar", async () => {
    setup();
    await notice();
    fireEvent.click(screen.getByRole("button", { name: "Registrar en Shalom (2)" }));
    expect(await screen.findByTestId("shalom-pro")).toHaveTextContent(/^order-2,order-3$/);
    act(() => shalom.props!.onClose());
    expect(screen.getByRole("button", { name: "Quitar de la guía (0)" })).toBeDisabled();
  });

  it("los marcados que ya salieron no se registran ni se quitan", async () => {
    setup();
    await notice();
    mark("order-1");
    mark("order-3");
    fireEvent.click(screen.getByRole("button", { name: "Registrar en Shalom (1)" }));
    expect(await screen.findByTestId("shalom-pro")).toHaveTextContent(/^order-3$/);
  });

  it("quita los marcados en una sola petición, después de confirmar", async () => {
    jest.mocked(axios.patch).mockResolvedValue({ data: {} });
    setup();
    await notice();
    fireEvent.click(screen.getByRole("checkbox", { name: "Marcar los 2 pendientes" }));
    fireEvent.click(screen.getByRole("button", { name: "Quitar de la guía (2)" }));
    expect(axios.patch).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Quitar (2)" }));
    expect(await screen.findByText("2 pedidos están en Preparados, listos para otra guía.")).toBeInTheDocument();
    expect(axios.patch).toHaveBeenCalledTimes(1);
    expect(jest.mocked(axios.patch).mock.calls[0][1]).toEqual({ orderIds: ["order-2", "order-3"] });
  });

  it("si el servidor rechaza alguno muestra su motivo y recarga la guía", async () => {
    jest.mocked(axios.patch).mockRejectedValue({ response: { data: { message: "No se pudo quitar de la guía: ORD-1." } } });
    setup();
    await notice();
    mark("order-2");
    fireEvent.click(screen.getByRole("button", { name: "Quitar de la guía (1)" }));
    jest.mocked(axios.get).mockClear();
    fireEvent.click(await screen.findByRole("button", { name: "Quitar (1)" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo quitar de la guía: ORD-1."));
    await waitFor(() => expect(axios.get).toHaveBeenCalled());
  });

  it("con el interruptor apagado se ve la pantalla de siempre", async () => {
    mockV23 = false;
    setup();
    await screen.findByText("PED-order-1");
    expect(screen.queryByRole("region", { name: "Pedidos por registrar en Shalom" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Registrar en Shalom (2)" })).toBeInTheDocument();
  });
});

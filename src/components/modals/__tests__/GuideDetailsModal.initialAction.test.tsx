/**
 * FEAT-39 T6 (6.10, V7) — «Registrar en Shalom (N)» de la fila de Guías activas abre «Gestionar» ya en Shalom Pro:
 * con `initialAction="shalom"`, al cargar los pedidos se eligen los que faltan (misma regla que el botón de adentro) y
 * se abre `SendToShalomModal`, una vez por apertura.
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useAuth } from "@/contexts/AuthContext";
import axios from "@/lib/axiosAuth";
import GuideDetailsModal, { type OrderDetail, type ShippingGuide } from "../GuideDetailsModal";

const shalom: { props: null | { open: boolean; orders: { id: string }[]; onClose: () => void } } = { props: null };

jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), patch: jest.fn(), post: jest.fn() } }));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), warning: jest.fn(), success: jest.fn(), info: jest.fn() } }));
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
jest.mock("@/utils/printOrderLabel", () => ({ generateQR: jest.fn().mockResolvedValue("data:image/png;base64,qr"), generateBarcode: () => "" }));
jest.mock("@/utils/printShippingGuide", () => ({ printShippingGuide: jest.fn().mockResolvedValue(undefined) }));

const baseGuide: ShippingGuide = {
  id: "guide-1", companyId: "company-1", guideNumber: "GUIA-001", storeId: "store-1", courierName: "Shalom",
  orderIds: ["order-1", "order-2", "order-3"], status: "APROBADA", created_at: "2026-12-05T12:00:00Z", updated_at: "2026-12-05T12:00:00Z",
};
const receipt = (id: string, shalomStatus: string | null, status = "EN_ENVIO"): OrderDetail => ({
  id, orderId: id, companyId: "company-1", orderNumber: `PED-${id}`, status, grandTotal: 100, shalomStatus,
  customer: { fullName: "Cliente", phoneNumber: "999999999", address: "Dirección" }, payments: [],
  unitCatalogValidated: true, unitAssignmentStatus: "CONFIRMED", stockVersion: 1, confirmedStockVersion: 1,
  items: [{ productName: "Producto", sku: "P", quantity: 1, unitPrice: 100, trackingMode: "NONE" }],
} as unknown as OrderDetail);
const statuses: Record<string, string | null> = { "order-1": "EXITOSO", "order-2": "FALLIDO", "order-3": null, "order-4": null };
// order-4: entregado y registrado fuera de Powip (sin estado de Shalom).
const orderStatuses: Record<string, string> = { "order-4": "ENTREGADO" };
const auth = (accessToken: string) =>
  ({ auth: { accessToken, company: { id: "company-1", name: "Empresa", stores: [] }, user: { id: "user-1" } } }) as unknown as ReturnType<typeof useAuth>;

function setup(props: { initialAction?: "shalom"; guide?: Partial<ShippingGuide> } = {}) {
  const guide = { ...baseGuide, ...props.guide };
  jest.mocked(axios.get).mockImplementation(async (url) => {
    const target = String(url);
    if (target.includes("shipping-guides")) return { data: guide };
    const id = target.match(/manual\/([^/]+)\/receipt/)![1];
    return { data: receipt(id, statuses[id], orderStatuses[id]) };
  });
  const onClose = jest.fn();
  const view = render(<GuideDetailsModal open guideId="guide-1" onClose={onClose} initialAction={props.initialAction} />);
  return { ...view, onClose, guide };
}

beforeEach(() => {
  jest.clearAllMocks();
  shalom.props = null;
  jest.mocked(useAuth).mockReturnValue(auth("token"));
  process.env.NEXT_PUBLIC_API_VENTAS = "https://ventas.test";
  process.env.NEXT_PUBLIC_API_COURIER = "https://courier.test";
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("GuideDetailsModal · initialAction=\"shalom\"", () => {
  it("al cargar, elige los pedidos sin registrar o fallidos y abre Shalom Pro", async () => {
    setup({ initialAction: "shalom" });
    expect(await screen.findByTestId("shalom-pro")).toHaveTextContent(/^order-2,order-3$/);
  });

  it("sin initialAction no abre Shalom Pro; el botón de adentro elige los mismos pedidos", async () => {
    setup();
    await screen.findByText("PED-order-1");
    expect(screen.queryByTestId("shalom-pro")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Registrar en Shalom (2)" }));
    expect(await screen.findByTestId("shalom-pro")).toHaveTextContent(/^order-2,order-3$/);
  });

  it("se abre una sola vez: al cerrarlo y recargar la guía no vuelve a abrirse", async () => {
    setup({ initialAction: "shalom" });
    await screen.findByTestId("shalom-pro");
    shalom.props!.onClose();
    await waitFor(() => expect(screen.queryByTestId("shalom-pro")).not.toBeInTheDocument());
    // Al registrar, SendToShalomModal pide recargar la guía (onSuccess → fetchGuide).
    jest.mocked(axios.get).mockClear();
    const { onSuccess } = shalom.props as unknown as { onSuccess: () => void };
    onSuccess();
    await waitFor(() => expect(axios.get).toHaveBeenCalled());
    await screen.findByText("PED-order-1");
    expect(screen.queryByTestId("shalom-pro")).not.toBeInTheDocument();
  });

  it("no preselecciona un pedido ya entregado sin estado de Shalom (registrado fuera de Powip)", async () => {
    setup({ initialAction: "shalom", guide: { orderIds: ["order-1", "order-2", "order-3", "order-4"] } });
    expect(await screen.findByTestId("shalom-pro")).toHaveTextContent(/^order-2,order-3$/);
  });

  it("el botón de adentro (selección manual) sigue igual: no mira el estado del pedido", async () => {
    setup({ guide: { orderIds: ["order-1", "order-2", "order-3", "order-4"] } });
    await screen.findByText("PED-order-1");
    fireEvent.click(screen.getByRole("button", { name: "Registrar en Shalom (3)" }));
    expect(await screen.findByTestId("shalom-pro")).toHaveTextContent(/^order-2,order-3,order-4$/);
  });

  it("si se renueva el token no vuelve a abrir Shalom Pro", async () => {
    const view = setup({ initialAction: "shalom" });
    await screen.findByTestId("shalom-pro");
    shalom.props!.onClose();
    await waitFor(() => expect(screen.queryByTestId("shalom-pro")).not.toBeInTheDocument());
    jest.mocked(axios.get).mockClear();
    jest.mocked(useAuth).mockReturnValue(auth("token-renovado"));
    view.rerender(<GuideDetailsModal open guideId="guide-1" onClose={view.onClose} initialAction="shalom" />);
    // Recarga la guía y sus 3 pedidos con el token nuevo.
    await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(4));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(screen.getByText("PED-order-1")).toBeInTheDocument();
    expect(screen.queryByTestId("shalom-pro")).not.toBeInTheDocument();
  });

  it("al cerrar y volver a abrir «Gestionar» con el atajo, abre Shalom Pro otra vez", async () => {
    const view = setup({ initialAction: "shalom" });
    await screen.findByTestId("shalom-pro");
    shalom.props!.onClose();
    await waitFor(() => expect(screen.queryByTestId("shalom-pro")).not.toBeInTheDocument());
    view.rerender(<GuideDetailsModal open={false} guideId="guide-1" onClose={view.onClose} initialAction="shalom" />);
    view.rerender(<GuideDetailsModal open guideId="guide-1" onClose={view.onClose} initialAction="shalom" />);
    expect(await screen.findByTestId("shalom-pro")).toHaveTextContent(/^order-2,order-3$/);
  });

  it("no hace nada si la guía no está aprobada, no es de Shalom o no le falta nada", async () => {
    setup({ initialAction: "shalom", guide: { status: "CREADA" } });
    await screen.findByText("PED-order-1");
    expect(screen.queryByTestId("shalom-pro")).not.toBeInTheDocument();
  });

  it("guía de otro courier: no abre Shalom Pro", async () => {
    setup({ initialAction: "shalom", guide: { courierName: "Olva Courier" } });
    await screen.findByText("PED-order-1");
    expect(screen.queryByTestId("shalom-pro")).not.toBeInTheDocument();
  });
});

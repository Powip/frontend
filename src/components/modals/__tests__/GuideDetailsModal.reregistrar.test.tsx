import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useAuth } from "@/contexts/AuthContext";
import axios from "@/lib/axiosAuth";
import { trackShalomMassive } from "@/services/shalomService";
import GuideDetailsModal from "../GuideDetailsModal";

jest.mock("@/components/order-labels/useOrderLabelPrint", () => ({
  useOrderLabelPrint: () => ({ enabled: false, open: jest.fn(), close: jest.fn(), dialog: null, currentTab: () => null }),
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), patch: jest.fn(), post: jest.fn() } }));
jest.mock("@/services/shalomService", () => ({ trackShalomMassive: jest.fn() }));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), warning: jest.fn(), success: jest.fn(), info: jest.fn() } }));
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => false }));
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
  default: (p: { open: boolean; reRegister?: boolean; orders: Array<{ orderNumber: string }>; onClose: () => void }) =>
    p.open ? (
      <div data-testid="shalom-modal">
        {p.reRegister ? "nueva" : "normal"}:{p.orders.map((o) => o.orderNumber).join(",")}
        <button type="button" onClick={p.onClose}>cerrar envío</button>
      </div>
    ) : null,
}));
jest.mock("@/components/olva/send-to-olva/SendToOlvaModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/aliclik/SendToAliclikGuideModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/eva/SendToEvaGuideModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/modals/ShalomShippingLabelsModal", () => ({ __esModule: true, default: () => null }));
jest.mock("qrcode", () => ({ toDataURL: jest.fn().mockResolvedValue("data:image/png;base64,qr") }));
jest.mock("jsbarcode", () => jest.fn());

const BUTTON = "Volver a registrar en Shalom";
const WARNING =
  "Confirmo que no dejamos este paquete en Shalom. Se creará una guía nueva; si ya lo dejaste, quedarían dos guías";
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

const guide = {
  id: "guide-1",
  companyId: "company-1",
  guideNumber: "GE-1",
  storeId: "store-1",
  courierName: "Shalom",
  orderIds: ["order-1", "order-2"],
  status: "APROBADA",
  created_at: "2026-12-07T12:00:00Z",
  updated_at: "2026-12-07T12:00:00Z",
};
const receipt = (id: string, over: object) => ({
  id,
  orderId: id,
  companyId: "company-1",
  orderNumber: id === "order-1" ? "ORD-1" : "ORD-2",
  status: "EN_ENVIO",
  createdAt: "2026-12-06T12:00:00Z",
  salesChannel: "WEB",
  deliveryType: "DOMICILIO",
  customer: { fullName: "Cliente", phoneNumber: "999999999", address: "Jr Uno 1" },
  payments: [],
  items: [],
  totals: { productsTotal: 0, taxTotal: 0, shippingTotal: 0, discountTotal: 0, grandTotal: 0, totalPaid: 0, pendingAmount: 0 },
  shalomStatus: "PENDIENTE",
  externalTrackingNumber: id === "order-1" ? "111" : "222",
  shippingCode: id === "order-1" ? "AAAA" : "BBBB",
  ...over,
});
const tracked = (orderNumber: string, orderCode: string, over: object = {}) => ({
  orderNumber,
  orderCode,
  statusKey: "origen",
  registeredAt: ago(30),
  syncedAt: ago(0),
  search: { success: true, message: "ok" },
  ...over,
});

function setup(over: Record<string, object> = {}, massive = [tracked("111", "AAAA"), tracked("222", "BBBB", { statusKey: "transito" })]) {
  jest.mocked(trackShalomMassive).mockResolvedValue(massive as never);
  jest.mocked(axios.get).mockImplementation(async (url) => {
    const u = String(url);
    if (u.includes("shipping-guides")) return { data: guide };
    const id = u.includes("order-2") ? "order-2" : "order-1";
    return { data: receipt(id, over[id] ?? {}) };
  });
  return render(<GuideDetailsModal open guideId="guide-1" onClose={jest.fn()} />);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useAuth).mockReturnValue({
    auth: {
      accessToken: "token",
      user: { id: "user-1" },
      company: { id: "company-1", name: "AMA SAC", cuit: "20600000000", stores: [{ id: "store-1", name: "Central" }] },
    },
  } as unknown as ReturnType<typeof useAuth>);
});

test("solo el pedido sin movimiento y con más de 24 h tiene el botón; una sola consulta masiva", async () => {
  setup();
  await waitFor(() => expect(screen.getAllByRole("button", { name: BUTTON })).toHaveLength(1));
  expect(trackShalomMassive).toHaveBeenCalledTimes(1);
  expect(jest.mocked(trackShalomMassive).mock.calls[0][1]).toEqual([
    { orderNumber: "111", orderCode: "AAAA" },
    { orderNumber: "222", orderCode: "BBBB" },
  ]);
  expect(axios.post).not.toHaveBeenCalled();
});

test("menos de 24 h: sin botón y dice desde cuándo", async () => {
  setup({}, [tracked("111", "AAAA", { registeredAt: ago(2) }), tracked("222", "BBBB", { statusKey: "entregado" })]);
  expect(await screen.findByText(/Volver a registrar: disponible el/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: BUTTON })).not.toBeInTheDocument();
});

test("fallido, entregado y sin guía: no se consulta ni se ofrece", async () => {
  setup({
    "order-1": { shalomStatus: "FALLIDO" },
    "order-2": { externalTrackingNumber: null, shippingCode: null, shalomStatus: null },
  });
  await screen.findByText("ORD-2");
  await act(async () => {});
  expect(trackShalomMassive).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: BUTTON })).not.toBeInTheDocument();
});

test("si la consulta de estado falla: sin botón y lo dice", async () => {
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
  setup();
  jest.mocked(trackShalomMassive).mockRejectedValue(new Error("429"));
  expect(await screen.findAllByText("No pudimos confirmar el estado en Shalom")).not.toHaveLength(0);
  expect(screen.queryByRole("button", { name: BUTTON })).not.toBeInTheDocument();
});

test("vuelve a consultar, confirma con el texto pedido y abre el envío solo de ese pedido", async () => {
  setup();
  jest.mocked(axios.post).mockResolvedValue({ data: tracked("111", "AAAA") });
  fireEvent.click(await screen.findByRole("button", { name: BUTTON }));
  expect(await screen.findByText(WARNING)).toBeInTheDocument();
  expect(jest.mocked(axios.post).mock.calls[0][1]).toEqual({
    companyId: "company-1",
    orderNumber: "111",
    orderCode: "AAAA",
    refresh: true,
  });
  expect(screen.queryByTestId("shalom-modal")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Sí, crear guía nueva" }));
  expect(screen.getByTestId("shalom-modal")).toHaveTextContent("nueva:ORD-1");
});

test("al cerrar el envío, el botón normal de Shalom ya no queda en modo «guía nueva»", async () => {
  setup({ "order-2": { shalomStatus: "FALLIDO" } });
  jest.mocked(axios.post).mockResolvedValue({ data: tracked("111", "AAAA") });
  fireEvent.click(await screen.findByRole("button", { name: BUTTON }));
  fireEvent.click(await screen.findByRole("button", { name: "Sí, crear guía nueva" }));
  fireEvent.click(screen.getByText("cerrar envío"));
  fireEvent.click(screen.getByTitle("Reintentar envío a Shalom"));
  expect(screen.getByTestId("shalom-modal")).toHaveTextContent("normal:ORD-2");
});

test("si al hacer clic el paquete ya se movió, no hay confirmación", async () => {
  setup();
  jest.mocked(axios.post).mockResolvedValue({ data: tracked("111", "AAAA", { statusKey: "transito" }) });
  fireEvent.click(await screen.findByRole("button", { name: BUTTON }));
  await waitFor(() => expect(screen.queryByRole("button", { name: BUTTON })).not.toBeInTheDocument());
  expect(screen.queryByText(WARNING)).not.toBeInTheDocument();
});

test("doble clic consulta una sola vez", async () => {
  setup();
  jest.mocked(axios.post).mockResolvedValue({ data: tracked("111", "AAAA") });
  const button = await screen.findByRole("button", { name: BUTTON });
  act(() => {
    button.click();
    button.click();
    button.click();
  });
  await screen.findByText(WARNING);
  expect(axios.post).toHaveBeenCalledTimes(1);
});

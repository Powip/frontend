import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "@/lib/axiosAuth";
import { AxiosError, type AxiosResponse } from "axios";
import { toast } from "sonner";
import type { CreateGuideData } from "@/components/modals/CreateGuideModal";
import type { OrderHeader } from "@/interfaces/IOrder";
import type { OrderLabelPrintRequest } from "@/components/order-labels/types";
import { mapOrderToSale, type PedidosActions, type Sale } from "../types";

let mockLabelsEnabled = false;
let mockLabelsDialog: ReactNode = null;
const mockOpenLabels = jest.fn();
const mockCloseLabels = jest.fn();
jest.mock("@/components/order-labels/useOrderLabelPrint", () => ({
  useOrderLabelPrint: () => ({ enabled: mockLabelsEnabled, open: mockOpenLabels, close: mockCloseLabels, dialog: mockLabelsDialog }),
}));
const lastLabelsRequest = () => mockOpenLabels.mock.calls.at(-1)![0] as OrderLabelPrintRequest;

const mockRefetch = jest.fn();
const mockInvalidateBusinessData = jest.fn();
let mockOrders: OrderHeader[] = [];
let mockPedidosState = { isLoading: false, isError: false };
let mockAuth: { company: { id: string }; user: { id: string } } | null = null;
let mockActions: PedidosActions;
let mockModalProps: {
  open: boolean;
  selectedOrders: { id: string }[];
  onConfirm: (guides: CreateGuideData[]) => Promise<boolean | void>;
};

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), patch: jest.fn() } }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn(), info: jest.fn() } }));
// Guías & Courier ("Nueva guía") sigue leyendo los pedidos del negocio completos.
jest.mock("@/hooks/useBusinessOrders", () => ({
  useBusinessOrders: () => ({ orders: mockOrders, loading: false, error: false, refetch: mockRefetch }),
}));
jest.mock("@/hooks/useOperationsPedidos", () => ({
  // La vista pide una página al servidor; aquí devuelve los pedidos de la prueba como esa página.
  useOperationsPedidos: () => ({
    data: { data: mockOrders, total: mockOrders.length, page: 1, totalPages: 1, window: { days: 30, from: null, to: null, explicit: false } },
    isLoading: mockPedidosState.isLoading,
    isFetching: false,
    isError: mockPedidosState.isError,
    refetch: mockRefetch,
    invalidate: mockRefetch,
  }),
}));
jest.mock("@/contexts/BusinessScopeContext", () => ({ useBusinessScope: () => ({ storeIds: ["store-a", "store-b"], canFetch: true }) }));
jest.mock("@/hooks/useInvalidateBusinessData", () => ({ useInvalidateBusinessData: () => mockInvalidateBusinessData }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: mockAuth }) }));
jest.mock("@/contexts/OperationsRoleContext", () => ({
  useOperationsRole: () => ({ can: () => true }),
  OPS_PERMISSIONS: { DISPATCH: "DISPATCH" },
}));
jest.mock("@/hooks/useUserAuditInfo", () => ({ useUserAuditInfo: () => () => ({ userId: "operator" }) }));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }), useSearchParams: () => new URLSearchParams() }));
jest.mock("../guideReviewReturn", () => ({ useGuideReviewReturn: () => ({ pending: null, clear: jest.fn() }) }));
jest.mock("../PreparadosTab", () => ({
  PreparadosTab: ({ data, actions }: { data: { sales: Sale[] }; actions: PedidosActions }) => {
    mockActions = actions;
    return <button onClick={() => actions.onOpenCreateGuide(data.sales)}>Armar guías</button>;
  },
}));
jest.mock("../TransitTab", () => ({ TransitTab: () => null }));
jest.mock("../ClosedTab", () => ({ ClosedTab: () => null }));
jest.mock("../AtencionTab", () => ({ AtencionTab: () => null }));
jest.mock("@/components/orders/OrderDetailModal", () => ({ OrderDetailModalProvider: ({ children }: { children: ReactNode }) => children }));
jest.mock("@/app/operaciones/_shared/GlobalScanner", () => ({ GlobalScanner: () => null }));
jest.mock("@/utils/exportSalesExcel", () => ({ exportSalesToExcel: jest.fn() }));
jest.mock("@/utils/bulk-receipt-printer", () => ({ openPrintWindow: jest.fn(), printReceipts: jest.fn() }));
jest.mock("@/components/modals/CreateGuideModal", () => ({
  __esModule: true,
  default: (props: typeof mockModalProps) => {
    mockModalProps = props;
    return props.open ? <div data-testid="guide-selection">{props.selectedOrders.map((order) => order.id).join(",")}</div> : null;
  },
}));
jest.mock("@/components/modals/GuideDetailsModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/modals/AddToExistingGuideModal", () => ({
  __esModule: true,
  default: ({ open, selectedOrders }: { open: boolean; selectedOrders: { id: string }[] }) =>
    open ? <div data-testid="add-selection">{selectedOrders.map((order) => order.id).join(",")}</div> : null,
}));
jest.mock("@/components/modals/PaymentVerificationModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/modals/CancellationModal", () => ({ __esModule: true, default: ({ open, onConfirm }: { open: boolean; onConfirm: (reason: string, notes: string) => void }) => open ? <button onClick={() => onConfirm("OTHER", "Cliente canceló")}>Confirmar anulación normal</button> : null }));
jest.mock("@/components/modals/CourierAssignmentModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/modals/ReassignSellerModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/ventas/RescheduleDialog", () => ({ RescheduleDialog: () => null }));

jest.mock("@/components/registrar-venta/SaleUnitLifecycleModal", () => ({
  __esModule: true,
  default: ({ action, orderId }: { action: string; orderId: string }) => <div data-testid="lifecycle-flow">{action}:{orderId}</div>,
}));

import { PedidosContent } from "../PedidosContent";
import NuevaGuiaDialog from "../../../guias/_components/NuevaGuiaDialog";
import { openPrintWindow, printReceipts } from "@/utils/bulk-receipt-printer";

const guides: CreateGuideData[] = [
  { storeId: "store-a", orderIds: ["order-1", "order-2"], deliveryZones: ["PROVINCIAS"], deliveryType: "COURIER", courierName: "Courier", courierId: "courier", orderCarrierCosts: { "order-1": 8, "order-2": 12 } },
  { storeId: "store-b", orderIds: ["order-3"], deliveryZones: ["PROVINCIAS"], deliveryType: "COURIER", courierName: "Courier", courierId: "courier", orderCarrierCosts: { "order-3": 9 } },
];

beforeEach(() => {
  jest.clearAllMocks();
  mockLabelsEnabled = false;
  mockLabelsDialog = null;
  mockPedidosState = { isLoading: false, isError: false };
  mockAuth = null;
  mockRefetch.mockResolvedValue({});
  mockInvalidateBusinessData.mockResolvedValue([]);
  mockOrders = [1, 2, 3].map((n): OrderHeader => ({
    id: `order-${n}`,
    receiptType: "BOLETA",
    orderType: "VENTA",
    orderNumber: `ORD-${n}`,
    storeId: n < 3 ? "store-a" : "store-b",
    created_at: "2026-10-13T10:00:00Z",
    updated_at: "2026-10-13T10:00:00Z",
    status: "PREPARADO",
    deliveryType: "DOMICILIO",
    courier: null,
    courierId: null,
    salesChannel: "WHATSAPP",
    closingChannel: "WHATSAPP",
    salesRegion: "PROVINCIA",
    subtotal: "100",
    taxTotal: "0",
    shippingTotal: "0",
    discountTotal: "0",
    grandTotal: "100",
    cancellationReason: null,
    notes: null,
    customer: {
      id: `customer-${n}`,
      companyId: "company",
      fullName: `Cliente ${n}`,
      clientType: "TRADICIONAL",
      province: "Junín",
      city: "Huancayo",
      district: "Huancayo",
      address: "Calle Prueba 123",
      zone: "PROVINCIAS",
      isActive: true,
    },
    payments: [],
    items: [],
  }));
  jest.mocked(axios.post).mockReset();
  jest.mocked(axios.patch).mockReset().mockResolvedValue({ data: {} });
});

afterEach(() => jest.restoreAllMocks());

describe.each(["Pedidos", "Nueva guía"])("%s — creación por grupos", (entry) => {
  function setup() {
    if (entry === "Pedidos") {
      render(<PedidosContent />);
      fireEvent.click(screen.getByRole("button", { name: "Armar guías" }));
    } else {
      render(<NuevaGuiaDialog open onOpenChange={jest.fn()} />);
      fireEvent.click(screen.getAllByRole("checkbox")[0]);
      fireEvent.click(screen.getByRole("button", { name: "Generar guía (3)" }));
    }
  }

  it("crea cada grupo, conserva el flujo de estados e informa el total de guías", async () => {
    jest.mocked(axios.post)
      .mockResolvedValueOnce({ data: { id: "guide-1", guideNumber: "GUIA-1" } })
      .mockResolvedValueOnce({ data: { id: "guide-2", guideNumber: "GUIA-2" } });
    setup();

    await act(async () => { await mockModalProps.onConfirm(guides); });

    expect(axios.post).toHaveBeenCalledTimes(2);
    expect(axios.post).toHaveBeenNthCalledWith(1, expect.stringContaining("/shipping-guides"), guides[0]);
    expect(axios.post).toHaveBeenNthCalledWith(2, expect.stringContaining("/shipping-guides"), guides[1]);
    for (const n of [1, 2, 3]) {
      const patches = jest.mocked(axios.patch).mock.calls.filter(([url]) => url.endsWith(`/order-${n}`));
      expect(patches.map(([, data]) => data)).toEqual([
        expect.objectContaining({ status: "LLAMADO" }),
        expect.objectContaining({ status: "ASIGNADO_A_GUIA" }),
      ]);
      expect(patches[1][1]).toMatchObject({ guideNumber: n < 3 ? "GUIA-1" : "GUIA-2", courier: "Courier", courierId: "courier" });
      // FEAT-39 T2: el costo viaja en el POST de la guía (orderCarrierCosts) y lo guarda ms-courier, no en el PATCH.
      expect(patches[1][1]).not.toHaveProperty("carrierShippingCost");
      // FEAT-39 T6 (6.7): cambiar de courier al generar no toca lo cobrado al cliente: ni shippingTotal ni shippingRule.
      expect(Object.keys(patches[1][1]).filter((key) => key !== "userId").sort()).toEqual(["courier", "courierId", "guideNumber", "status"]);
    }
    if (entry === "Pedidos") {
      expect(axios.patch).toHaveBeenCalledWith(expect.stringContaining("/order-1"), expect.objectContaining({ userId: "operator" }));
    }
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("2 guías creadas con 3 pedido(s)"));
    expect(screen.queryByTestId("guide-selection")).not.toBeInTheDocument();
    expect(mockRefetch).toHaveBeenCalled();
  });

  it("tras fallar un POST, permite reintentar sólo el grupo que falta", async () => {
    jest.mocked(axios.post)
      .mockResolvedValueOnce({ data: { id: "guide-1", guideNumber: "GUIA-1" } })
      .mockRejectedValueOnce(new Error("fallo de courier"))
      .mockResolvedValueOnce({ data: { id: "guide-2", guideNumber: "GUIA-2" } });
    setup();

    await act(async () => { expect(await mockModalProps.onConfirm(guides)).toBe(false); });

    expect(screen.getByTestId("guide-selection")).toHaveTextContent(/^order-3$/);
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Guías creadas: GUIA-1"));
    expect(mockInvalidateBusinessData).toHaveBeenCalled();
    await act(async () => { await mockModalProps.onConfirm([guides[1]]); });
    expect(jest.mocked(axios.post).mock.calls.map(([, data]) => data)).toEqual([guides[0], guides[1], guides[1]]);
  });

  it("asigna una guía conjunta sin alterar tiendas, almacenes ni costos no editados", async () => {
    mockOrders[1].carrierShippingCost = 25;
    jest.mocked(axios.post).mockResolvedValueOnce({ data: { id: "joint-guide", guideNumber: "GUIA-CONJUNTA" } });
    setup();
    const jointGuide: CreateGuideData = {
      ...guides[0],
      orderIds: ["order-1", "order-2", "order-3"],
      orderCarrierCosts: { "order-1": 0, "order-3": 9 },
    };

    await act(async () => { await mockModalProps.onConfirm([jointGuide]); });

    expect(axios.post).toHaveBeenCalledTimes(1);
    // FEAT-39 T2: solo los costos editados viajan, en el POST de la guía; ms-courier estima el resto.
    expect(jest.mocked(axios.post).mock.calls[0][1]).toMatchObject({ orderCarrierCosts: { "order-1": 0, "order-3": 9 } });
    for (const n of [1, 2, 3]) {
      const patches = jest.mocked(axios.patch).mock.calls.filter(([url]) => url.endsWith(`/order-${n}`));
      const payload = patches[patches.length - 1][1];
      expect(payload).toMatchObject({ guideNumber: "GUIA-CONJUNTA", status: "ASIGNADO_A_GUIA" });
      expect(payload).not.toHaveProperty("storeId");
      expect(payload).not.toHaveProperty("inventoryId");
      expect(payload).not.toHaveProperty("stockStoreId");
      expect(payload).not.toHaveProperty("carrierShippingCost");
    }
  });

  it("retira todo el grupo ya persistido incluso si falla el primer PATCH", async () => {
    jest.mocked(axios.post).mockResolvedValueOnce({ data: { id: "guide-1", guideNumber: "GUIA-1" } });
    jest.mocked(axios.patch).mockRejectedValueOnce(new Error("fallo de ventas"));
    setup();

    await act(async () => { expect(await mockModalProps.onConfirm(guides)).toBe(false); });

    expect(axios.post).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("guide-selection")).toHaveTextContent(/^order-3$/);
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("No se completó la actualización de los pedidos de GUIA-1"));
    expect(mockInvalidateBusinessData).toHaveBeenCalled();
  });

  it("conserva todos los pedidos si no se llegó a crear ninguna guía", async () => {
    jest.mocked(axios.post).mockRejectedValueOnce({ response: { data: { message: "Courier no disponible" } } });
    setup();

    await act(async () => { expect(await mockModalProps.onConfirm(guides)).toBe(false); });

    expect(screen.getByTestId("guide-selection")).toHaveTextContent("order-1,order-2,order-3");
    expect(toast.error).toHaveBeenCalledWith("Courier no disponible");
    expect(axios.patch).not.toHaveBeenCalled();
  });
});


describe("Pedidos terminal unit lifecycle routing", () => {
  it("opens reactivation selection for serialized orders without posting a generic status", async () => {
    mockOrders[0] = { ...mockOrders[0], status: "ANULADO", unitAssignmentStatus: "CONFIRMED", unitCatalogValidated: true };
    render(<PedidosContent />);
    await act(async () => { await mockActions.onChangeStatus("order-1", "PENDIENTE"); });
    expect(screen.getByTestId("lifecycle-flow")).toHaveTextContent("reactivate:order-1");
    expect(axios.patch).not.toHaveBeenCalled();
  });
  it("preserves the existing normal reactivation without consulting unit context", async () => {
    mockOrders[0] = { ...mockOrders[0], status: "ANULADO", unitAssignmentStatus: "NONE", unitCatalogValidated: true };
    render(<PedidosContent />);
    await act(async () => { await mockActions.onChangeStatus("order-1", "PENDIENTE"); });
    expect(axios.patch).toHaveBeenCalledWith(expect.stringContaining("/order-header/order-1"), expect.objectContaining({ status: "PENDIENTE" }));
    expect(axios.get).not.toHaveBeenCalled(); expect(screen.queryByTestId("lifecycle-flow")).not.toBeInTheDocument();
  });
  it("silently classifies historical NONE and continues its original reactivation", async () => {
    mockOrders[0] = { ...mockOrders[0], status: "ANULADO", unitAssignmentStatus: "PENDING_SELECTION", unitCatalogValidated: false };
    jest.mocked(axios.get).mockResolvedValue({ data: { orderId: "order-1", status: "ANULADO", items: [{ trackingMode: "NONE" }], canReactivate: false } });
    render(<PedidosContent />);
    await act(async () => { await mockActions.onChangeStatus("order-1", "PENDIENTE"); });
    expect(axios.get).toHaveBeenCalledWith(expect.stringContaining("/unit-lifecycle/context"), expect.anything());
    expect(axios.patch).toHaveBeenCalledWith(expect.stringContaining("/order-header/manual/order-1/status"), expect.objectContaining({ status: "PENDIENTE" }));
    expect(screen.queryByTestId("lifecycle-flow")).not.toBeInTheDocument();
  });
  it("opens full return for a delivered serialized order and never falls through to cancellation", async () => {
    mockOrders[0] = { ...mockOrders[0], status: "ENTREGADO", unitAssignmentStatus: "CONFIRMED", unitCatalogValidated: true };
    render(<PedidosContent />);
    await act(async () => { await mockActions.onChangeStatus("order-1", "ANULADO"); });
    expect(screen.getByTestId("lifecycle-flow")).toHaveTextContent("return:order-1");
    expect(axios.patch).not.toHaveBeenCalled();
  });
});


test("serialized bulk reactivation directs to individual selection without making any status write", async () => {
  mockOrders[0] = { ...mockOrders[0], status: "ANULADO", unitAssignmentStatus: "CONFIRMED", unitCatalogValidated: true };
  render(<PedidosContent />);
  await act(async () => { await mockActions.onBulkStatusChange(["order-1"], "PENDIENTE"); });
  expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("individualmente"));
  expect(axios.patch).not.toHaveBeenCalled();
});
test("normal bulk reactivation preserves its status mutation and does not fetch unit context", async () => {
  mockOrders[0] = { ...mockOrders[0], status: "ANULADO", unitAssignmentStatus: "NONE", unitCatalogValidated: true };
  render(<PedidosContent />);
  await act(async () => { await mockActions.onBulkStatusChange(["order-1"], "PENDIENTE"); });
  expect(axios.patch).toHaveBeenCalledWith(expect.stringContaining("/order-header/order-1"), expect.objectContaining({ status: "PENDIENTE" }));
  expect(axios.get).not.toHaveBeenCalled();
});


describe("Pedidos — despachar en lote solo aplica a pedidos EN_ENVIO", () => {
  it("un ASIGNADO_A_GUIA (guía por aprobar, sin stock reservado) no puede pasar a DESPACHADO", async () => {
    mockOrders[0] = { ...mockOrders[0], status: "ASIGNADO_A_GUIA", guideNumber: "G-1", courier: "Shalom" };
    render(<PedidosContent />);
    await act(async () => { await mockActions.onBulkStatusChange(["order-1"], "DESPACHADO"); });
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Aprueba la guía antes de despachar"));
    expect(axios.patch).not.toHaveBeenCalled();
  });

  it("con una selección mixta no se despacha ninguno: el aviso cuenta los que no están listos", async () => {
    mockOrders[0] = { ...mockOrders[0], status: "EN_ENVIO", guideNumber: "G-1", courier: "Shalom" };
    mockOrders[1] = { ...mockOrders[1], status: "ASIGNADO_A_GUIA", guideNumber: "G-1", courier: "Shalom" };
    render(<PedidosContent />);
    await act(async () => { await mockActions.onBulkStatusChange(["order-1", "order-2"], "DESPACHADO"); });
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("1 pedido(s) no están En camino con la guía aprobada"));
    expect(axios.patch).not.toHaveBeenCalled();
  });

  it("tampoco se despacha desde el cambio de estado individual", async () => {
    mockOrders[0] = { ...mockOrders[0], status: "ASIGNADO_A_GUIA", guideNumber: "G-1", courier: "Shalom" };
    render(<PedidosContent />);
    await act(async () => { await mockActions.onChangeStatus("order-1", "DESPACHADO"); });
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Aprueba la guía primero"));
    expect(axios.patch).not.toHaveBeenCalled();
  });

  it("un pedido EN_ENVIO sí pasa a DESPACHADO", async () => {
    mockOrders[0] = { ...mockOrders[0], status: "EN_ENVIO", guideNumber: "G-1", courier: "Shalom" };
    render(<PedidosContent />);
    await act(async () => { await mockActions.onBulkStatusChange(["order-1"], "DESPACHADO"); });
    expect(axios.patch).toHaveBeenCalledWith(expect.stringContaining("/order-header/order-1"), expect.objectContaining({ status: "DESPACHADO" }));
  });

  it("un pedido EN_ENVIO también puede pasar directo a ENTREGADO (así llegan casi todos hoy)", async () => {
    mockOrders[0] = { ...mockOrders[0], status: "EN_ENVIO", guideNumber: "G-1", courier: "Shalom" };
    render(<PedidosContent />);
    await act(async () => { await mockActions.onBulkStatusChange(["order-1"], "ENTREGADO"); });
    expect(axios.patch).toHaveBeenCalledWith(expect.stringContaining("/order-header/order-1"), expect.objectContaining({ status: "ENTREGADO" }));
    expect(axios.patch).toHaveBeenCalledTimes(1);
  });
});

describe("Pedidos — WhatsApp masivo", () => {
  const sales = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `w-${i}`, phoneNumber: "999111222", orderNumber: `ORD-${i}`, clientName: `Cliente ${i}` }) as unknown as Sale);

  it("abre como máximo 50 ventanas por clic, informa cuántos quedan y devuelve cuántos atendió", () => {
    jest.useFakeTimers();
    const open = jest.spyOn(window, "open").mockImplementation(() => null);
    render(<PedidosContent />);

    let attended: unknown;
    act(() => { attended = mockActions.onBulkWhatsApp(sales(60)); });
    act(() => { jest.advanceTimersByTime(60 * 600); });

    expect(attended).toBe(50);
    expect(open).toHaveBeenCalledTimes(50);
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining("Se abren 50 de 60: quedan 10 seleccionados"));
    open.mockRestore();
    jest.useRealTimers();
  });

  it("con 50 o menos abre todas y devuelve la cantidad completa", () => {
    jest.useFakeTimers();
    const open = jest.spyOn(window, "open").mockImplementation(() => null);
    render(<PedidosContent />);

    let attended: unknown;
    act(() => { attended = mockActions.onBulkWhatsApp(sales(8)); });
    act(() => { jest.advanceTimersByTime(8 * 600); });

    expect(attended).toBe(8);
    expect(open).toHaveBeenCalledTimes(8);
    open.mockRestore();
    jest.useRealTimers();
  });
});

test("Devuelto por courier (pedido normal) confirma y llama a courier-return sin anular por PATCH (FEAT-24 H2-F)", async () => {
  mockOrders[0] = { ...mockOrders[0], status: "EN_ENVIO", unitAssignmentStatus: "NONE", unitCatalogValidated: true };
  jest.mocked(axios.post).mockResolvedValue({ data: {} });
  render(<PedidosContent />);
  await act(async () => { await mockActions.onCourierReturn(mockOrders[0] as unknown as Sale); });
  expect(axios.post).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Nota (opcional)"), { target: { value: "caja dañada" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Registrar devolución" })); });
  expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/order-header\/order-1\/courier-return$/), { note: "caja dañada" });
  expect(axios.patch).not.toHaveBeenCalled();
  expect(toast.success).toHaveBeenCalledWith("Pedido ORD-1 devuelto por courier", expect.objectContaining({ description: expect.stringContaining("Inventario › Recepciones") }));
});
test("Devuelto por courier muestra el mensaje del servidor si lo rechaza (FEAT-24 H2-F)", async () => {
  mockOrders[0] = { ...mockOrders[0], status: "PREPARADO", unitAssignmentStatus: "NONE", unitCatalogValidated: true };
  jest.mocked(axios.post).mockRejectedValue({ response: { status: 409, data: { message: "Solo un pedido enviado puede volver del courier (está en PREPARADO)." } } });
  render(<PedidosContent />);
  await act(async () => { await mockActions.onCourierReturn(mockOrders[0] as unknown as Sale); });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Registrar devolución" })); });
  expect(toast.error).toHaveBeenCalledWith("Solo un pedido enviado puede volver del courier (está en PREPARADO).");
});

describe("Pedidos — receipt batch identity and scope", () => {
  const printWindow = { close: jest.fn() } as unknown as Window;
  beforeEach(() => {
    mockAuth = { company: { id: "company-1" }, user: { id: "user-1" } };
    jest.mocked(openPrintWindow).mockReturnValue(printWindow);
    jest.mocked(printReceipts).mockResolvedValue(undefined);
  });
  it("prints confirmed tracked and NONE receipts through their corresponding routes", async () => {
    const selected = mockOrders.slice(0, 2).map((order, i) => ({ ...order, courier: i === 0 ? "Shalom" : null, unitAssignmentStatus: i === 0 ? "CONFIRMED" : "NONE", unitCatalogValidated: true, stockVersion: 1, confirmedStockVersion: 1 }));
    jest.mocked(axios.get).mockImplementation(async (url) => ({ data: { orderId: url.match(/order-header\/(?:manual\/)?([^/]+)\/receipt/)![1], orderNumber: "ORD", customer: { fullName: "Cliente" } } }));
    render(<PedidosContent />);
    await act(async () => { await mockActions.onBulkPrint(selected as unknown as Sale[]); });
    expect(axios.get).toHaveBeenCalledWith(expect.stringContaining("/manual/order-1/receipt"));
    expect(axios.get).toHaveBeenCalledWith(expect.stringMatching(/\/order-header\/order-2\/receipt$/));
    expect(jest.mocked(printReceipts).mock.calls[0][0].map(receipt => receipt.orderId)).toEqual(["order-1", "order-2"]);
    // FEAT-40 F0: cada etiqueta del lote sabe su tienda y su courier.
    expect(jest.mocked(printReceipts).mock.calls[0][0][0].labelContext).toEqual(
      expect.objectContaining({ storeId: "store-a", courier: "Shalom" }),
    );
  });
  it("never prints a fulfilled response belonging to another order", async () => {
    const errors = jest.spyOn(console, "error").mockImplementation(() => {});
    jest.mocked(axios.get).mockResolvedValue({ data: { orderId: "other-order" } });
    render(<PedidosContent />);
    await act(async () => { await mockActions.onBulkPrint([mockOrders[0]] as unknown as Sale[]); });
    expect(printReceipts).not.toHaveBeenCalled();
    expect(printWindow.close).toHaveBeenCalled();
    errors.mockRestore();
  });
  it("discards an in-flight batch on a user change", async () => {
    let resolveReceipt!: (value: any) => void;
    jest.mocked(axios.get).mockReturnValue(new Promise(resolve => { resolveReceipt = resolve; }));
    const view = render(<PedidosContent />);
    let work: unknown;
    act(() => { work = mockActions.onBulkPrint([mockOrders[0]] as unknown as Sale[]); });
    mockAuth = { company: { id: "company-1" }, user: { id: "user-2" } };
    view.rerender(<PedidosContent />);
    await act(async () => { resolveReceipt({ data: { orderId: "order-1" } }); await work; });
    expect(printReceipts).not.toHaveBeenCalled();
    expect(printWindow.close).toHaveBeenCalled();
    expect(axios.patch).not.toHaveBeenCalled();
  });
});


describe("FEAT-40 F5 · modal nuevo", () => {
  const printWindow = { close: jest.fn() } as unknown as Window;
  beforeEach(() => {
    mockLabelsEnabled = true;
    mockAuth = { company: { id: "company-1" }, user: { id: "user-1" } };
    mockOrders[0] = { ...mockOrders[0], status: "PENDIENTE" };
    jest.mocked(openPrintWindow).mockReturnValue(printWindow);
    jest.mocked(printReceipts).mockResolvedValue(undefined);
  });

  it("abre el modal en Picking sin ventana ni PATCH, y afterPrint pasa a PREPARADO como hoy", async () => {
    const selected = [mockOrders[0], mockOrders[1]] as unknown as Sale[];
    render(<PedidosContent />);
    await act(async () => { await mockActions.onBulkPrint(selected); });
    expect(openPrintWindow).not.toHaveBeenCalled();
    expect(printReceipts).not.toHaveBeenCalled();
    expect(axios.get).not.toHaveBeenCalledWith(expect.stringContaining("/receipt"));
    expect(axios.patch).not.toHaveBeenCalled();
    const req = lastLabelsRequest();
    expect(req).toMatchObject({ initialTab: "picking", orders: [{ id: "order-1", orderNumber: "ORD-1" }, { id: "order-2", orderNumber: "ORD-2" }] });
    expect(req.beforePrint).toBeUndefined(); expect(req.afterPrintConfirm).toBeUndefined();
    await act(async () => { await req.afterPrint!(["order-1", "order-2"]); });
    expect(axios.patch).toHaveBeenCalledTimes(1);   // order-2 ya está PREPARADO
    expect(axios.patch).toHaveBeenCalledWith(expect.stringContaining("/order-header/order-1"), expect.objectContaining({ status: "PREPARADO" }));
    expect(mockRefetch).toHaveBeenCalled();
  });

  it("la guarda de hoy sigue frenando antes de abrir", async () => {
    const blocked = { ...mockOrders[0], unitAssignmentStatus: "CONFIRMED", unitCatalogValidated: true, stockVersion: 2, confirmedStockVersion: 1 } as unknown as Sale;
    render(<PedidosContent />);
    await act(async () => { await mockActions.onBulkPrint([blocked]); });
    expect(mockOpenLabels).not.toHaveBeenCalled();
    expect(openPrintWindow).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("La nueva selección de unidades está pendiente de confirmación"));
  });

  it("sin pedidos seleccionados avisa como hoy y no abre nada", async () => {
    render(<PedidosContent />);
    await act(async () => { await mockActions.onBulkPrint([]); });
    expect(mockOpenLabels).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith("No hay pedidos seleccionados para imprimir");
  });

  it("afterPrint solo pasa a PREPARADO los pedidos del lote impreso", async () => {
    const selected = [mockOrders[0], { ...mockOrders[1], status: "PENDIENTE" }] as unknown as Sale[];
    render(<PedidosContent />);
    await act(async () => { await mockActions.onBulkPrint(selected); });
    await act(async () => { await lastLabelsRequest().afterPrint!(["order-2"]); });
    expect(axios.patch).toHaveBeenCalledTimes(1);
    expect(axios.patch).toHaveBeenCalledWith(expect.stringContaining("/order-header/order-2"), expect.objectContaining({ status: "PREPARADO" }));
  });

  it("afterPrint no relanza si el PATCH falla: mismo aviso de hoy", async () => {
    jest.mocked(axios.patch).mockRejectedValue(new Error("boom"));
    render(<PedidosContent />);
    await act(async () => { await mockActions.onBulkPrint([mockOrders[0]] as unknown as Sale[]); });
    await act(async () => { await lastLabelsRequest().afterPrint!(["order-1"]); });
    expect(toast.error).toHaveBeenCalledWith("1 pedido(s) se imprimieron pero no pudieron pasar a PREPARADO. Revisa sus estados antes de despachar.");
    expect(mockRefetch).toHaveBeenCalled();
  });

  it("isCurrent deja de ser verdadero cuando cambia la sesión con el modal abierto", async () => {
    const view = render(<PedidosContent />);
    await act(async () => { await mockActions.onBulkPrint([mockOrders[0]] as unknown as Sale[]); });
    const { isCurrent } = lastLabelsRequest();
    expect(isCurrent!()).toBe(true);
    mockAuth = { company: { id: "company-2" }, user: { id: "user-1" } };
    view.rerender(<PedidosContent />);
    expect(isCurrent!()).toBe(false);
  });

  // Revisión de T4: un refetch que falla (incluido el que dispara prepareAfterPrint) o una recarga no pueden
  // desmontar el modal: el dialog tiene que seguir en la misma posición del árbol en las ramas de error y carga.
  it.each([
    ["error", { isLoading: false, isError: true }],
    ["carga", { isLoading: true, isError: false }],
  ])("el dialog no se desmonta cuando la pantalla pasa a %s y vuelve", (_name, state) => {
    mockLabelsDialog = <div data-testid="labels-dialog" />;
    const view = render(<PedidosContent />);
    const node = screen.getByTestId("labels-dialog");
    mockPedidosState = state;
    view.rerender(<PedidosContent />);
    expect(screen.getByTestId("labels-dialog")).toBe(node);
    mockPedidosState = { isLoading: false, isError: false };
    view.rerender(<PedidosContent />);
    expect(screen.getByTestId("labels-dialog")).toBe(node);
  });

  it("con la bandera apagada imprime por la ruta vieja y pasa a PREPARADO después de imprimir", async () => {
    mockLabelsEnabled = false;
    jest.mocked(axios.get).mockImplementation(async (url) => ({ data: { orderId: url.match(/order-header\/(?:manual\/)?([^/]+)\/receipt/)![1], orderNumber: "ORD", customer: { fullName: "Cliente" } } }));
    render(<PedidosContent />);
    await act(async () => { await mockActions.onBulkPrint([mockOrders[0], mockOrders[1]] as unknown as Sale[]); });
    expect(mockOpenLabels).not.toHaveBeenCalled();
    expect(printReceipts).toHaveBeenCalledTimes(1);
    expect(axios.patch).toHaveBeenCalledTimes(1);
    expect(axios.patch).toHaveBeenCalledWith(expect.stringContaining("/order-header/order-1"), expect.objectContaining({ status: "PREPARADO" }));
  });
});


describe("Pedidos — anulación en envío conserva la reserva hasta retorno físico", () => {
  test.each(["status", "cancel", "return"])("%s action opens physical return without writing status", async (entry) => {
    mockOrders[0] = { ...mockOrders[0], status: "EN_ENVIO", unitAssignmentStatus: "CONFIRMED", unitCatalogValidated: true };
    render(<PedidosContent />);
    await act(async () => {
      if (entry === "status") await mockActions.onChangeStatus("order-1", "ANULADO");
      else if (entry === "cancel") mockActions.onCancel(mockOrders[0] as unknown as Sale);
      else await mockActions.onCourierReturn(mockOrders[0] as unknown as Sale);
    });
    expect(await screen.findByTestId("lifecycle-flow")).toHaveTextContent("return:order-1");
    expect(screen.queryByRole("button", { name: "Confirmar anulación normal" })).not.toBeInTheDocument();
    expect(axios.patch).not.toHaveBeenCalled();
    expect(axios.post).not.toHaveBeenCalled();
  });
  test("UNKNOWN consults context before opening a return from the direct cancel action", async () => {
    mockOrders[0] = { ...mockOrders[0], status: "EN_ENVIO", unitAssignmentStatus: "PENDING_SELECTION", unitCatalogValidated: false };
    jest.mocked(axios.get).mockResolvedValue({ data: { orderId: "order-1", status: "EN_ENVIO", items: [{ trackingMode: "SERIAL" }] } });
    render(<PedidosContent />);
    await act(async () => { mockActions.onCancel(mockOrders[0] as unknown as Sale); });
    expect(await screen.findByTestId("lifecycle-flow")).toHaveTextContent("return:order-1");
    expect(axios.get).toHaveBeenCalledWith(expect.stringContaining("/unit-lifecycle/context"), expect.anything());
    expect(axios.patch).not.toHaveBeenCalled();
  });
  test("NONE keeps its cancellation modal and exact legacy payload", async () => {
    mockOrders[0] = { ...mockOrders[0], status: "EN_ENVIO", unitAssignmentStatus: "NONE", unitCatalogValidated: true };
    render(<PedidosContent />);
    await act(async () => { mockActions.onCancel(mockOrders[0] as unknown as Sale); });
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: "Confirmar anulación normal" })); });
    expect(axios.patch).toHaveBeenCalledWith(expect.stringMatching(/\/order-header\/order-1$/), { status: "ANULADO", cancellationReason: "OTHER", notes: "Cliente canceló", userId: "operator" });
    expect(axios.get).not.toHaveBeenCalled();
    expect(screen.queryByTestId("lifecycle-flow")).not.toBeInTheDocument();
  });
});

describe("Pedidos — motivo del fallo al imprimir etiquetas en lote", () => {
  const printWindow = { close: jest.fn() } as unknown as Window;
  const httpError = (status: number) =>
    new AxiosError(`Request failed with status code ${status}`, "ERR_BAD_RESPONSE", undefined, undefined, { status, data: {} } as AxiosResponse);
  const receiptFor = (url: string) => ({ data: { orderId: url.match(/order-header\/(?:manual\/)?([^/]+)\/receipt/)![1], orderNumber: "ORD", customer: { fullName: "Cliente" } } });

  beforeEach(() => {
    mockAuth = { company: { id: "company-1" }, user: { id: "user-1" } };
    jest.mocked(openPrintWindow).mockReturnValue(printWindow);
    jest.mocked(printReceipts).mockResolvedValue(undefined);
    jest.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    jest.mocked(axios.get).mockReset();
    jest.mocked(printReceipts).mockReset();
    jest.mocked(console.error).mockRestore();
  });

  it("nombra el pedido y el motivo cuando no se pudo obtener ninguno", async () => {
    jest.mocked(axios.get).mockRejectedValue(httpError(404));
    render(<PedidosContent />);
    await act(async () => { await mockActions.onBulkPrint([mockOrders[0]] as unknown as Sale[]); });
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("ORD-1: El pedido no se encontró"));
    expect(printReceipts).not.toHaveBeenCalled();
    expect(printWindow.close).toHaveBeenCalled();
  });

  it("nombra el pedido y el motivo cuando solo algunos fallan e imprime el resto", async () => {
    jest.mocked(axios.get).mockImplementation(async (url) => {
      if (url.includes("order-1")) throw httpError(500);
      return receiptFor(url);
    });
    render(<PedidosContent />);
    await act(async () => { await mockActions.onBulkPrint(mockOrders.slice(0, 2) as unknown as Sale[]); });
    expect(jest.mocked(printReceipts).mock.calls[0][0].map((receipt) => receipt.orderId)).toEqual(["order-2"]);
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining("Se imprimieron 1 etiqueta(s)."));
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining("ORD-1: El servidor falló (HTTP 500)"));
  });

  it("incluye el motivo cuando falla la generación de las etiquetas", async () => {
    jest.mocked(axios.get).mockImplementation(async (url) => receiptFor(url));
    jest.mocked(printReceipts).mockRejectedValue(new Error("No se pudo cargar el logo"));
    render(<PedidosContent />);
    await act(async () => { await mockActions.onBulkPrint([mockOrders[0]] as unknown as Sale[]); });
    expect(toast.error).toHaveBeenCalledWith("No se pudieron generar las etiquetas: No se pudo cargar el logo");
  });
});

describe("Pedidos — aviso de adelantos sin aprobar antes de despachar", () => {
  // order-1 tiene un Yape de S/ 20 sin aprobar sobre S/ 100; order-2 y order-3 no tienen pagos.
  beforeEach(() => {
    mockOrders[0].payments = [{ id: "p1", amount: "20.00", status: "PENDING", paymentMethod: "YAPE" }] as unknown as OrderHeader["payments"];
    for (const order of mockOrders) order.courier = "Shalom";
  });
  const patchCalls = () => jest.mocked(axios.patch).mock.calls;

  it("al generar guía avisa del adelanto y NO abre la selección hasta confirmar", async () => {
    render(<PedidosContent />);
    fireEvent.click(screen.getByRole("button", { name: "Armar guías" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("1 pedido tiene un adelanto sin aprobar");
    expect(dialog).toHaveTextContent("ORD-1");
    expect(dialog).toHaveTextContent("Si generas la guía ahora");
    expect(screen.queryByTestId("guide-selection")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Generar guía igual" }));

    expect(await screen.findByTestId("guide-selection")).toHaveTextContent("order-1,order-2,order-3");
  });

  it("cancelar el aviso deja la creación de guía sin abrir", async () => {
    render(<PedidosContent />);
    fireEvent.click(screen.getByRole("button", { name: "Armar guías" }));

    fireEvent.click(await screen.findByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.queryByTestId("guide-selection")).not.toBeInTheDocument();
  });

  it("sin adelantos pendientes la guía se abre directo, sin aviso", async () => {
    mockOrders[0].payments = [];
    render(<PedidosContent />);
    fireEvent.click(screen.getByRole("button", { name: "Armar guías" }));

    expect(await screen.findByTestId("guide-selection")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("al agregar a una guía existente también avisa y recién abre al confirmar", async () => {
    render(<PedidosContent />);
    await act(async () => { void mockActions.onOpenAddToGuide(mockOrders.map(mapOrderToSale)); });

    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Si los agregas a la guía ahora");
    expect(screen.queryByTestId("add-selection")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Agregar igual" }));
    expect(await screen.findByTestId("add-selection")).toBeInTheDocument();
  });

  it("al pasar UN pedido a «En envío» avisa y no cambia el estado hasta confirmar", async () => {
    render(<PedidosContent />);
    await act(async () => { void mockActions.onChangeStatus("order-1", "EN_ENVIO"); });

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Si lo pasas a «En envío»");
    expect(patchCalls()).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: /Pasar a En envío igual/ }));

    await waitFor(() => expect(patchCalls().length).toBeGreaterThan(0));
    expect(patchCalls().every(([url]) => String(url).endsWith("/order-1"))).toBe(true);
  });

  it("en el cambio masivo solo lista los pedidos con adelanto pendiente y ejecuta al confirmar", async () => {
    render(<PedidosContent />);
    await act(async () => { void mockActions.onBulkStatusChange(["order-1", "order-2"], "EN_ENVIO"); });

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("ORD-1");
    expect(dialog).not.toHaveTextContent("ORD-2");
    expect(patchCalls()).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: /Pasar a En envío igual/ }));

    await waitFor(() => expect(patchCalls().length).toBeGreaterThan(0));
  });

  it("un estado que no entrega al courier (Llamado) no avisa aunque haya adelanto pendiente", async () => {
    render(<PedidosContent />);
    await act(async () => { void mockActions.onChangeStatus("order-1", "LLAMADO"); });

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await waitFor(() => expect(patchCalls().length).toBeGreaterThan(0));
  });
});

describe("Nueva guía — aviso de adelantos sin aprobar antes de asignar", () => {
  beforeEach(() => {
    mockOrders[0].payments = [{ id: "p1", amount: "20.00", status: "PENDING", paymentMethod: "YAPE" }] as unknown as OrderHeader["payments"];
  });
  function openSelection() {
    render(<NuevaGuiaDialog open onOpenChange={jest.fn()} />);
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
  }

  it("«Generar guía» avisa del adelanto y recién abre la selección al confirmar", async () => {
    openSelection();
    fireEvent.click(screen.getByRole("button", { name: "Generar guía (3)" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("1 pedido tiene un adelanto sin aprobar");
    expect(dialog).toHaveTextContent("ORD-1");
    expect(screen.queryByTestId("guide-selection")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Generar guía igual" }));

    expect(await screen.findByTestId("guide-selection")).toHaveTextContent("order-1,order-2,order-3");
  });

  it("«Agregar a guía existente» también avisa antes de abrir", async () => {
    openSelection();
    fireEvent.click(screen.getByRole("button", { name: /Agregar a guía existente/ }));

    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Si los agregas a la guía ahora");
    expect(screen.queryByTestId("add-selection")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Agregar igual" }));

    expect(await screen.findByTestId("add-selection")).toBeInTheDocument();
  });

  it("cancelar el aviso no abre nada", async () => {
    openSelection();
    fireEvent.click(screen.getByRole("button", { name: "Generar guía (3)" }));

    fireEvent.click(await screen.findByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.queryByTestId("guide-selection")).not.toBeInTheDocument();
  });

  it("solo cuenta los pedidos seleccionados: si el que tiene adelanto pendiente no está elegido, no avisa", async () => {
    render(<NuevaGuiaDialog open onOpenChange={jest.fn()} />);
    const boxes = screen.getAllByRole("checkbox");
    fireEvent.click(boxes[boxes.length - 1]);
    fireEvent.click(screen.getByRole("button", { name: "Generar guía (1)" }));

    expect(await screen.findByTestId("guide-selection")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("sin adelantos pendientes abre directo", async () => {
    mockOrders[0].payments = [];
    openSelection();
    fireEvent.click(screen.getByRole("button", { name: "Generar guía (3)" }));

    expect(await screen.findByTestId("guide-selection")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});

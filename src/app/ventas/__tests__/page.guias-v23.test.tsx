import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/** FEAT-43 T4 — Ventas con la versión 2.3: situación, «Qué responder» y pedir un cambio. */

let mockBusqueda = "";
jest.mock("@/components/guides-v23/QueResponderPanel", () => ({ QueResponderPanel: ({ orderId }: { orderId: string }) => <p>respuesta {orderId}</p> }));
jest.mock("@/components/guides-v23/NuevaSolicitudDialog", () => ({ NuevaSolicitudDialog: ({ orderId }: { orderId: string }) => <p>cambio {orderId}</p> }));
jest.mock("@/components/guides-v23/CambioDialog", () => ({ CambioDialog: ({ orderId, cambioId }: { orderId: string; cambioId?: string }) => <p>caso {orderId} {cambioId ?? "nuevo"}</p> }));
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => true }));
jest.mock("@/hooks/useGuiasT4", () => ({ useSolicitudesAbiertas: () => ({ data: { items: [{ id: "x", orderId: "o-1", tipo: "destino", estado: "revision" }] } }) }));
jest.mock("@/hooks/useChatSalesFilter", () => ({
  useChatSalesFilter: () => ({ hasCrm: false, solo: false, checked: false, setChecked: jest.fn(), active: false }),
}));
jest.mock("axios", () => ({
  default: { get: jest.fn(), patch: jest.fn(), post: jest.fn() },
  get: jest.fn(),
  patch: jest.fn(),
  post: jest.fn(),
}));
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: jest.requireMock("axios") }));
jest.mock("@/contexts/BusinessScopeContext", () => ({ useBusinessScope: () => ({ scopeKey: "company-1:business:store-1", storeIds: ["store-1"] }) }));
jest.mock("@/hooks/useInvalidateBusinessData", () => ({ useInvalidateBusinessData: () => jest.fn() }));
jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn(), info: jest.fn() },
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  useSearchParams: () => new URLSearchParams(mockBusqueda),
  usePathname: () => "/ventas",
}));
jest.mock("@/services/atencionClienteService", () => ({
  enviarPedidoALima: jest.fn(),
  reassignSeller: jest.fn(),
}));
jest.mock("@/hooks/useBusinessOrders", () => ({ useBusinessOrders: jest.fn() }));
jest.mock("@/hooks/useBusinessSalesPage", () => ({ useBusinessSalesPage: jest.fn() }));
jest.mock("@/services/businessSalesService", () => ({ getBusinessSalesExport: jest.fn() }));
jest.mock("@/hooks/useBusinessOrdersCount", () => ({
  useBusinessOrdersCount: () => ({ count: 0, loading: false, error: false, retry: jest.fn(), refetch: jest.fn() }),
}));
jest.mock("@/lib/peruDate", () => ({ ...jest.requireActual("@/lib/peruDate"), todayInPeru: () => "2026-09-26" }));
jest.mock("@/components/modals/CustomerServiceModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/modals/CommentsTimelineModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/modals/PaymentVerificationModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/modals/ImportSalesModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/modals/CreateGuideModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/modals/CancellationModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/modals/ReassignSellerModal", () => ({ __esModule: true, default: () => null }));

import { useAuth } from "@/contexts/AuthContext";
import { useBusinessOrders } from "@/hooks/useBusinessOrders";
import { useBusinessSalesPage } from "@/hooks/useBusinessSalesPage";
import type { OrderHeader } from "@/interfaces/IOrder";
import VentasPage from "../page";

// Pedido de la pestaña Pendientes (mismo fixture que el aviso de Estado).
function pedido(overrides: Record<string, unknown> = {}) {
  return {
    id: "o-1",
    orderNumber: "ORD-001",
    customer: { id: "c-1", fullName: "Cliente 1", phoneNumber: "999111222" },
    deliveryType: "DOMICILIO",
    grandTotal: "100.00",
    status: "PENDIENTE",
    salesRegion: "LIMA",
    items: [],
    payments: [],
    externalSource: "shopify",
    shopifyCommercialGate: true,
    commercialCommittedAt: null,
    stockVersion: 0,
    created_at: "2026-09-25T15:00:00.000Z",
    updated_at: "2026-09-25T15:00:00.000Z",
    ...overrides,
  } as unknown as OrderHeader;
}

function mockPage(orders: OrderHeader[], totalsHidden = false) {
  jest.mocked(useBusinessOrders).mockReturnValue({
    orders, loading: false, error: false, retry: jest.fn(), refetch: jest.fn(),
  } as unknown as ReturnType<typeof useBusinessOrders>);
  jest.mocked(useBusinessSalesPage).mockReturnValue({
    data: {
      totalsHidden,
      data: orders, total: orders.length, page: 1, totalPages: 1,
      counts: { pendientes: orders.length, anuladas: 0, todas: orders.length, pendientesAntiguos: 0 },
      kpis: { pendientes: orders.length, anuladas: 0, amounts: [] },
      metadata: { products: [] },
    },
    isFetching: false, isError: false, isDebouncing: false, refetch: jest.fn(),
  } as unknown as ReturnType<typeof useBusinessSalesPage>);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockBusqueda = "";
  jest.mocked(useAuth).mockReturnValue({
    auth: {
      user: { id: "user-1", name: "Ana", surname: "V", role: "ADMIN", permissions: [] },
      company: { id: "company-1", name: "Powip Test", stores: [] },
    },
    selectedStoreId: "store-1",
  } as unknown as ReturnType<typeof useAuth>);
});

const consulta = () => jest.mocked(useBusinessSalesPage).mock.calls.at(-1)!;

it("marca la solicitud abierta y abre «Qué responder» y «Pedir un cambio» desde la fila", async () => {
  mockPage([pedido(), pedido({ id: "o-2", orderNumber: "ORD-002" })]);
  render(<VentasPage />);
  const fila = (await screen.findByText("ORD-001")).closest("tr")!;
  expect(within(fila).getByText("📍 Destino equivocado")).toBeInTheDocument();
  expect(screen.queryByText("respuesta o-1")).not.toBeInTheDocument();
  await userEvent.click(within(fila).getByRole("button", { name: "Qué responder" }));
  expect(screen.getByText("respuesta o-1")).toBeInTheDocument();
  await userEvent.click(within(fila).getByRole("button", { name: "Ocultar" }));
  expect(screen.queryByText("respuesta o-1")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Pedir un cambio de ORD-002" }));
  await userEvent.click(await screen.findByRole("menuitem", { name: "Cambiar destino, contacto o clave" }));
  expect(screen.getByText("cambio o-2")).toBeInTheDocument();
});

it("FEAT-44: etiquetas, «Faltante o cambio» solo si ya salió, «Ver cambio» si hay uno abierto y filtro Tipo", async () => {
  mockBusqueda = "search=ORD";
  const caso = { id: "c1", codigo: "ORD-003-C1", tipo: "FALTANTE", abierto: true, esVinculado: false, origen: "ORD-003", situacion: "En ruta", entrega: ["1 × Polo"] };
  mockPage([
    pedido({ cambios: [] }), pedido({ id: "o-2", orderNumber: "ORD-002", status: "ENTREGADO", cambios: [] }),
    pedido({ id: "o-3", orderNumber: "ORD-003", status: "ENTREGADO", cambios: [caso] }),
  ]);
  render(<VentasPage />);
  await screen.findByText("ORD-001");
  const menu = async (n: string) => {
    await userEvent.click(screen.getByRole("button", { name: `Pedir un cambio de ${n}` }));
    return (await screen.findAllByRole("menuitem")).map((i) => i.textContent);
  };
  expect(await menu("ORD-001")).toEqual(["Cambiar destino, contacto o clave"]);
  await userEvent.keyboard("{Escape}");
  expect(await menu("ORD-002")).toContain("Faltante o cambio");
  await userEvent.click(screen.getByRole("menuitem", { name: "Faltante o cambio" }));
  expect(screen.getByText("caso o-2 nuevo")).toBeInTheDocument();
  expect(await menu("ORD-003")).toContain("Ver cambio");
  await userEvent.keyboard("{Escape}");
  const fila = within(screen.getByText("ORD-003").closest("tr")!);
  expect(fila.getByText("Venta")).toBeInTheDocument();
  expect(fila.getByText("En ruta")).toBeInTheDocument();
  await userEvent.click(fila.getByRole("button", { name: "＋ FALTANTE" }));
  expect(screen.getByText("caso o-3 c1")).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByRole("combobox", { name: "Tipo" }), "Con cambio o faltante abierto");
  await waitFor(() => expect(JSON.stringify(consulta())).toContain('"tipo":"abierto"'));
});

it("el aviso abre «Todas» con el pedido buscado y su respuesta desplegada; la situación filtra en el servidor", async () => {
  mockBusqueda = "search=ORD-001";
  mockPage([pedido()]);
  render(<VentasPage />);
  expect(await screen.findByText("respuesta o-1")).toBeInTheDocument();
  expect(JSON.stringify(consulta())).toContain('"tab":"todas"');
  expect(JSON.stringify(consulta())).toContain('"search":"ORD-001"');
  await userEvent.click(screen.getByRole("button", { name: "En agencia" }));
  await waitFor(() => expect(JSON.stringify(consulta())).toContain('"situacion":"a"'));
});

it("el rol Ventas no edita lo que ya salió", async () => {
  jest.mocked(useAuth).mockReturnValue({
    auth: { user: { id: "u", role: "VENTAS", permissions: [] }, company: { id: "company-1", name: "Powip Test", stores: [] } }, selectedStoreId: "store-1",
  } as unknown as ReturnType<typeof useAuth>);
  mockPage([pedido({ status: "EN_ENVIO" }), pedido({ id: "o-2", orderNumber: "ORD-002" })], true);
  render(<VentasPage />);
  const fila = (n: string) => within(screen.getByText(n).closest("tr")!);
  await screen.findByText("ORD-001");
  expect(fila("ORD-001").getByTitle(/Ya salió/)).toBeDisabled();
  expect(fila("ORD-002").getByTitle("Editar")).toBeEnabled();
});

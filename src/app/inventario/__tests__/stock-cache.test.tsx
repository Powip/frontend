import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fetchBusinessInventoryItems, type BusinessInventoryItem } from "@/services/businessInventoryItemsService";
import { getMyWarehouses } from "@/services/userWarehousesService";
import { catalogStockKey, inventoryStockKey } from "@/lib/inventory/stockCache";
import InventarioView from "../_components/InventarioView";

// /inventario muestra al instante el stock que ya descargó /productos (o ella misma) y lo actualiza por detrás.

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn() }), usePathname: () => "/inventario/stock" }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { accessToken: "t", company: { id: "c1" }, user: { id: "u1", role: "ADMINISTRADOR" } }, hasPermission: () => true }) }));
jest.mock("@/contexts/BusinessScopeContext", () => ({ useBusinessScope: () => ({ scope: "business", storeIds: ["s1"], canFetch: true }) }));
jest.mock("@/hooks/useBusinessInventories", () => ({
  useBusinessInventories: () => ({ inventories: [{ id: "inv-1", name: "Central", storeId: "s1" }, { id: "inv-2", name: "Surco", storeId: "s1" }], isSuccess: true, isPending: false, error: null, refetch: jest.fn() }),
}));
jest.mock("@/services/businessInventoryItemsService", () => ({ ...jest.requireActual("@/services/businessInventoryItemsService"), fetchBusinessInventoryItems: jest.fn() }));
jest.mock("@/services/userWarehousesService", () => ({ getMyWarehouses: jest.fn() }));
jest.mock("@/services/packsService", () => ({ listAllPacks: jest.fn().mockResolvedValue([]) }));
jest.mock("@/services/warehousesService", () => ({ listWarehouses: jest.fn().mockResolvedValue({ warehouses: [], links: [] }), getInventoryRules: jest.fn().mockResolvedValue({}) }));
jest.mock("@/hooks/useInventoryAlerts", () => ({ useInventoryAlerts: () => ({ data: { generatedAt: "", total: 0, alerts: [] } }) }));
jest.mock("@/hooks/useStockCoverage", () => ({ useStockCoverage: () => ({ byVariant: undefined, targetDays: 30, windowDays: null }) }));
jest.mock("@/components/header/HeaderConfig", () => ({ HeaderConfig: () => null }));
jest.mock("@/app/productos/shopify-sync-wizard", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/inventory/MovementHistoryTable", () => ({ MovementHistoryTable: () => null }));
jest.mock("@/components/modals/ImportExcelModal", () => ({
  __esModule: true,
  default: ({ open, onSuccess }: { open: boolean; onSuccess: () => void }) => (open ? <button onClick={onSuccess}>Terminar importación de prueba</button> : null),
}));
jest.mock("@/components/modals/AdjustStockModal", () => ({
  __esModule: true,
  default: ({ open, onSuccess }: { open: boolean; onSuccess: () => void }) => (open ? <button onClick={onSuccess}>Confirmar ajuste de prueba</button> : null),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() } }));

const fetchItems = jest.mocked(fetchBusinessInventoryItems);
const scope = { companyId: "c1", userId: "u1", scope: "business" as const, storeIds: ["s1"], inventories: [{ id: "inv-1" }, { id: "inv-2" }] };
const row = (id: string, available: number, inventoryId = "inv-1"): BusinessInventoryItem => ({
  inventoryItemId: `ii-${id}`, productId: `p-${id}`, variantId: `v-${id}`, productName: `Producto ${id}`, sku: `SKU-${id}`, price: 10,
  availableStock: available, physicalStock: available, inventoryId, inventoryName: inventoryId === "inv-1" ? "Central" : "Surco", storeId: "s1",
});
const MINUTE = 60_000;

function pendingFetch() {
  let deliver: (rows: BusinessInventoryItem[]) => void = () => undefined;
  fetchItems.mockReturnValueOnce(new Promise((resolve) => { deliver = resolve; }));
  return (rows: BusinessInventoryItem[]) => deliver(rows);
}

let client: QueryClient;
const open = () => render(<QueryClientProvider client={client}><InventarioView tab="stock" /></QueryClientProvider>);

beforeEach(() => {
  jest.clearAllMocks();
  fetchItems.mockReset();
  jest.mocked(getMyWarehouses).mockResolvedValue({ all: true, inventoryIds: [], operableIds: [] });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 5 * MINUTE, gcTime: 10 * MINUTE } } });
});
afterEach(() => client.clear());

it("llegando desde /productos muestra ese stock al instante y lo reemplaza por el propio", async () => {
  client.setQueryData(catalogStockKey(scope), [row("a", 7), row("quitado", 0)]);
  const deliver = pendingFetch();
  open();
  expect(await screen.findByText("Producto a")).toBeInTheDocument();
  expect(screen.getByTestId("kpi-disponible")).toHaveTextContent("7");
  expect(screen.getByText(/Actualizando/)).toBeInTheDocument();
  deliver([row("a", 5)]);
  await waitFor(() => expect(screen.getByTestId("kpi-disponible")).toHaveTextContent("5"));
  expect(screen.queryByText("Producto quitado")).not.toBeInTheDocument();
  expect(screen.queryByText(/Actualizando/)).not.toBeInTheDocument();
  expect(fetchItems).toHaveBeenCalledTimes(1);
});

it("con el stock de la otra vista no se puede ajustar ni quitar: las acciones esperan al propio", async () => {
  client.setQueryData(catalogStockKey(scope), [row("a", 7)]);
  const deliver = pendingFetch();
  open();
  await screen.findByText("Producto a");
  expect(screen.getByTitle("Ajustar stock")).toBeDisabled();
  expect(screen.getByTitle("Ver movimientos")).toBeDisabled();
  deliver([row("a", 5)]);
  await waitFor(() => expect(screen.getByTitle("Ajustar stock")).toBeEnabled());
});

it("si la actualización falla, avisa en vez de dejar como bueno el stock de la otra vista", async () => {
  client.setQueryData(catalogStockKey(scope), [row("a", 7)]);
  fetchItems.mockRejectedValueOnce(new Error("timeout"));
  open();
  expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar el inventario. timeout");
  expect(screen.queryByText("Producto a")).not.toBeInTheDocument();
});

it("no muestra almacenes ajenos mientras se sabe cuáles ve el usuario", async () => {
  let allow: (scope: { all: boolean; inventoryIds: string[]; operableIds: string[] }) => void = () => undefined;
  jest.mocked(getMyWarehouses).mockReturnValue(new Promise((resolve) => { allow = resolve; }));
  client.setQueryData(catalogStockKey(scope), [row("a", 7), row("ajeno", 9, "inv-2")]);
  fetchItems.mockResolvedValue([row("a", 7)]);
  open();
  expect(screen.queryByText("Producto ajeno")).not.toBeInTheDocument();
  allow({ all: false, inventoryIds: ["inv-1"], operableIds: ["inv-1"] });
  expect(await screen.findByText("Producto a")).toBeInTheDocument();
  expect(screen.queryByText("Producto ajeno")).not.toBeInTheDocument();
});

it("con «Incluir inactivas» no reutiliza el stock de /productos, que no las trae", async () => {
  client.setQueryData(catalogStockKey(scope), [row("a", 7)]);
  fetchItems.mockResolvedValueOnce([row("a", 7)]);
  open();
  await waitFor(() => expect(screen.queryByText(/Actualizando/)).not.toBeInTheDocument());
  await screen.findByText("Producto a");
  pendingFetch();
  fireEvent.click(screen.getByRole("checkbox", { name: /inactiv/i }));
  await waitFor(() => expect(fetchItems).toHaveBeenLastCalledWith(expect.objectContaining({ includeInactive: true })));
  expect(screen.queryByText("Producto a")).not.toBeInTheDocument();
});

it.each([
  ["hace menos de un minuto no vuelve a descargar", MINUTE - 5_000, 0],
  ["hace más de un minuto muestra lo guardado y lo actualiza", MINUTE + 5_000, 1],
])("al volver a /inventario, lo descargado %s", async (_label, age, calls) => {
  client.setQueryData(inventoryStockKey(scope, false), [row("a", 7)], { updatedAt: Date.now() - age });
  fetchItems.mockResolvedValue([row("a", 6)]);
  open();
  expect(await screen.findByText("Producto a")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByTestId("kpi-disponible")).toHaveTextContent(calls ? "6" : "7"));
  expect(fetchItems).toHaveBeenCalledTimes(calls);
});

it("un cambio hecho mientras llega el stock no lo deja con el dato de antes", async () => {
  const deliverBefore = pendingFetch();
  const deliverAfter = pendingFetch();
  open();
  await waitFor(() => expect(fetchItems).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: /Importar Excel/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Terminar importación de prueba" }));
  await waitFor(() => expect(fetchItems).toHaveBeenCalledTimes(2));
  deliverBefore([row("a", 7)]);
  deliverAfter([row("a", 12)]);
  await waitFor(() => expect(screen.getByTestId("kpi-disponible")).toHaveTextContent("12"));
});

it("después de un ajuste, lo que descargó /productos queda vencido", async () => {
  fetchItems.mockResolvedValue([row("a", 7)]);
  open();
  await screen.findByText("Producto a");
  client.setQueryData(catalogStockKey(scope), [row("a", 7)]);
  fireEvent.click(screen.getByTitle("Ajustar stock"));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar ajuste de prueba" }));
  await waitFor(() => expect(fetchItems).toHaveBeenCalledTimes(2));
  expect(client.getQueryState(catalogStockKey(scope))?.isInvalidated).toBe(true);
  await waitFor(() => expect(client.getQueryState(inventoryStockKey(scope, false))?.isInvalidated).toBe(false));
});

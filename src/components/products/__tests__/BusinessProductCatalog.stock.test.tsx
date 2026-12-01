import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useBusinessScope } from "@/contexts/BusinessScopeContext";
import { useBusinessInventories } from "@/hooks/useBusinessInventories";
import { fetchBusinessInventoryItems, type BusinessInventoryItem } from "@/services/businessInventoryItemsService";
import { fetchBusinessProducts, type BusinessProduct } from "@/services/businessProductsService";
import { inventoryStockKey } from "@/lib/inventory/stockCache";
import BusinessProductCatalog from "../BusinessProductCatalog";

// El catálogo no espera al stock: la lista sale con los productos y «Disponible» se completa al llegar.

jest.mock("next/navigation", () => ({ usePathname: () => "/productos", useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { accessToken: "t", company: { id: "c1" }, user: { id: "u1" } } }) }));
jest.mock("@/contexts/BusinessScopeContext", () => ({ useBusinessScope: jest.fn() }));
jest.mock("@/hooks/useBusinessInventories", () => ({ useBusinessInventories: jest.fn() }));
jest.mock("@/hooks/useCompanyBrands", () => ({ useCompanyBrands: () => ({ brands: [], isLoading: false, createBrand: jest.fn() }) }));
jest.mock("@/hooks/useCatalogCategories", () => ({ useCatalogCategories: () => ({ tree: [], isLoading: false, error: null }) }));
jest.mock("@/services/businessProductsService", () => ({ ...jest.requireActual("@/services/businessProductsService"), fetchBusinessProducts: jest.fn() }));
jest.mock("@/services/businessInventoryItemsService", () => ({ ...jest.requireActual("@/services/businessInventoryItemsService"), fetchBusinessInventoryItems: jest.fn() }));
jest.mock("@/services/productChannelsService", () => ({ getChannelSummary: jest.fn().mockResolvedValue({ channels: [], ownPrices: [] }) }));
jest.mock("@/services/promotionsService", () => ({ listPromotions: jest.fn().mockResolvedValue([]) }));

const product = (id: string, name: string): BusinessProduct => ({ id, companyId: "c1", name, sku: id, status: true, priceVta: 10, variants: [{ id: `v-${id}` }] });
const stockOf = (productId: string, available: number): BusinessInventoryItem => ({
  inventoryItemId: `ii-${productId}`, productId, variantId: `v-${productId}`, productName: productId, sku: productId, price: 0,
  availableStock: available, physicalStock: available, inventoryId: "inv-1", inventoryName: "Principal", storeId: "s1",
});
const refetchWarehouses = jest.fn();
const warehousesReady = { inventories: [{ id: "inv-1", name: "Principal", storeId: "s1" }], isSuccess: true, isPending: false, error: null, refetch: refetchWarehouses };
const rowOf = async (name: string) => (await screen.findByText(name)).closest("tr")!;

const inventoryStock = (scope: "business" | "store") =>
  inventoryStockKey({ companyId: "c1", userId: "u1", scope, storeIds: ["s1"], inventories: warehousesReady.inventories }, false);

function renderCatalog(client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  return render(<QueryClientProvider client={client}><BusinessProductCatalog onCreate={jest.fn()} /></QueryClientProvider>);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useBusinessScope).mockReturnValue({ scope: "business", storeIds: ["s1"], canFetch: true } as unknown as ReturnType<typeof useBusinessScope>);
  jest.mocked(useBusinessInventories).mockReturnValue(warehousesReady as unknown as ReturnType<typeof useBusinessInventories>);
  jest.mocked(fetchBusinessProducts).mockResolvedValue([product("p1", "Polo"), product("p2", "Gorra")]);
});

describe("/productos en «Todo el negocio»", () => {
  it("muestra los productos mientras el stock sigue en camino, sin inventar un 0", async () => {
    let deliver: (rows: BusinessInventoryItem[]) => void = () => undefined;
    jest.mocked(fetchBusinessInventoryItems).mockReturnValue(new Promise((resolve) => { deliver = resolve; }));
    renderCatalog();
    const polo = await rowOf("Polo");
    expect(within(polo).getByLabelText("Cargando disponible")).toBeInTheDocument();
    expect(within(polo).queryByText("0")).not.toBeInTheDocument();
    deliver([stockOf("p1", 7)]);
    expect(await within(polo).findByText("7")).toBeInTheDocument();
    expect(within(polo).queryByLabelText("Cargando disponible")).not.toBeInTheDocument();
    expect(within(await rowOf("Gorra")).getByText("0")).toBeInTheDocument();
  });

  it("llegando desde /inventario, «Disponible» sale al instante y se actualiza al llegar lo propio", async () => {
    let deliver: (rows: BusinessInventoryItem[]) => void = () => undefined;
    jest.mocked(fetchBusinessInventoryItems).mockReturnValue(new Promise((resolve) => { deliver = resolve; }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(inventoryStock("business"), [stockOf("p1", 8)]);
    renderCatalog(client);
    const polo = await rowOf("Polo");
    expect(within(polo).getByText("8")).toBeInTheDocument();
    expect(fetchBusinessInventoryItems).toHaveBeenCalledTimes(1);
    deliver([stockOf("p1", 6)]);
    expect(await within(polo).findByText("6")).toBeInTheDocument();
  });

  it("también muestra los productos mientras cargan los almacenes", async () => {
    jest.mocked(useBusinessInventories).mockReturnValue({ ...warehousesReady, inventories: [], isSuccess: false, isPending: true } as unknown as ReturnType<typeof useBusinessInventories>);
    renderCatalog();
    expect(within(await rowOf("Polo")).getByLabelText("Cargando disponible")).toBeInTheDocument();
    expect(fetchBusinessInventoryItems).not.toHaveBeenCalled();
  });

  it("si el stock falla, la lista queda, «Disponible» muestra «—» y se puede reintentar", async () => {
    jest.mocked(fetchBusinessInventoryItems).mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce([stockOf("p1", 4)]);
    renderCatalog();
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar el stock");
    const polo = await rowOf("Polo");
    expect(within(polo).getByTitle("No se pudo cargar el stock")).toHaveTextContent("—");
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await within(polo).findByText("4")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("el filtro «Stock» espera al stock: no clasifica productos con datos que aún no llegan", async () => {
    let deliver: (rows: BusinessInventoryItem[]) => void = () => undefined;
    jest.mocked(fetchBusinessInventoryItems).mockReturnValue(new Promise((resolve) => { deliver = resolve; }));
    renderCatalog();
    await rowOf("Polo");
    await userEvent.selectOptions(screen.getByLabelText("Stock"), "sin");
    expect(screen.getByRole("status")).toHaveTextContent("Cargando");
    expect(screen.queryByText("Polo")).not.toBeInTheDocument();
    deliver([stockOf("p1", 7)]);
    expect(await screen.findByText("Gorra")).toBeInTheDocument();
    expect(screen.queryByText("Polo")).not.toBeInTheDocument();
  });

  it("si fallan los productos, el catálogo avisa como siempre", async () => {
    jest.mocked(fetchBusinessInventoryItems).mockResolvedValue([]);
    jest.mocked(fetchBusinessProducts).mockRejectedValue(new Error("401"));
    renderCatalog();
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar el catálogo. 401");
  });
});

describe("/productos en una tienda", () => {
  beforeEach(() => {
    jest.mocked(useBusinessScope).mockReturnValue({ scope: "store", storeIds: ["s1"], canFetch: true } as unknown as ReturnType<typeof useBusinessScope>);
  });

  it("espera al stock, que es lo que dice qué productos son de la tienda", async () => {
    let deliver: (rows: BusinessInventoryItem[]) => void = () => undefined;
    jest.mocked(fetchBusinessInventoryItems).mockReturnValue(new Promise((resolve) => { deliver = resolve; }));
    renderCatalog();
    expect(await screen.findByRole("status")).toHaveTextContent("Cargando");
    expect(screen.queryByText("Polo")).not.toBeInTheDocument();
    deliver([stockOf("p1", 7)]);
    expect(await screen.findByText("Polo")).toBeInTheDocument();
    expect(screen.queryByText("Gorra")).not.toBeInTheDocument();
  });

  it("no usa el stock de /inventario, que no lista lo quitado del almacén y escondería productos", async () => {
    jest.mocked(fetchBusinessInventoryItems).mockReturnValue(new Promise(() => undefined));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(inventoryStock("store"), [stockOf("p1", 8)]);
    renderCatalog(client);
    await waitFor(() => expect(client.getQueryData(["business-product-catalog", "c1", "u1"])).toHaveLength(2));
    await act(async () => undefined);
    expect(screen.getByRole("status")).toHaveTextContent("Cargando");
    expect(screen.queryByText("Polo")).not.toBeInTheDocument();
  });

  it("si el stock falla, avisa en vez de mostrar la tienda vacía", async () => {
    jest.mocked(fetchBusinessInventoryItems).mockRejectedValue(new Error("timeout"));
    renderCatalog();
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar el catálogo. timeout");
  });
});

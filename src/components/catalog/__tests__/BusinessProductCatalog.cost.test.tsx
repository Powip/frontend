import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import BusinessProductCatalog from "@/components/products/BusinessProductCatalog";
import { fetchBusinessProducts, type BusinessProduct } from "@/services/businessProductsService";
import { fetchBusinessInventoryItems } from "@/services/businessInventoryItemsService";
import { getChannelSummary } from "@/services/productChannelsService";
import { listPromotions } from "@/services/promotionsService";
import { getVariantCosts, setVariantCosts } from "@/services/purchasesService";

let mockRole = "ADMINISTRADOR";
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }), usePathname: () => "/productos" }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { accessToken: "t", user: { id: "u1", role: mockRole }, company: { id: "c1" } } }) }));
jest.mock("@/contexts/BusinessScopeContext", () => ({ useBusinessScope: () => ({ scope: "business", storeIds: ["s1"], canFetch: true }) }));
jest.mock("@/hooks/useBusinessInventories", () => ({ useBusinessInventories: () => ({ inventories: [{ id: "inv-1", name: "Principal", storeId: "s1" }], isSuccess: true, isPending: false, error: null, refetch: jest.fn() }) }));
jest.mock("@/hooks/useCompanyBrands", () => ({ useCompanyBrands: () => ({ brands: [], isLoading: false, createBrand: jest.fn() }) }));
jest.mock("@/hooks/useCatalogCategories", () => ({ useCatalogCategories: () => ({ tree: [], isLoading: false, error: null }) }));
jest.mock("@/services/businessProductsService", () => ({
  ...jest.requireActual("@/services/businessProductsService"),
  fetchBusinessProducts: jest.fn(),
}));
jest.mock("@/services/businessInventoryItemsService", () => ({ ...jest.requireActual("@/services/businessInventoryItemsService"), fetchBusinessInventoryItems: jest.fn() }));
jest.mock("@/services/productChannelsService", () => ({ getChannelSummary: jest.fn() }));
jest.mock("@/services/promotionsService", () => ({ listPromotions: jest.fn() }));
jest.mock("@/services/purchasesService", () => ({ getVariantCosts: jest.fn(), setVariantCosts: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const PRODUCTS: BusinessProduct[] = [
  {
    id: "p1", companyId: "c1", name: "Polo básico", sku: "POL-1", status: true, priceVta: 35, type: "variantes",
    variants: [
      { id: "v1", attributeValues: { Talla: "S" }, priceBase: "99.00", priceVta: "35.00" },
      { id: "v2", attributeValues: { Talla: "M" }, priceBase: "99.00", priceVta: "35.00" },
      { id: "v3", attributeValues: { Talla: "L" }, priceBase: "50.00", isActive: false },
    ],
  },
  { id: "p2", companyId: "c1", name: "Gorra", sku: "GOR-1", status: true, priceVta: 20, type: "simple", variants: [{ id: "v4", attributeValues: { Title: "Default Title" }, priceBase: "8.50", priceVta: "20.00" }] },
  { id: "p3", companyId: "c1", name: "Taza sin costo", sku: "TAZ-1", status: true, priceVta: 15, type: "simple", variants: [{ id: "v5", attributeValues: {}, priceBase: "0.00", priceVta: "15.00" }] },
  // Un pack no guarda costo: `priceBase` siempre 0 (se calcula con sus componentes).
  { id: "p4", companyId: "c1", name: "Pack verano", sku: "PCK-1", status: true, priceVta: 60, type: "pack", variants: [{ id: "v6", attributeValues: {}, priceBase: "0.00" }] },
  { id: "p5", companyId: "c1", name: "Vaso desactivado", sku: "VAS-1", status: true, priceVta: 9, type: "simple", variants: [{ id: "v7", attributeValues: {}, priceBase: "3.00", priceVta: "9.00", isActive: false }] },
];
/** Promedios de Inventario: el Polo ya lo tiene; el resto no. */
const COSTS: Record<string, number> = { v1: 10, v2: 12 };

function renderCatalog() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><BusinessProductCatalog onCreate={jest.fn()} /></QueryClientProvider>);
}
const rowOf = async (name: string) => (await screen.findByText(name)).closest("tr")!;
const costButton = (row: HTMLElement) => within(row).getByRole("button", { name: /^Precio costo de/ });
/** Los costos llegan después de la lista. */
const costReady = async (name: string) => within(await rowOf(name)).findByRole("button", { name: /^Precio costo de/ });
const savedItems = () => jest.mocked(setVariantCosts).mock.calls.map(([input]) => input.items);

describe("/productos › Precio costo editable (solo Administrador)", () => {
  beforeEach(() => {
    mockRole = "ADMINISTRADOR";
    jest.mocked(fetchBusinessProducts).mockResolvedValue(PRODUCTS);
    jest.mocked(fetchBusinessInventoryItems).mockResolvedValue([]);
    jest.mocked(getChannelSummary).mockResolvedValue({ channels: [], ownPrices: [] });
    jest.mocked(listPromotions).mockResolvedValue([]);
    jest.mocked(getVariantCosts).mockReset().mockImplementation(async (ids) => ids.map((id) => ({ variantId: id, averageCost: COSTS[id] ?? null })));
    jest.mocked(setVariantCosts).mockReset().mockImplementation(async ({ items }) => ({ items: items.map((item) => ({ ...item, previous: null })), duplicate: false }));
  });

  it("muestra la columna con el costo actual: único, rango de las variantes vivas, sin costo y pack calculado", async () => {
    renderCatalog();
    expect(await screen.findByRole("columnheader", { name: "Precio costo" })).toBeInTheDocument();
    expect(await costReady("Polo básico")).toHaveTextContent(/S\/\s*10\.00\s*–\s*S\/\s*12\.00/);
    expect(await rowOf("Polo básico")).not.toHaveTextContent("Sin registrar en Inventario");
    // Sin promedio: el costo escrito al crear, con su nota.
    expect(costButton(await rowOf("Gorra"))).toHaveTextContent(/S\/\s*8\.50/);
    expect(await rowOf("Gorra")).toHaveTextContent("Sin registrar en Inventario");
    expect(await rowOf("Taza sin costo")).not.toHaveTextContent(/S\/\s*0\.00/);
    // Una sola llamada con las variantes de la página; los packs no se piden.
    expect(getVariantCosts).toHaveBeenCalledTimes(1);
    expect(jest.mocked(getVariantCosts).mock.calls[0][0]).toEqual(["v1", "v2", "v4", "v5", "v7"]);
    expect(costButton(await rowOf("Taza sin costo"))).toHaveTextContent("Sin costo");
    expect(costButton(await rowOf("Vaso desactivado"))).toHaveTextContent(/S\/\s*3\.00/);
    // Se ve que es un campo para hacer clic, no texto para seleccionar.
    expect(costButton(await rowOf("Gorra"))).toHaveClass("cursor-pointer");
    expect(costButton(await rowOf("Gorra"))).not.toHaveClass("cursor-text");
    const pack = costButton(await rowOf("Pack verano"));
    expect(pack).toHaveTextContent("Calculado");
    expect(pack).not.toHaveTextContent(/Sin costo|S\//);
  });

  it("un pack no se edita: el clic explica que su costo sale de sus componentes y lleva a Packs", async () => {
    const user = userEvent.setup();
    renderCatalog();
    await user.click(await costReady("Pack verano"));
    expect(await screen.findByText("El costo de un pack se calcula solo")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver packs" })).toHaveAttribute("href", "/packs-promos?tab=packs");
    expect(screen.queryByRole("form", { name: /Editar precio costo/ })).not.toBeInTheDocument();
  });

  it.each(["OPERACIONES", "VENTAS", "CALLER"])("con rol %s no aparece la columna", async (role) => {
    mockRole = role;
    renderCatalog();
    await screen.findByText("Polo básico");
    expect(screen.queryByRole("columnheader", { name: "Precio costo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Precio costo de/ })).not.toBeInTheDocument();
    expect(getVariantCosts).not.toHaveBeenCalled();
    expect(screen.queryByText(/Sin registrar en Inventario/)).not.toBeInTheDocument();
  });

  it("si no se pueden leer los costos, muestra lo escrito en el producto sin dejar editar", async () => {
    jest.mocked(getVariantCosts).mockRejectedValue(new Error("503"));
    renderCatalog();
    const row = await rowOf("Gorra");
    await waitFor(() => expect(row).toHaveTextContent(/S\/\s*8\.50/));
    expect(within(row).queryByRole("button", { name: /^Precio costo de/ })).not.toBeInTheDocument();
    expect(await rowOf("Taza sin costo")).toHaveTextContent("Sin costo");
    expect(costButton(await rowOf("Pack verano"))).toHaveTextContent("Calculado");
  });

  it("mientras llegan los costos no muestra ninguno", async () => {
    jest.mocked(getVariantCosts).mockReturnValue(new Promise(() => {}));
    renderCatalog();
    const row = await rowOf("Gorra");
    expect(within(row).getByRole("img", { name: "Cargando costo" })).toBeInTheDocument();
    expect(row).not.toHaveTextContent(/8\.50/);
  });

  it("un clic abre el editor y guarda tras la doble confirmación", async () => {
    const user = userEvent.setup();
    const invalidate = jest.spyOn(QueryClient.prototype, "invalidateQueries");
    renderCatalog();
    await user.click(await costReady("Gorra"));
    const editor = await screen.findByRole("form", { name: "Editar precio costo de Gorra" });
    const input = within(editor).getByLabelText("Costo sin IGV");
    expect(input).toHaveValue("8.50");
    await user.clear(input);
    await user.type(input, "9,90{Enter}");

    // Paso 1: qué cambia y de cuánto a cuánto.
    const first = await screen.findByRole("alertdialog");
    expect(within(first).getByText("¿Cambiar el precio costo?")).toBeInTheDocument();
    expect(within(first).getByText(/S\/\s*8\.50/)).toBeInTheDocument();
    expect(within(first).getByText(/S\/\s*9\.90/)).toBeInTheDocument();
    await user.click(within(first).getByRole("button", { name: "Sí, cambiar" }));
    expect(setVariantCosts).not.toHaveBeenCalled();

    // Paso 2: la segunda confirmación es la que guarda.
    const second = await screen.findByRole("alertdialog");
    expect(within(second).getByText("¿Seguro que quieres guardar?")).toBeInTheDocument();
    await user.click(within(second).getByRole("button", { name: "Confirmar y guardar" }));

    await waitFor(() => expect(savedItems()).toEqual([[{ variantId: "v4", averageCost: 9.9 }]]));
    // El costo de un pack se calcula con sus componentes: también se vuelve a pedir.
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ["pack-component-costs"] })));
    invalidate.mockRestore();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(costButton(await rowOf("Gorra"))).toHaveTextContent(/S\/\s*9\.90/);
    expect(await rowOf("Gorra")).not.toHaveTextContent("Sin registrar en Inventario");
  });

  it("con variantes edita cada una y manda solo las que cambiaron", async () => {
    const user = userEvent.setup();
    renderCatalog();
    await user.click(await costReady("Polo básico"));
    const editor = await screen.findByRole("form", { name: "Editar precio costo de Polo básico" });
    expect(within(editor).queryByLabelText("Talla: L")).not.toBeInTheDocument();
    expect(within(editor).getByLabelText("Talla: S")).toHaveValue("10.00");
    const medium = within(editor).getByLabelText("Talla: M");
    await user.clear(medium);
    await user.type(medium, "11");
    await user.click(within(editor).getByRole("button", { name: "Guardar" }));

    const first = await screen.findByRole("alertdialog");
    expect(within(first).getByText("Talla: M")).toBeInTheDocument();
    expect(within(first).queryByText("Talla: S")).not.toBeInTheDocument();
    await user.click(within(first).getByRole("button", { name: "Sí, cambiar" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Confirmar y guardar" }));

    await waitFor(() => expect(savedItems()).toEqual([[{ variantId: "v2", averageCost: 11 }]]));
    await waitFor(() => expect(costButton(screen.getByText("Polo básico").closest("tr")!)).toHaveTextContent(/S\/\s*10\.00\s*–\s*S\/\s*11\.00/));
  });

  it("Guardar queda deshabilitado sin cambios o con un valor inválido; cancelar en el paso 1 no guarda", async () => {
    const user = userEvent.setup();
    renderCatalog();
    await user.click(await costReady("Gorra"));
    const editor = await screen.findByRole("form", { name: "Editar precio costo de Gorra" });
    const save = within(editor).getByRole("button", { name: "Guardar" });
    expect(save).toBeDisabled();
    const input = within(editor).getByLabelText("Costo sin IGV");
    await user.clear(input);
    await user.type(input, "0");
    expect(save).toBeDisabled();
    expect(within(editor).getByText(/mayor a 0, con hasta 4 decimales/)).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, "7");
    await user.click(save);
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(setVariantCosts).not.toHaveBeenCalled();
    expect(costButton(await rowOf("Gorra"))).toHaveTextContent(/S\/\s*8\.50/);
  });

  it("un producto sin costo se edita igual: el campo arranca vacío", async () => {
    const user = userEvent.setup();
    renderCatalog();
    await user.click(await costReady("Taza sin costo"));
    const editor = await screen.findByRole("form", { name: "Editar precio costo de Taza sin costo" });
    const input = within(editor).getByLabelText("Costo sin IGV");
    expect(input).toHaveValue("");
    await user.type(input, "3.5{Enter}");
    const first = await screen.findByRole("alertdialog");
    expect(within(first).getByText(/Sin costo/)).toBeInTheDocument();
    await user.click(within(first).getByRole("button", { name: "Sí, cambiar" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Confirmar y guardar" }));
    await waitFor(() => expect(savedItems()).toEqual([[{ variantId: "v5", averageCost: 3.5 }]]));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(costButton(await rowOf("Taza sin costo"))).toHaveTextContent(/S\/\s*3\.50/);
  });

  it("con todas las variantes desactivadas también se edita", async () => {
    const user = userEvent.setup();
    renderCatalog();
    await user.click(await costReady("Vaso desactivado"));
    const editor = await screen.findByRole("form", { name: "Editar precio costo de Vaso desactivado" });
    expect(within(editor).getByLabelText("Costo sin IGV")).toHaveValue("3.00");
  });

  it("si el servidor rechaza, muestra el motivo en el diálogo y deja reintentar", async () => {
    jest.mocked(setVariantCosts).mockRejectedValueOnce({ response: { data: { message: "Variante no encontrada" } } });
    const user = userEvent.setup();
    renderCatalog();
    await user.click(await costReady("Taza sin costo"));
    const editor = await screen.findByRole("form", { name: "Editar precio costo de Taza sin costo" });
    await user.type(within(editor).getByLabelText("Costo sin IGV"), "4.20{Enter}");
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Sí, cambiar" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Confirmar y guardar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Variante no encontrada");
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(setVariantCosts).toHaveBeenCalledTimes(2));
    // El reintento usa la misma operación: no se registra dos veces.
    const [first, second] = jest.mocked(setVariantCosts).mock.calls;
    expect(second[0]).toEqual(first[0]);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(costButton(await rowOf("Taza sin costo"))).toHaveTextContent(/S\/\s*4\.20/);
  });

  it("Enter sobre la celda también abre el editor (teclado)", async () => {
    const user = userEvent.setup();
    renderCatalog();
    (await costReady("Gorra")).focus();
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("form", { name: "Editar precio costo de Gorra" })).toBeInTheDocument();
  });
});

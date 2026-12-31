/**
 * C1 · el costo lo ven y lo escriben solo Administrador y Operaciones. Quien no lo ve
 * crea el producto con el precio de venta y las variantes quedan con costo 0 (el servidor lo acepta).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import ProductCreateForm from "../create-product";
import axiosAuth from "@/lib/axiosAuth";

let mockRole = "ADMINISTRADOR";
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: { company: { id: "company-a" }, user: { id: "user-a", role: mockRole, permissions: [] }, accessToken: "token" },
  }),
}));
// FEAT-24 H4: la categoría propia sale de react-query; acá no hace falta.
jest.mock("@/hooks/useCatalogCategories", () => ({ useCatalogCategories: () => ({ tree: [], isLoading: false, error: null }) }));
jest.mock("@/hooks/useBusinessInventories", () => {
  const inventories = [{ id: "warehouse", name: "Central", storeId: "store" }];
  return { useBusinessInventories: () => ({ inventories }) };
});
jest.mock("@/components/header/HeaderConfig", () => ({ HeaderConfig: () => null }));
jest.mock("@/components/products/BrandSelect", () => ({ __esModule: true, default: () => null }));
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), put: jest.fn() } }));
jest.mock("@/services/uploadService", () => ({ uploadImage: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/components/ui/select", () => ({
  Select: ({ children, value, onValueChange, disabled }: { children: React.ReactNode; value: string; onValueChange: (v: string) => void; disabled?: boolean }) => (
    <select value={value ?? ""} onChange={(e) => onValueChange(e.target.value)} disabled={disabled}>
      <option value="" />
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ children, value }: { children: React.ReactNode; value: string }) => <option value={value}>{children}</option>,
}));

beforeAll(() => {
  // Los botones «Con IGV / Sin IGV» (Radix) dentro de un formulario lo necesitan y jsdom no lo trae.
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(axiosAuth.get).mockImplementation(async (url) => ({
    data: String(url).endsWith("/categories")
      ? [{ id: "category", name: "Categoría A" }]
      : String(url).includes("/subcategories/category/")
        ? [{ id: "subcategory", name: "Subcategoría A" }]
        : String(url).endsWith("/subcategories/subcategory")
          ? { defaultAttributes: [] }
          : [],
  }));
  jest.mocked(axiosAuth.post).mockResolvedValue({ data: { productId: "product" } });
});

function renderForm(editVariantId?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ProductCreateForm editVariantId={editVariantId} />
    </QueryClientProvider>,
  );
}

const stockRow = (inventoryId: string, minStock: number | undefined) => ({
  inventory_id: inventoryId, inventory_name: inventoryId, store_id: null, quantity: 3, reserved_quantity: 0,
  ...(minStock === undefined ? {} : { min_stock: minStock }),
});

/** Edición de un producto con una variante guardada (v1, Color: Rojo). */
function mockEdit({ saved = {}, costs = {}, stock = [stockRow("warehouse", 0)], productType = "variantes" }: {
  saved?: Record<string, unknown>;
  costs?: Record<string, number>;
  stock?: ReturnType<typeof stockRow>[] | "error";
  productType?: string;
} = {}) {
  const variant = { id: "v1", attributeValues: { Color: "Rojo" }, priceBase: 10, priceVta: 15, ...saved };
  const product = { id: "p1", companyId: "company-a", name: "Celular", inventory_id: "warehouse", type: productType };
  jest.mocked(axiosAuth.post).mockImplementation(async (url, body) => {
    const path = String(url);
    if (path.endsWith("/multiple/by-ids")) return { data: [{ ...variant, product }] };
    if (path.endsWith("/products/details")) return { data: [{ ...product, subcategory: { id: "subcategory", category: { id: "category" } } }] };
    if (path.endsWith("/variant-costs")) {
      return { data: (body as { variantIds: string[] }).variantIds.map((id) => ({ variantId: id, averageCost: costs[id] ?? null })) };
    }
    if (path.endsWith("/stock-by-variants")) {
      if (stock === "error") throw new Error("503");
      return { data: [{ variant_id: "v1", quantity: 3, reserved_quantity: 0, available: 3, inventories: stock }] };
    }
    return { data: {} };
  });
  jest.mocked(axiosAuth.patch).mockResolvedValue({ data: {} });
  const catalog = jest.mocked(axiosAuth.get).getMockImplementation()!;
  jest.mocked(axiosAuth.get).mockImplementation(async (url, config) => (String(url).includes("/by-product/") ? { data: [variant] } : catalog(url, config)));
}

const minField = (index = 0) => screen.getAllByLabelText("Stock mínimo (Alerta por stock mínimo)")[index];
const save = () => fireEvent.click(screen.getByRole("button", { name: /Actualizar/ }));
const createdVariant = () => jest.mocked(axiosAuth.post).mock.calls.find(([url]) => String(url).endsWith("/product-variant"))?.[1];
async function patchedVariant() {
  const find = () => jest.mocked(axiosAuth.patch).mock.calls.find(([url]) => String(url).endsWith("/product-variant/v1"));
  await waitFor(() => expect(find()).toBeDefined());
  return find()![1];
}
/** Suma la variante nueva Color: Azul. */
function addBlue() {
  fireEvent.change(screen.getByPlaceholderText("Ej: S, M, L, XL"), { target: { value: "Rojo, Azul" } });
  fireEvent.click(screen.getByRole("button", { name: "Generar variantes" }));
}

async function fillBase() {
  renderForm();
  const category = await screen.findByRole("option", { name: "Categoría A" });
  fireEvent.change(category.closest("select")!, { target: { value: "category" } });
  const subcategory = await screen.findByRole("option", { name: "Subcategoría A" });
  fireEvent.change(subcategory.closest("select")!, { target: { value: "subcategory" } });
  fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Celular" } });
}

async function buildVariant() {
  await fillBase();
  fireEvent.click(screen.getByRole("button", { name: "Agregar atributo" }));
  fireEvent.change(screen.getByText("Nombre del atributo").parentElement!.querySelector("input")!, { target: { value: "Color" } });
  fireEvent.change(screen.getByPlaceholderText("Ej: S, M, L, XL"), { target: { value: "Negro" } });
  fireEvent.click(screen.getByRole("button", { name: "Generar variantes" }));
}

describe.each([["ADMINISTRADOR"], ["OPERACIONES"]])("%s ve y escribe el costo", (role) => {
  beforeEach(() => {
    mockRole = role;
  });

  it("muestra Costo y lo exige", async () => {
    await buildVariant();
    expect(screen.getByLabelText("Costo")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Precio venta"), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear Producto" }));
    expect(toast.error).toHaveBeenCalledWith("Todas las variantes deben tener costo y precio de venta mayor a 0.");
    expect(axiosAuth.post).not.toHaveBeenCalled();
  });

  it("envía el costo escrito", async () => {
    await buildVariant();
    fireEvent.change(screen.getByLabelText("Costo"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Precio venta"), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear Producto" }));
    await waitFor(() => expect(axiosAuth.post).toHaveBeenCalledTimes(1));
    expect(jest.mocked(axiosAuth.post).mock.calls[0][1]).toHaveProperty("variants.0.priceBase", 10);
  });

  it("pregunta por el IGV (con IGV de entrada), muestra el costo sin IGV y manda el costo tal como se escribió", async () => {
    await buildVariant();
    fireEvent.change(screen.getByLabelText("Costo"), { target: { value: "36.1" } });
    fireEvent.change(screen.getByLabelText("Precio venta"), { target: { value: "50" } });
    expect(screen.getByRole("radio", { name: "Con IGV" })).toBeChecked();
    expect(screen.getByText(/En Inventario se verá S\/\s30\.59 \(sin IGV\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Crear Producto" }));
    await waitFor(() => expect(axiosAuth.post).toHaveBeenCalledTimes(1));
    const payload = jest.mocked(axiosAuth.post).mock.calls[0][1];
    expect(payload).toHaveProperty("costsIncludeIgv", true);
    expect(payload).toHaveProperty("variants.0.priceBase", 36.1);
    expect(payload).not.toHaveProperty("variants.0.costsIncludeIgv");
  });

  it("con «Sin IGV» manda costsIncludeIgv: false", async () => {
    await buildVariant();
    fireEvent.change(screen.getByLabelText("Costo"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Precio venta"), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("radio", { name: "Sin IGV" }));
    fireEvent.click(screen.getByRole("button", { name: "Crear Producto" }));
    await waitFor(() => expect(axiosAuth.post).toHaveBeenCalledTimes(1));
    expect(jest.mocked(axiosAuth.post).mock.calls[0][1]).toHaveProperty("costsIncludeIgv", false);
  });

  it("producto simple: la opción del IGV va una sola vez, al lado de las variantes", async () => {
    await fillBase();
    fireEvent.click(screen.getByRole("radio", { name: "Simple" }));
    fireEvent.change(screen.getByLabelText("Costo"), { target: { value: "36.1" } });
    fireEvent.change(screen.getByLabelText("Precio venta"), { target: { value: "50" } });
    expect(screen.getByRole("radio", { name: "Con IGV" })).toBeChecked();
    expect(screen.getByText(/En Inventario se verá S\/\s30\.59 \(sin IGV\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Crear Producto" }));
    await waitFor(() => expect(axiosAuth.post).toHaveBeenCalledTimes(1));
    const payload = jest.mocked(axiosAuth.post).mock.calls[0][1];
    expect(payload).toHaveProperty("costsIncludeIgv", true);
    expect(payload).toHaveProperty("variants.0.priceBase", 36.1);
    expect(payload).not.toHaveProperty("variants.0.costsIncludeIgv");
  });

  it("en edición solo pregunta por las variantes nuevas y manda la opción dentro de cada una", async () => {
    mockEdit({ costs: { v1: 10 } });
    renderForm("v1");
    await screen.findByText("Variantes generadas");
    expect(screen.queryByRole("radio", { name: "Con IGV" })).not.toBeInTheDocument();

    addBlue();
    // La guardada muestra su costo promedio; el campo «Costo» es solo de la nueva.
    expect(screen.getByTestId("variant-cost-v1")).toHaveTextContent("Costo promedio sin IGV:");
    expect(screen.getAllByLabelText("Costo")).toHaveLength(1);
    fireEvent.change(screen.getByLabelText("Costo"), { target: { value: "20" } });
    fireEvent.change(screen.getAllByLabelText("Precio venta")[1], { target: { value: "30" } });
    fireEvent.change(minField(1), { target: { value: "4" } });
    expect(screen.getByRole("radio", { name: "Con IGV" })).toBeChecked();
    expect(screen.getAllByText(/En Inventario se verá/)).toHaveLength(1);
    save();

    await waitFor(() => expect(createdVariant()).toBeDefined());
    expect(createdVariant()).toMatchObject({ priceBase: 20, minStock: 4, costsIncludeIgv: true, productId: "p1" });
    const patched = await patchedVariant();
    expect(patched).not.toHaveProperty("costsIncludeIgv");
    expect(patched).not.toHaveProperty("priceBase");
  });

  it("en edición, una variante nueva con «Sin IGV» manda costsIncludeIgv: false", async () => {
    mockEdit();
    renderForm("v1");
    await screen.findByText("Variantes generadas");
    addBlue();
    fireEvent.change(screen.getByLabelText("Costo"), { target: { value: "20" } });
    fireEvent.change(screen.getAllByLabelText("Precio venta")[1], { target: { value: "30" } });
    fireEvent.click(screen.getByRole("radio", { name: "Sin IGV" }));
    save();
    await waitFor(() => expect(createdVariant()).toHaveProperty("costsIncludeIgv", false));
  });

  it("un producto de Shopify sin costo (priceBase 0) se edita y se guarda: «Sin costo», nunca S/ 0.00", async () => {
    mockEdit({ saved: { priceBase: "0.00", priceVta: "79.00", linkedSources: ["shopify"] } });
    renderForm("v1");
    const cost = await screen.findByTestId("variant-cost-v1");
    await waitFor(() => expect(cost).toHaveTextContent("Sin costo"));
    expect(cost).not.toHaveTextContent("0.00");
    fireEvent.change(screen.getByLabelText("Precio venta"), { target: { value: "85" } });
    save();
    const patched = await patchedVariant();
    expect(patched).toHaveProperty("priceVta", 85);
    expect(patched).not.toHaveProperty("priceBase");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("una variante nueva exige el costo; una guardada sin costo no bloquea", async () => {
    mockEdit({ saved: { priceBase: 0 } });
    renderForm("v1");
    await screen.findByText("Variantes generadas");
    await waitFor(() => expect(screen.getByTestId("variant-cost-v1")).toHaveTextContent("Sin costo"));
    addBlue();
    fireEvent.change(screen.getAllByLabelText("Precio venta")[1], { target: { value: "30" } });
    save();
    expect(toast.error).toHaveBeenCalledWith("Las variantes nuevas deben tener costo mayor a 0.");
    expect(axiosAuth.patch).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Costo"), { target: { value: "20" } });
    save();
    expect(await patchedVariant()).not.toHaveProperty("priceBase");
  });

  it("muestra el costo escrito al crear si falta registrarlo en Inventario", async () => {
    mockEdit({ saved: { priceBase: "36.10", priceVta: "79.00" } });
    renderForm("v1");
    const cost = await screen.findByTestId("variant-cost-v1");
    await waitFor(() => expect(cost).toHaveTextContent(/S\/\s36\.10/));
    expect(cost).toHaveTextContent("Costo escrito al crear. Falta registrarlo en Inventario.");
    expect(screen.queryByRole("button", { name: "Registrar" }) !== null).toBe(mockRole === "ADMINISTRADOR");
  });
});

describe("Stock mínimo de una variante guardada", () => {
  beforeEach(() => {
    mockRole = "OPERACIONES";
  });

  it("muestra el del almacén del producto, no la suma ni el de otro", async () => {
    mockEdit({ stock: [stockRow("other", 9), stockRow("warehouse", 2)] });
    renderForm("v1");
    await waitFor(() => expect(minField()).toHaveValue(2));
    expect(minField()).toBeEnabled();
    expect(screen.getByText("Del almacén Central.")).toBeInTheDocument();
  });

  it("sin cambios no viaja; cambiarlo a 5 manda minStock: 5", async () => {
    mockEdit({ stock: [stockRow("warehouse", 2)] });
    renderForm("v1");
    await waitFor(() => expect(minField()).toHaveValue(2));
    save();
    expect(await patchedVariant()).not.toHaveProperty("minStock");

    jest.mocked(axiosAuth.patch).mockClear();
    await waitFor(() => expect(screen.getByRole("button", { name: /Actualizar/ })).toBeEnabled());
    fireEvent.change(minField(), { target: { value: "5" } });
    save();
    expect(await patchedVariant()).toHaveProperty("minStock", 5);
  });

  it("un mínimo de 0 se ve como 0 y borrar el campo lo deja en 0", async () => {
    mockEdit({ stock: [stockRow("warehouse", 0)] });
    renderForm("v1");
    await waitFor(() => expect(minField()).toHaveValue(0));
    fireEvent.change(minField(), { target: { value: "" } });
    expect(minField()).toHaveValue(null);
    save();
    expect(await patchedVariant()).not.toHaveProperty("minStock");
  });

  it.each([["10001"], ["2.5"], ["-1"]])("rechaza %s y no guarda", async (value) => {
    mockEdit({ stock: [stockRow("warehouse", 2)] });
    renderForm("v1");
    await waitFor(() => expect(minField()).toHaveValue(2));
    fireEvent.change(minField(), { target: { value } });
    save();
    expect(toast.error).toHaveBeenCalledWith("El stock mínimo va de 0 a 10,000, sin decimales.");
    expect(axiosAuth.patch).not.toHaveBeenCalled();
  });

  it.each([
    ["la respuesta no trae min_stock", [stockRow("warehouse", undefined)]],
    ["la variante no está en el almacén del producto", [stockRow("other", 9)]],
    ["falla la lectura", "error" as const],
  ])("si %s, no muestra 0, no deja editar ni lo manda", async (_caso, stock) => {
    mockEdit({ stock });
    renderForm("v1");
    expect(await screen.findByText("No se pudo leer el stock mínimo de este almacén.")).toBeInTheDocument();
    expect(minField()).toHaveValue(null);
    expect(minField()).toBeDisabled();
    save();
    expect(await patchedVariant()).not.toHaveProperty("minStock");
  });

  it("un pack no pide costo ni mínimo", async () => {
    mockEdit({ productType: "pack", stock: [stockRow("warehouse", 2)] });
    renderForm("v1");
    await screen.findByText("Un pack no tiene stock mínimo propio.");
    expect(minField()).toBeDisabled();
    expect(screen.queryByTestId("variant-cost-v1")).not.toBeInTheDocument();
    save();
    const patched = await patchedVariant();
    expect(patched).not.toHaveProperty("minStock");
    expect(patched).not.toHaveProperty("priceBase");
  });

  it("quien no ve costos edita el mínimo sin ver ni pedir el costo", async () => {
    mockRole = "VENTAS";
    mockEdit({ saved: { priceBase: "8.00" }, stock: [stockRow("warehouse", 2)] });
    renderForm("v1");
    await waitFor(() => expect(minField()).toHaveValue(2));
    expect(screen.queryByText(/Costo/)).not.toBeInTheDocument();
    expect(jest.mocked(axiosAuth.post).mock.calls.some(([url]) => String(url).endsWith("/variant-costs"))).toBe(false);
    fireEvent.change(minField(), { target: { value: "5" } });
    save();
    const patched = await patchedVariant();
    expect(patched).toHaveProperty("minStock", 5);
    expect(patched).not.toHaveProperty("priceBase");
  });
});

it("en el alta, un mínimo con decimales no se envía", async () => {
  mockRole = "ADMINISTRADOR";
  await buildVariant();
  fireEvent.change(screen.getByLabelText("Costo"), { target: { value: "10" } });
  fireEvent.change(screen.getByLabelText("Precio venta"), { target: { value: "15" } });
  fireEvent.change(minField(), { target: { value: "2.5" } });
  fireEvent.click(screen.getByRole("button", { name: "Crear Producto" }));
  expect(toast.error).toHaveBeenCalledWith("El stock mínimo va de 0 a 10,000, sin decimales.");
  expect(axiosAuth.post).not.toHaveBeenCalled();
});

describe.each([
  ["Ventas", "VENTAS"],
  ["CALLER", "CALLER"],
  ["rol personalizado", "CUSTOM_ventas-operaciones"],
])("%s no ve el costo", (_nombre, role) => {
  beforeEach(() => {
    mockRole = role;
  });

  it("no muestra Costo ni lo pide", async () => {
    await buildVariant();
    expect(screen.queryByLabelText("Costo")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Precio venta")).toBeInTheDocument();
  });

  it("crea el producto solo con el precio de venta y costo 0", async () => {
    await buildVariant();
    fireEvent.change(screen.getByLabelText("Precio venta"), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear Producto" }));
    await waitFor(() => expect(axiosAuth.post).toHaveBeenCalledTimes(1));
    const payload = jest.mocked(axiosAuth.post).mock.calls[0][1];
    expect(payload).toHaveProperty("variants.0.priceBase", 0);
    expect(payload).toHaveProperty("variants.0.priceVta", 15);
    expect(payload).not.toHaveProperty("costsIncludeIgv");
    expect(screen.queryByRole("radio", { name: "Con IGV" })).not.toBeInTheDocument();
  });

  it("sigue exigiendo el precio de venta", async () => {
    await buildVariant();
    fireEvent.click(screen.getByRole("button", { name: "Crear Producto" }));
    expect(toast.error).toHaveBeenCalledWith("Todas las variantes deben tener precio de venta mayor a 0.");
    expect(axiosAuth.post).not.toHaveBeenCalled();
  });
});

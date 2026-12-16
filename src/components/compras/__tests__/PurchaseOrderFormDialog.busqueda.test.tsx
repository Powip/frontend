/**
 * Tests: «Nueva compra» (caso TechMood).
 *
 * 1. Buscar «ipad air 11 128» encuentra el producto aunque «128» solo esté en una variante (palabras sueltas).
 * 2. Un producto con muchas variantes pregunta cuáles agregar: no entran todas de golpe.
 * 3. Filtro de las líneas + selección múltiple + «Quitar elegidas».
 * 4. Precio 2000 × 4 unidades, sin IGV: subtotal 8000.00, IGV 1440.00, total 9440.00; nada con 4 decimales.
 */

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  getVariantCosts,
  listProductVariants,
  listPurchasableProducts,
  listPurchaseSuppliers,
  searchProductIdsByVariant,
} from "@/services/purchasesService";
import { getInventoryRules, listWarehouses } from "@/services/warehousesService";
import { getSupplierPrices } from "@/services/suggestedPurchaseService";
import PurchaseOrderFormDialog from "../PurchaseOrderFormDialog";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));
jest.mock("@/services/purchasesService", () => ({
  createPurchaseOrder: jest.fn(),
  updatePurchaseOrder: jest.fn(),
  placePurchaseOrder: jest.fn(),
  getVariantCosts: jest.fn(),
  listProductVariants: jest.fn(),
  listPurchasableProducts: jest.fn(),
  listPurchaseSuppliers: jest.fn(),
  searchProductIdsByVariant: jest.fn(),
}));
jest.mock("@/services/warehousesService", () => ({ listWarehouses: jest.fn(), getInventoryRules: jest.fn() }));
jest.mock("@/services/suggestedPurchaseService", () => ({ getSupplierPrices: jest.fn() }));
jest.mock("@/hooks/useMyWarehouses");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { __setMyWarehouses } = require("@/hooks/useMyWarehouses") as typeof import("@/hooks/__mocks__/useMyWarehouses");

const COLORS = ["Purple", "Blue", "Starlight", "Space Gray"];
const SIZES = ["128 GB", "256 GB", "512 GB", "1 TB"];

function ipadVariants() {
  const variants = [];
  let n = 0;
  for (const color of COLORS)
    for (const size of SIZES) {
      n += 1;
      variants.push({
        id: `v-${n}`,
        sku: `IPAD-${n}`,
        companySku: null,
        attributeValues: { Color: color, Capacidad: size },
        isActive: true,
        mergedInto: null,
      });
    }
  return variants;
}

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PurchaseOrderFormDialog companyId="c-1" canSeeCosts onClose={jest.fn()} onSaved={jest.fn()} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  __setMyWarehouses(null);
  jest.mocked(getInventoryRules).mockResolvedValue({ releaseAfterDays: null, pickingRequired: false, igvAffected: true, allowPurchaseToCourier: false });
  jest.mocked(listPurchaseSuppliers).mockResolvedValue([]);
  jest.mocked(listWarehouses).mockResolvedValue({ warehouses: [], links: [] });
  jest.mocked(listPurchasableProducts).mockResolvedValue([
    { id: "p-ipad", name: 'iPad Air 11"', sku: "IPAD-AIR", companySku: null, status: true, purchaseUnit: null, purchaseFactor: 1 },
    { id: "p-case", name: "Funda iPad", sku: "FUNDA", companySku: null, status: true, purchaseUnit: null, purchaseFactor: 1 },
  ]);
  jest.mocked(listProductVariants).mockResolvedValue(ipadVariants());
  jest.mocked(getVariantCosts).mockResolvedValue([]);
  jest.mocked(getSupplierPrices).mockResolvedValue({ items: [], total: 0, truncated: false });
  // El servidor encuentra «128» porque está en las variantes del iPad.
  jest.mocked(searchProductIdsByVariant).mockResolvedValue(["p-ipad"]);
});

describe("buscador de producto de «Nueva compra»", () => {
  it("«ipad air 11 128» encuentra el iPad por una palabra que solo está en sus variantes", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByRole("option", { name: /iPad Air 11"/ });
    await user.type(screen.getByLabelText("Agregar producto"), "ipad air 11 128");
    await waitFor(() => expect(searchProductIdsByVariant).toHaveBeenCalledWith("ipad air 11 128", expect.anything()));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Producto" })).toHaveTextContent('iPad Air 11"'));
    expect(screen.getByRole("option", { name: "Elige un producto (1)" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Funda/ })).not.toBeInTheDocument();
  });

  it("sin coincidencia en variantes, «ipad air 11» sigue encontrando por nombre, sin tildes ni mayúsculas", async () => {
    jest.mocked(searchProductIdsByVariant).mockResolvedValue([]);
    const user = userEvent.setup();
    setup();
    await screen.findByRole("option", { name: /iPad Air 11"/ });
    await user.type(screen.getByLabelText("Agregar producto"), "IPAD 11 air");
    await waitFor(() => expect(screen.getByRole("option", { name: "Elige un producto (1)" })).toBeInTheDocument());
  });
});

describe("producto con muchas variantes", () => {
  async function openChooser(user: ReturnType<typeof userEvent.setup>) {
    setup();
    await screen.findByRole("option", { name: /iPad Air 11"/ });
    await user.selectOptions(screen.getByRole("combobox", { name: "Producto" }), "p-ipad");
    await user.click(screen.getByRole("button", { name: /Agregar producto con sus variantes/ }));
    return screen.findByRole("group", { name: /Variantes de iPad Air 11"/ });
  }

  it("pregunta cuáles agregar y no mete las 16 de golpe", async () => {
    const user = userEvent.setup();
    const chooser = await openChooser(user);
    expect(within(chooser).getByText(/tiene 16 variantes/)).toBeInTheDocument();
    expect(screen.queryByTestId("oc-lines-count")).not.toBeInTheDocument();
    await user.click(within(chooser).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("group", { name: /Variantes de/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Cantidad:/)).not.toBeInTheDocument();
  });

  it("filtra por palabras sueltas («128 purple») y agrega solo las elegidas", async () => {
    const user = userEvent.setup();
    const chooser = await openChooser(user);
    expect(within(chooser).getByText("0 de 16 elegidas")).toBeInTheDocument();
    await user.type(within(chooser).getByLabelText("Filtrar variantes del producto"), "128 purple");
    expect(within(chooser).getAllByRole("checkbox")).toHaveLength(2); // «seleccionar todas» + 1 variante
    await user.click(within(chooser).getByLabelText("Seleccionar todas las que se ven"));
    await user.click(within(chooser).getByRole("button", { name: /Agregar 1 elegida/ }));
    expect(await screen.findAllByLabelText(/^Cantidad:/)).toHaveLength(1);
    expect(screen.getByLabelText(/^Cantidad: .*Purple.*128 GB/)).toBeInTheDocument();
  });

  it("filtra las líneas de la compra y «Quitar elegidas» quita solo las marcadas", async () => {
    const user = userEvent.setup();
    const chooser = await openChooser(user);
    await user.click(within(chooser).getByLabelText("Seleccionar todas"));
    await user.click(within(chooser).getByRole("button", { name: /Agregar 16 elegidas/ }));
    await waitFor(() => expect(screen.getAllByLabelText(/^Cantidad:/)).toHaveLength(16));

    await user.type(screen.getByLabelText("Filtrar las variantes de la compra"), "128");
    expect(screen.getAllByLabelText(/^Cantidad:/)).toHaveLength(4);
    expect(screen.getByTestId("oc-lines-count")).toHaveTextContent("0 de 16 elegidas · se ven 4");

    await user.click(screen.getByLabelText("Seleccionar todas las que se ven"));
    expect(screen.getByTestId("oc-lines-count")).toHaveTextContent("4 de 16 elegidas");
    await user.click(screen.getByRole("button", { name: /Quitar elegidas \(4\)/ }));

    await user.clear(screen.getByLabelText("Filtrar las variantes de la compra"));
    expect(screen.getAllByLabelText(/^Cantidad:/)).toHaveLength(12);
    expect(screen.queryByLabelText(/^Cantidad: .*128 GB/)).not.toBeInTheDocument();
  });
});

describe("IGV y decimales (caso del cliente: 2000 × 4)", () => {
  it("precio 2000 sin IGV × 4 = 8000.00 + IGV 1440.00 = 9440.00, y el costo final con 2 decimales", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByRole("option", { name: /iPad Air 11"/ });
    await user.selectOptions(screen.getByRole("combobox", { name: "Producto" }), "p-ipad");
    await user.click(screen.getByRole("button", { name: /Agregar producto con sus variantes/ }));
    const chooser = await screen.findByRole("group", { name: /Variantes de/ });
    await user.type(within(chooser).getByLabelText("Filtrar variantes del producto"), "128 purple");
    await user.click(within(chooser).getByLabelText("Seleccionar todas las que se ven"));
    await user.click(within(chooser).getByRole("button", { name: /Agregar 1 elegida/ }));
    const quantity = await screen.findByLabelText(/^Cantidad:/);
    const price = screen.getByLabelText(/^Precio:/);
    await user.clear(price);
    await user.type(price, "2000");
    await user.clear(quantity);
    await user.type(quantity, "4");

    expect(screen.getByRole("switch", { name: "Incluyen IGV" })).not.toBeChecked();
    expect(screen.getByTestId("oc-subtotal")).toHaveTextContent("8,000.00");
    expect(screen.getByTestId("oc-igv")).toHaveTextContent("1,440.00");
    expect(screen.getByTestId("oc-total")).toHaveTextContent("9,440.00");
    expect(screen.getByTestId("entry-cost-v-1")).toHaveTextContent(/2,000\.00$/);
    expect(screen.getByText("sin IGV", { selector: "span" })).toBeInTheDocument();
  });

  it("precio 2000 CON IGV × 4: el total es 8000.00 y el costo final sin IGV se ve con 2 decimales (1,694.92)", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByRole("option", { name: /iPad Air 11"/ });
    await user.selectOptions(screen.getByRole("combobox", { name: "Producto" }), "p-ipad");
    await user.click(screen.getByRole("button", { name: /Agregar producto con sus variantes/ }));
    const chooser = await screen.findByRole("group", { name: /Variantes de/ });
    await user.type(within(chooser).getByLabelText("Filtrar variantes del producto"), "128 purple");
    await user.click(within(chooser).getByLabelText("Seleccionar todas las que se ven"));
    await user.click(within(chooser).getByRole("button", { name: /Agregar 1 elegida/ }));
    const price = await screen.findByLabelText(/^Precio:/);
    await user.clear(price);
    await user.type(price, "2000");
    await user.clear(screen.getByLabelText(/^Cantidad:/));
    await user.type(screen.getByLabelText(/^Cantidad:/), "4");
    await user.click(screen.getByRole("switch", { name: "Incluyen IGV" }));

    expect(screen.getByTestId("oc-total")).toHaveTextContent("8,000.00");
    expect(screen.getByTestId("oc-subtotal")).toHaveTextContent("6,779.66");
    expect(screen.getByTestId("entry-cost-v-1")).toHaveTextContent(/1,694\.92$/);
    expect(screen.getByText("con IGV", { selector: "span" })).toBeInTheDocument();
  });
});

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import UpsellBox from "../UpsellBox";
import { notInPauta, upsellOffers } from "../upsellOffers";
import type { CartLine } from "../chatQuote";
import type { StoreProduct } from "@/types/crmStoreProducts";

let products: StoreProduct[] = [];
jest.mock("@/hooks/useCrmStoreProducts", () => ({
  useStoreProducts: () => ({ data: products }),
}));
const catalog = jest.fn();
jest.mock("@/services/crmService", () => ({
  getCrmSalesCatalog: (...args: unknown[]) => catalog(...args),
}));

function sp(over: Partial<StoreProduct> = {}): StoreProduct {
  return {
    id: "r1",
    storeId: "s1",
    productId: "p1",
    inCatalog: true,
    name: "Chompa",
    imageUrl: null,
    storePrice: 99,
    stock: 5,
    variants: 1,
    lastUnits: false,
    active: true,
    pautaPrice: null,
    salePrice: 99,
    upsell: null,
    upsells: [],
    fallback: null,
    updatedByName: null,
    updatedAt: "2026-12-16T10:00:00.000Z",
    ...over,
  };
}
const line = (over: Partial<CartLine> = {}): CartLine => ({
  productVariantId: "v1",
  productId: "p1",
  name: "Chompa",
  variant: "M",
  sku: "CHO-M",
  unitPrice: 99,
  quantity: 1,
  stock: 5,
  ...over,
});
const gorro = { productId: "p2", name: "Gorro", price: 35 };
const medias = { productId: "p3", name: "Medias", price: 12 };

describe("upsellOffers", () => {
  it("ofrece los upsells de los productos del carrito, sin repetir ni los que ya están", () => {
    const list = [
      sp({ upsells: [gorro, medias] }),
      sp({ id: "r2", productId: "p2", name: "Gorro", storePrice: 45, upsells: [medias] }),
    ];
    expect(upsellOffers(list, [line()]).map((o) => [o.name, o.price, o.storePrice, o.withName])).toEqual([
      ["Gorro", 35, 45, "Chompa"],
      ["Medias", 12, null, "Chompa"],
    ]);
    const both = upsellOffers(list, [line(), line({ productVariantId: "v2", productId: "P2", name: "Gorro" })]);
    expect(both.map((o) => o.name)).toEqual(["Medias"]);
  });
  it("nada si el producto está apagado, sin productId en el carrito o sin upsells", () => {
    expect(upsellOffers([sp({ active: false, upsells: [gorro] })], [line()])).toEqual([]);
    expect(upsellOffers([sp({ upsells: [gorro] })], [line({ productId: undefined })])).toEqual([]);
    expect(upsellOffers([sp()], [line()])).toEqual([]);
  });
});

describe("UpsellBox", () => {
  beforeEach(() => {
    catalog.mockReset();
    products = [sp({ upsells: [gorro] }), sp({ id: "r2", productId: "p2", name: "Gorro", storePrice: 45 })];
  });

  const renderBox = (cart: CartLine[]) => {
    let state = cart;
    const setCart = jest.fn((fn: (prev: CartLine[]) => CartLine[]) => {
      state = fn(state);
    });
    render(<UpsellBox storeId="s1" inventoryId="i1" cart={cart} setCart={setCart} />);
    return { setCart, get: () => state };
  };

  it("no se muestra sin upsells que ofrecer", () => {
    renderBox([]);
    expect(screen.queryByTestId("upsell-box")).toBeNull();
  });

  it("muestra el precio tachado y agrega la única variante con stock al precio del upsell", async () => {
    catalog.mockResolvedValue([
      { productVariantId: "g1", productId: "p2", name: "Gorro", variant: "Rojo", unitPrice: 45, stockAvailable: 3 },
      { productVariantId: "g2", productId: "p2", name: "Gorro", variant: "Azul", unitPrice: 45, stockAvailable: 0 },
      { productVariantId: "x1", productId: "p9", name: "Gorro de otro", unitPrice: 20, stockAvailable: 9 },
    ]);
    const box = renderBox([line()]);
    expect(screen.getByText(/S\/\s?45\.00/)).toHaveClass("line-through");
    expect(screen.getByText(/llevándolo con Chompa/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Agregar Gorro" }));
    await waitFor(() => expect(box.setCart).toHaveBeenCalled());
    expect(catalog).toHaveBeenCalledWith({ storeId: "s1", inventoryId: "i1", search: "Gorro", page: 1, limit: 30 });
    expect(box.get()[1]).toMatchObject({ productVariantId: "g1", productId: "p2", unitPrice: 35, quantity: 1, stock: 3 });
  });

  it("con varias variantes pide elegir una", async () => {
    catalog.mockResolvedValue([
      { productVariantId: "g1", productId: "p2", name: "Gorro", variant: "Rojo", unitPrice: 45, stockAvailable: 3 },
      { productVariantId: "g2", productId: "p2", name: "Gorro", variant: "Azul", unitPrice: 45, stockAvailable: 2 },
    ]);
    const box = renderBox([line()]);
    fireEvent.click(screen.getByRole("button", { name: "Agregar Gorro" }));
    fireEvent.click(await screen.findByRole("button", { name: "Azul · 2 disp." }));
    expect(box.get()[1]).toMatchObject({ productVariantId: "g2", unitPrice: 35 });
  });

  it("sin stock en el almacén lo avisa y no agrega", async () => {
    catalog.mockResolvedValue([]);
    const box = renderBox([line()]);
    fireEvent.click(screen.getByRole("button", { name: "Agregar Gorro" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Sin stock en este almacén.");
    expect(box.setCart).not.toHaveBeenCalled();
  });
});

describe("notInPauta (supuesto A9)", () => {
  it("sin «Productos en venta» configurados no marca nada", () => {
    expect(notInPauta([])("p1")).toBe(false);
  });

  it("marca lo apagado, lo que ya no está en el catálogo y lo que no está en la lista", () => {
    const off = notInPauta([
      sp({ productId: "P1" }),
      sp({ productId: "p2", active: false }),
      sp({ productId: "p3", inCatalog: false }),
    ]);
    expect(off("p1")).toBe(false);
    expect(off("p2")).toBe(true);
    expect(off("p3")).toBe(true);
    expect(off("p9")).toBe(true);
    expect(off(undefined)).toBe(false);
  });
});

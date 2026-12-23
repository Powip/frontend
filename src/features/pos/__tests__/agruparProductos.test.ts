import { agruparPorProducto, type ItemCatalogo, nombreVariante } from "../vender/carrito";

const item = (o: Partial<ItemCatalogo>) =>
  ({
    inventoryItemId: "ii",
    variantId: "v",
    productId: "p1",
    productName: "Polo",
    sku: "SKU",
    price: 10,
    availableStock: 1,
    attributes: {},
    ...o,
  }) as unknown as ItemCatalogo;

describe("agruparPorProducto", () => {
  it("junta las variantes por productId y suma precio y stock", () => {
    const g = agruparPorProducto([
      item({ inventoryItemId: "a", attributes: { Color: "Rojo" }, price: 10, availableStock: 3 }),
      item({ inventoryItemId: "b", attributes: { Color: "Azul" }, price: 12, availableStock: 0 }),
      item({ inventoryItemId: "c", productId: "p2", productName: "Gorra" }),
    ]);
    expect(g).toHaveLength(2);
    expect(g[0].variantes).toHaveLength(2);
    expect(g[0].precioMin).toBe(10);
    expect(g[0].precioMax).toBe(12);
    expect(g[0].stockTotal).toBe(3);
  });

  it("sin productId agrupa por nombre sin distinguir mayúsculas", () => {
    const g = agruparPorProducto([
      item({ inventoryItemId: "a", productId: "" }),
      item({ inventoryItemId: "b", productId: "", productName: "polo " }),
    ]);
    expect(g).toHaveLength(1);
  });

  it("nombreVariante usa los atributos o el SKU", () => {
    expect(nombreVariante(item({ attributes: { Color: "Rojo", Talla: "M" } }))).toBe("Rojo · M");
    expect(nombreVariante(item({ attributes: {}, sku: "ABC" }))).toBe("ABC");
  });
});

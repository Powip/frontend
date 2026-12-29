import { gruposAlmacenesPos } from "../almacenesPos";

const ctx = {
  inventories: [
    { id: "otra-tienda", name: "x", storeId: "shop-x" },
    { id: "propio", name: "Almacén propio", storeId: "ba9a" },
    { id: "portugal", name: "Almacen Portugal Breña", storeId: "05e2" },
  ],
  linkedInventories: [
    { id: "portugal", name: "Almacen Portugal Breña", storeId: "ba9a", isDefault: true },
  ],
};

describe("gruposAlmacenesPos", () => {
  it("muestra el vinculado activo de otra tienda para la tienda elegida", () => {
    const g = gruposAlmacenesPos(
      {
        inventories: [{ id: "portugal", name: "Almacen Portugal Breña", storeId: "05e2" }],
        linkedInventories: ctx.linkedInventories,
      },
      "ba9a",
    );
    expect(g.propios).toEqual([]);
    expect(g.vinculados.map((i) => i.id)).toEqual(["portugal"]);
    expect(g.otros).toEqual([]);
  });

  it("no repite un almacén en dos grupos", () => {
    const g = gruposAlmacenesPos(ctx, "ba9a");
    expect(g.propios.map((i) => i.id)).toEqual(["propio"]);
    expect(g.vinculados.map((i) => i.id)).toEqual(["portugal"]);
    expect(g.otros.map((i) => i.id)).toEqual(["otra-tienda"]);
  });

  it("sin tienda elegida pone todos los almacenes en otros", () => {
    const g = gruposAlmacenesPos(ctx, "");
    expect(g.propios).toEqual([]);
    expect(g.vinculados).toEqual([]);
    expect(g.otros.map((i) => i.id)).toEqual(["otra-tienda", "propio", "portugal"]);
  });

  it("sin contexto devuelve grupos vacíos", () => {
    expect(gruposAlmacenesPos(undefined, "ba9a")).toEqual({
      propios: [],
      vinculados: [],
      otros: [],
    });
  });
});

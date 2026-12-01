import { QueryClient } from "@tanstack/react-query";
import { catalogStockKey, inventoryStockKey, reusableStock } from "../stockCache";

const scope = { companyId: "c1", userId: "u1", scope: "business" as const, storeIds: ["s1"], inventories: [{ id: "inv-2" }, { id: "inv-1" }] };

describe("claves de la caché de stock", () => {
  it("la del catálogo y la ficha no depende del orden de los almacenes", () => {
    expect(catalogStockKey(scope)).toEqual(["business-inventory-items", "c1", "u1", "business", ["s1"], ["inv-1", "inv-2"]]);
    expect(scope.inventories.map((inventory) => inventory.id)).toEqual(["inv-2", "inv-1"]);
  });

  it("la de /inventario es otra consulta: no lista lo quitado del almacén y puede traer inactivas", () => {
    expect(inventoryStockKey(scope, false)).toEqual([...catalogStockKey(scope), false]);
    expect(inventoryStockKey(scope, true)).toEqual([...catalogStockKey(scope), true]);
  });
});

describe("stock de otra vista para mostrar mientras llega el propio", () => {
  const key = catalogStockKey(scope);
  const rows = [{ inventoryItemId: "ii-1" }];
  let client: QueryClient;
  beforeEach(() => { client = new QueryClient(); });
  afterEach(() => client.clear());

  it("sirve si se descargó hace menos de 5 minutos", () => {
    client.setQueryData(key, rows, { updatedAt: Date.now() - 4 * 60_000 });
    expect(reusableStock(client, key)).toBe(rows);
  });

  it("no sirve si es más viejo", () => {
    client.setQueryData(key, rows, { updatedAt: Date.now() - 5 * 60_000 - 1 });
    expect(reusableStock(client, key)).toBeUndefined();
  });

  it("no sirve si el stock cambió después (caché invalidada)", async () => {
    client.setQueryData(key, rows);
    await client.invalidateQueries({ queryKey: key });
    expect(reusableStock(client, key)).toBeUndefined();
  });

  it("no hay nada que reutilizar si nadie lo descargó", () => {
    expect(reusableStock(client, key)).toBeUndefined();
  });
});

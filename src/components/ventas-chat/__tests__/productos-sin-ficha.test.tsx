import { productEditHref, withoutSheet } from "../ProductosSinFicha";
import type { Sheet } from "@/types/crmContent";
import type { StoreProduct } from "@/types/crmStoreProducts";

const sp = (productId: string, over: Partial<StoreProduct> = {}) =>
  ({ id: `sp-${productId}`, storeId: "T1", productId, inCatalog: true, active: true, name: `Prod ${productId}`, ...over }) as StoreProduct;

describe("CRM v19 cap. 51 criterio 3: productos en venta sin ficha", () => {
  it("lista solo los activos, en catálogo y sin ficha ligada", () => {
    const sheets = [{ id: "S1", coreProductId: "P1" }] as Sheet[];
    const rows = withoutSheet([sp("P1"), sp("P2"), sp("P3", { active: false }), sp("P4", { inCatalog: false })], sheets);
    expect(rows.map((r) => r.productId)).toEqual(["P2"]);
  });

  it("filtra por búsqueda y arma el enlace a la pestaña Ficha", () => {
    expect(withoutSheet([sp("P2"), sp("P5", { name: "Polo rojo" })], [], "polo").map((r) => r.productId)).toEqual(["P5"]);
    expect(productEditHref("T1", "P2")).toBe("/comercial/ventas-chat/productos?tienda=T1&editar=P2&tab=ficha");
  });
});

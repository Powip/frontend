import { act, renderHook } from "@testing-library/react";
import { faltaSerie, type LineaCarrito, lineaAItem, seriesFaltantes } from "../posCalc";
import { type ItemCatalogo, lineaDeItem, useCarrito } from "../vender/carrito";

jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: null }) }));
jest.mock("@/services/businessInventoryItemsService", () => ({
  fetchBusinessInventoryItems: jest.fn(),
}));
jest.mock("@/services/saleContextService", () => ({ fetchSaleContext: jest.fn() }));
jest.mock("@/services/posService", () => ({ posApi: {} }));
jest.mock("../PosUi", () => ({ POS_KEYS: {} }));

const celular = (extra: Partial<LineaCarrito> = {}): LineaCarrito => ({
  id: "v1",
  variantId: "v1",
  sku: "IPH15",
  nombre: "iPhone 15",
  precio: 3000,
  qty: 1,
  tipo: "NORMAL",
  trackingMode: "IMEI",
  ...extra,
});

describe("Punto de Venta · productos con serie o IMEI", () => {
  it("el producto con IMEI entra al carrito marcado; el común no", () => {
    const base = {
      variantId: "v1",
      inventoryItemId: "i1",
      productId: "p1",
      sku: "IPH15",
      productName: "iPhone 15",
      price: 3000,
      availableStock: 4,
    } as unknown as ItemCatalogo;
    expect(lineaDeItem({ ...base, trackingMode: "IMEI" } as ItemCatalogo).trackingMode).toBe(
      "IMEI",
    );
    expect(
      lineaDeItem({ ...base, trackingMode: "NONE" } as ItemCatalogo).trackingMode,
    ).toBeUndefined();
  });

  it("no deja cobrar hasta elegir una serie por unidad", () => {
    expect(faltaSerie([celular({ qty: 2 })])).toBe("Elige 2 IMEI de iPhone 15: una por unidad.");
    expect(faltaSerie([celular({ qty: 2, unitIds: ["u1"] })])).toBe(
      "Elige el IMEI de iPhone 15: una por unidad.",
    );
    expect(faltaSerie([celular({ trackingMode: "SERIAL" })])).toBe(
      "Elige la serie de iPhone 15: una por unidad.",
    );
    expect(faltaSerie([celular({ qty: 2, unitIds: ["u1", "u2"] })])).toBe("");
    expect(faltaSerie([celular({ trackingMode: undefined, qty: 3 })])).toBe("");
    expect(seriesFaltantes(celular({ qty: 3, unitIds: ["u1"] }))).toBe(2);
  });

  it("las series elegidas viajan en la venta; sin serie no se manda nada", () => {
    expect(lineaAItem(celular({ unitIds: ["u1"], unitCodes: ["356"] }))).toMatchObject({
      variantId: "v1",
      cantidad: 1,
      unitIds: ["u1"],
    });
    expect(lineaAItem(celular())).not.toHaveProperty("unitIds");
  });

  it("bajar la cantidad suelta las series sobrantes y quitar la línea las libera", () => {
    const { result } = renderHook(() => useCarrito());
    act(() => result.current.agregar(celular({ qty: 3 })));
    act(() =>
      result.current.ponerSeries("v1", [
        { id: "u1", code: "A" },
        { id: "u2", code: "B" },
        { id: "u3", code: "C" },
      ]),
    );
    expect(result.current.e.lineas[0]).toMatchObject({ unitIds: ["u1", "u2", "u3"] });
    act(() => result.current.cambiarQty("v1", 1));
    expect(result.current.e.lineas[0]).toMatchObject({ qty: 1, unitIds: ["u1"], unitCodes: ["A"] });
    act(() => result.current.agregar(celular()));
    expect(result.current.e.lineas[0]).toMatchObject({ qty: 2, unitIds: ["u1"] });
    act(() => result.current.cambiarQty("v1", 0));
    expect(result.current.e.lineas).toHaveLength(0);
  });

  it("no guarda más series que unidades", () => {
    const { result } = renderHook(() => useCarrito());
    act(() => result.current.agregar(celular()));
    act(() =>
      result.current.ponerSeries("v1", [
        { id: "u1", code: "A" },
        { id: "u2", code: "B" },
      ]),
    );
    expect(result.current.e.lineas[0].unitIds).toEqual(["u1"]);
  });
});

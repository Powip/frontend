import { addLine, itemsToSeparate, lineMaximum, linesPrice, linesUnits, removeLine, separatedNotice } from "../liveLines";
import type { LiveProduct } from "../types";

const variant = (variantId: string, label: string, over: Partial<LiveProduct> = {}): LiveProduct => ({
  variantId,
  productId: "dress",
  variantLabel: label,
  name: "Vestido",
  sku: variantId,
  livePrice: 50,
  regularPrice: 60,
  availableStock: 5,
  maxPerCustomer: null,
  enabled: true,
  ...over,
});
const S = variant("s", "S");
const M = variant("m", "M");

describe("líneas del catálogo (varias tallas en un Separar)", () => {
  it("juntar la misma variante suma cantidades y distintas quedan en líneas aparte", () => {
    const lines = addLine(addLine(addLine([], S, 2), M, 1), S, 1);
    expect(lines.map((line) => [line.product.variantId, line.quantity])).toEqual([["s", 3], ["m", 1]]);
    expect(linesUnits(lines)).toBe(4);
    expect(linesPrice(lines)).toBe(200);
    expect(addLine(lines, S, 0)).toEqual(lines);
    expect(removeLine(lines, "s").map((line) => line.product.variantId)).toEqual(["m"]);
  });

  it("el stock se descuenta por variante: 2 S ya sumadas dejan 3 de 5, pero M conserva sus 5", () => {
    const lines = addLine([], S, 2);
    expect(lineMaximum(S, lines, 100)).toBe(3);
    expect(lineMaximum(M, lines, 100)).toBe(5);
    expect(lineMaximum(variant("s", "S", { availableStock: 2 }), lines, 100)).toBe(0);
  });

  it("el máximo por cliente se reparte entre todas las tallas del producto", () => {
    const limited = (id: string, label: string) => variant(id, label, { maxPerCustomer: 3, remainingLimit: 3 });
    const lines = addLine([], limited("s", "S"), 2);
    expect(lineMaximum(limited("m", "M"), lines, 100)).toBe(1);
    expect(lineMaximum(limited("s", "S"), lines, 100)).toBe(1);
    const withoutRemaining = variant("m", "M", { maxPerCustomer: 3 });
    expect(lineMaximum(withoutRemaining, lines, 100)).toBe(1);
  });

  it("el tope de prendas por cliente (maxCart) también cuenta lo ya sumado y nunca baja de 0", () => {
    const lines = addLine(addLine([], S, 2), M, 2);
    expect(lineMaximum(variant("l", "L"), lines, 5)).toBe(1);
    expect(lineMaximum(variant("l", "L"), lines, 3)).toBe(0);
  });

  it("lo que se separa es la lista más la elegida ahora, y el aviso las nombra", () => {
    const lines = addLine([], S, 2);
    const items = itemsToSeparate(lines, { product: M, quantity: 1 });
    expect(items.map((line) => line.product.variantId)).toEqual(["s", "m"]);
    expect(itemsToSeparate(lines, null)).toEqual(lines);
    expect(separatedNotice(items)).toBe("✓ Separado: 2 × Vestido (S) · 1 × Vestido (M)");
  });
});

import { applyPriceToVariants, parseBulkPrice } from "../variantBulkPrice";

describe("parseBulkPrice", () => {
  it.each([
    ["89.9", 89.9],
    ["89,90", 89.9],
    [" 120 ", 120],
    ["0.5", 0.5],
    ["99999999.99", 99999999.99],
  ])("acepta %p", (raw, expected) => {
    expect(parseBulkPrice(raw)).toBe(expected);
  });

  it.each([[""], ["0"], ["0.00"], ["-5"], ["abc"], ["12.345"], ["1e3"], ["100000000"], ["S/ 10"]])("rechaza %p", (raw) => {
    expect(parseBulkPrice(raw)).toBeNull();
  });
});

describe("applyPriceToVariants", () => {
  const variants = [
    { priceBase: 0, priceVta: 0, mergedInto: null },
    { priceBase: 30, priceVta: 70 },
    { priceBase: 25, priceVta: 60, mergedInto: "otra-variante" },
  ];

  it("pone el precio de venta a todas las editables y salta las unificadas", () => {
    const { variants: next, applied } = applyPriceToVariants(variants, "priceVta", 89.9);
    expect(applied).toBe(2);
    expect(next.map((v) => v.priceVta)).toEqual([89.9, 89.9, 60]);
    expect(next.map((v) => v.priceBase)).toEqual([0, 30, 25]);
  });

  it("pone el costo sin tocar el precio de venta", () => {
    const { variants: next, applied } = applyPriceToVariants(variants, "priceBase", 40);
    expect(applied).toBe(2);
    expect(next.map((v) => v.priceBase)).toEqual([40, 40, 25]);
    expect(next.map((v) => v.priceVta)).toEqual([0, 70, 60]);
  });

  it("el costo solo va a las variantes nuevas: el de una guardada no se toca", () => {
    const { variants: next, applied } = applyPriceToVariants([{ id: "v1", priceBase: 12, priceVta: 30 }, { priceBase: 0, priceVta: 0 }], "priceBase", 40);
    expect(applied).toBe(1);
    expect(next.map((v) => v.priceBase)).toEqual([12, 40]);
  });

  it("no cambia la lista original", () => {
    applyPriceToVariants(variants, "priceVta", 10);
    expect(variants[0].priceVta).toBe(0);
  });
});

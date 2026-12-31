import {
  costChanges,
  costDraft,
  costVariantLabel,
  costVariants,
  isCostEditable,
  parseCost,
  productCostSummary,
} from "@/lib/catalog/productCost";

describe("productCost — precio costo en el listado de /productos", () => {
  const product = (variants: Array<Record<string, unknown> & { id: string }>) => ({ id: "p", name: "x", variants });

  it("resume el promedio de Inventario; lo escrito al crear (`priceBase`) no se usa nunca", () => {
    const variants = [{ id: "a", priceBase: "36.10", priceVta: "79" }, { id: "b", priceBase: "36.10", priceVta: "79" }];
    expect(productCostSummary(product(variants), new Map([["a", 30.5932], ["b", 30.5932]]))).toEqual({ kind: "single", value: 30.5932, missing: 0 });
    expect(productCostSummary(product(variants), new Map([["a", 10], ["b", 12]]))).toEqual({ kind: "range", min: 10, max: 12, missing: 0 });
    expect(productCostSummary(product(variants), new Map([["a", 30.5932], ["b", null]]))).toEqual({ kind: "single", value: 30.5932, missing: 1 });
    expect(productCostSummary(product(variants), new Map())).toEqual({ kind: "missing" });
  });

  it("lo que no tiene costo se cuenta aparte: nunca entra como 0 en el rango", () => {
    const variants = [{ id: "a", priceBase: 0, priceVta: 79 }, { id: "b", priceBase: "79", priceVta: "79" }, { id: "c" }];
    expect(productCostSummary(product(variants), new Map([["c", 12]]))).toEqual({ kind: "single", value: 12, missing: 2 });
    expect(productCostSummary(product(variants), new Map())).toEqual({ kind: "missing" });
    expect(productCostSummary(product([]), new Map())).toEqual({ kind: "none" });
  });

  it("solo cuentan las variantes vivas", () => {
    expect(productCostSummary(product([
      { id: "a" }, { id: "b" }, { id: "c", isActive: false }, { id: "d", mergedInto: "a" },
    ]), new Map([["a", 10], ["b", 14.5], ["c", 99], ["d", 1]]))).toEqual({ kind: "range", min: 10, max: 14.5, missing: 0 });
  });

  it("edita las variantes vivas; si todas están desactivadas, las desactivadas que no están unificadas", () => {
    expect(costVariants([{ id: "a" }, { id: "b", isActive: false }, { id: "c", mergedInto: "a" }]).map((v) => v.id)).toEqual(["a"]);
    expect(costVariants([{ id: "b", isActive: false, priceBase: "6" }, { id: "c", mergedInto: "b" }]).map((v) => v.id)).toEqual(["b"]);
    expect(costVariants([])).toEqual([]);
  });

  it("se edita con o sin costo y con variantes desactivadas; un pack o un producto sin variantes no", () => {
    expect(isCostEditable({ id: "p", name: "x", type: "variantes", variants: [{ id: "a" }] })).toBe(true);
    expect(isCostEditable({ id: "p", name: "x", type: "simple", variants: [{ id: "a", priceBase: "0.00" }] })).toBe(true);
    expect(isCostEditable({ id: "p", name: "x", type: "simple", variants: [{ id: "a", isActive: false }] })).toBe(true);
    expect(isCostEditable({ id: "p", name: "x", type: "pack", variants: [{ id: "a" }] })).toBe(false);
    expect(isCostEditable({ id: "p", name: "x", type: "simple", variants: [] })).toBe(false);
    expect(isCostEditable({ id: "p", name: "x", type: "simple", variants: [{ id: "a", mergedInto: "z" }] })).toBe(false);
  });

  it("acepta mayor a 0 con hasta 4 decimales (coma o punto), como el costo de Inventario", () => {
    expect(parseCost("12")).toBe(12);
    expect(parseCost(" 12,5 ")).toBe(12.5);
    expect(parseCost("30.5932")).toBe(30.5932);
    expect(parseCost("0")).toBeNull();
    expect(parseCost("0.00")).toBeNull();
    expect(parseCost("")).toBeNull();
    expect(parseCost("1.23456")).toBeNull();
    expect(parseCost("-2")).toBeNull();
    expect(parseCost("1e3")).toBeNull();
    expect(parseCost("10000000000")).toBeNull();
  });

  it("el campo arranca con el costo que se ve (2 a 4 decimales), o vacío si no tiene", () => {
    expect(costDraft({ id: "a", priceBase: "36.10", priceVta: "79" }, new Map([["a", 7.5]]))).toBe("7.50");
    expect(costDraft({ id: "a" }, new Map([["a", 30.5932]]))).toBe("30.5932");
    expect(costDraft({ id: "a", priceBase: "36.10", priceVta: "79" }, new Map())).toBe("");
  });

  it("solo cuenta como cambio lo que difiere del costo; vacío sin costo no cambia; vacío con costo es inválido", () => {
    const variants = [
      { id: "s", attributeValues: { Talla: "S" } },
      { id: "m", attributeValues: { Talla: "M" }, priceBase: "99.00", priceVta: "120" },
      { id: "l", attributeValues: { Talla: "L" }, priceBase: null },
      { id: "xl", attributeValues: { Talla: "XL" } },
    ];
    const costs = new Map<string, number | null>([["s", 10], ["m", 10], ["xl", 5]]);
    expect(costChanges(variants, { s: "10", m: "12.30", l: "", xl: "abc" }, costs)).toEqual({
      changes: [{ variantId: "m", label: "Talla: M", previous: 10, next: 12.3 }],
      invalid: ["xl"],
    });
    expect(costChanges(variants, { s: "", l: "4" }, costs)).toEqual({
      changes: [{ variantId: "l", label: "Talla: L", previous: null, next: 4 }],
      invalid: ["s"],
    });
    expect(costChanges(variants, { s: "10.0001" }, costs).changes).toHaveLength(1);
  });

  it("un promedio de 0 sin tocar no es inválido", () => {
    expect(costChanges([{ id: "a" }], { a: "0.00" }, new Map([["a", 0]]))).toEqual({ changes: [], invalid: [] });
  });

  it("nombra la variante por sus opciones, su SKU o su número; una sola no lleva nombre", () => {
    expect(costVariantLabel({ id: "a", attributeValues: { Title: "Default Title" } }, 0, 1)).toBe("Precio costo");
    expect(costVariantLabel({ id: "a", attributeValues: { Color: "Rojo", Talla: "M" } }, 0, 2)).toBe("Color: Rojo · Talla: M");
    expect(costVariantLabel({ id: "a", attributeValues: {}, companySku: "POL-M" }, 0, 2)).toBe("POL-M");
    expect(costVariantLabel({ id: "a" }, 1, 2)).toBe("Variante 2");
  });
});

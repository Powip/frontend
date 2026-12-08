import {
  costChanges,
  costDraft,
  costVariantLabel,
  costVariants,
  isCostEditable,
  parseCost,
  productCostSummary,
  variantCost,
} from "@/lib/catalog/productCost";

describe("productCost — precio costo en el listado de /productos", () => {
  it("lee el decimal que llega como texto; sin valor, inválido o negativo es 0", () => {
    expect(variantCost({ priceBase: "12.50" })).toBe(12.5);
    expect(variantCost({ priceBase: 8 })).toBe(8);
    expect(variantCost({ priceBase: null })).toBe(0);
    expect(variantCost({})).toBe(0);
    expect(variantCost({ priceBase: "abc" })).toBe(0);
    expect(variantCost({ priceBase: -3 })).toBe(0);
  });

  it("resume el costo con las variantes vivas: uno si coinciden, rango si no, nada sin variantes", () => {
    expect(productCostSummary({ id: "p", name: "x", variants: [{ id: "a", priceBase: "10.00" }, { id: "b", priceBase: 10 }] })).toEqual({ kind: "single", value: 10 });
    expect(productCostSummary({
      id: "p", name: "x",
      variants: [{ id: "a", priceBase: "10.00" }, { id: "b", priceBase: "14.5" }, { id: "c", priceBase: "99", isActive: false }, { id: "d", priceBase: "1", mergedInto: "a" }],
    })).toEqual({ kind: "range", min: 10, max: 14.5 });
    expect(productCostSummary({ id: "p", name: "x", variants: [] })).toEqual({ kind: "none" });
    expect(productCostSummary({ id: "p", name: "x", variants: [{ id: "a" }] })).toEqual({ kind: "single", value: 0 });
  });

  it("edita las variantes vivas; si todas están desactivadas, las desactivadas que no están unificadas", () => {
    expect(costVariants([{ id: "a" }, { id: "b", isActive: false }, { id: "c", mergedInto: "a" }]).map((v) => v.id)).toEqual(["a"]);
    expect(costVariants([{ id: "b", isActive: false, priceBase: "6" }, { id: "c", mergedInto: "b" }]).map((v) => v.id)).toEqual(["b"]);
    expect(costVariants([])).toEqual([]);
    expect(productCostSummary({ id: "p", name: "x", variants: [{ id: "b", isActive: false, priceBase: "6" }] })).toEqual({ kind: "single", value: 6 });
  });

  it("se edita con o sin costo y con variantes desactivadas; un pack o un producto sin variantes no", () => {
    expect(isCostEditable({ id: "p", name: "x", type: "variantes", variants: [{ id: "a" }] })).toBe(true);
    expect(isCostEditable({ id: "p", name: "x", type: "simple", variants: [{ id: "a", priceBase: "0.00" }] })).toBe(true);
    expect(isCostEditable({ id: "p", name: "x", type: "simple", variants: [{ id: "a", isActive: false }] })).toBe(true);
    expect(isCostEditable({ id: "p", name: "x", type: "pack", variants: [{ id: "a" }] })).toBe(false);
    expect(isCostEditable({ id: "p", name: "x", type: "simple", variants: [] })).toBe(false);
    expect(isCostEditable({ id: "p", name: "x", type: "simple", variants: [{ id: "a", mergedInto: "z" }] })).toBe(false);
  });

  it("acepta mayor a 0 con hasta 2 decimales (coma o punto) y hasta el tope de la columna", () => {
    expect(parseCost("12")).toBe(12);
    expect(parseCost(" 12,5 ")).toBe(12.5);
    expect(parseCost("0.01")).toBe(0.01);
    expect(parseCost("99999999.99")).toBe(99999999.99);
    expect(parseCost("0")).toBeNull();
    expect(parseCost("")).toBeNull();
    expect(parseCost("1.234")).toBeNull();
    expect(parseCost("-2")).toBeNull();
    expect(parseCost("1e3")).toBeNull();
    expect(parseCost("100000000")).toBeNull();
  });

  it("el campo arranca con 2 decimales, o vacío si no tiene costo", () => {
    expect(costDraft({ priceBase: "7.5" })).toBe("7.50");
    expect(costDraft({ priceBase: 0 })).toBe("");
  });

  it("solo cuenta como cambio lo que difiere en centavos; vacío sin costo no cambia; vacío con costo es inválido", () => {
    const variants = [
      { id: "s", attributeValues: { Talla: "S" }, priceBase: "10.00" },
      { id: "m", attributeValues: { Talla: "M" }, priceBase: "10.00" },
      { id: "l", attributeValues: { Talla: "L" }, priceBase: null },
      { id: "xl", attributeValues: { Talla: "XL" }, priceBase: "5" },
    ];
    expect(costChanges(variants, { s: "10", m: "12.30", l: "", xl: "abc" })).toEqual({
      changes: [{ variantId: "m", label: "Talla: M", previous: 10, next: 12.3 }],
      invalid: ["xl"],
    });
    expect(costChanges(variants, { s: "", l: "4" })).toEqual({
      changes: [{ variantId: "l", label: "Talla: L", previous: 0, next: 4 }],
      invalid: ["s"],
    });
  });

  it("nombra la variante por sus opciones, su SKU o su número; una sola no lleva nombre", () => {
    expect(costVariantLabel({ id: "a", attributeValues: { Title: "Default Title" } }, 0, 1)).toBe("Precio costo");
    expect(costVariantLabel({ id: "a", attributeValues: { Color: "Rojo", Talla: "M" } }, 0, 2)).toBe("Color: Rojo · Talla: M");
    expect(costVariantLabel({ id: "a", attributeValues: {}, companySku: "POL-M" }, 0, 2)).toBe("POL-M");
    expect(costVariantLabel({ id: "a" }, 1, 2)).toBe("Variante 2");
  });
});

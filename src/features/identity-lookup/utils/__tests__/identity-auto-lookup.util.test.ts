import {
  DEFAULT_IDENTITY_LOOKUP_COST_PEN,
  getIdentityLookupCostPen,
  isIdentityAutoLookupEnabled,
} from "../identity-auto-lookup.util";

describe("isIdentityAutoLookupEnabled", () => {
  it("sin variable o con la variable vacía está prendida para todas", () => {
    expect(isIdentityAutoLookupEnabled("company-1", undefined)).toBe(true);
    expect(isIdentityAutoLookupEnabled("company-1", "")).toBe(true);
    expect(isIdentityAutoLookupEnabled("company-1", " , ")).toBe(true);
    expect(isIdentityAutoLookupEnabled(undefined, undefined)).toBe(true);
  });

  it("off o false la apagan para todas, también si *", () => {
    expect(isIdentityAutoLookupEnabled("company-1", "off")).toBe(false);
    expect(isIdentityAutoLookupEnabled("company-1", " OFF ")).toBe(false);
    expect(isIdentityAutoLookupEnabled("company-1", "false")).toBe(false);
    expect(isIdentityAutoLookupEnabled("company-1", "company-1,off")).toBe(false);
    expect(isIdentityAutoLookupEnabled(undefined, "off")).toBe(false);
  });

  it("con una lista, solo queda prendida para las empresas de la lista", () => {
    const raw = "company-1, COMPANY-2";

    expect(isIdentityAutoLookupEnabled("company-1", raw)).toBe(true);
    expect(isIdentityAutoLookupEnabled("company-2", raw)).toBe(true);
    expect(isIdentityAutoLookupEnabled("company-3", raw)).toBe(false);
  });

  it("con lista y sin empresa en sesión queda apagada, salvo con *", () => {
    expect(isIdentityAutoLookupEnabled(undefined, "company-1")).toBe(false);
    expect(isIdentityAutoLookupEnabled(null, "company-1")).toBe(false);
    expect(isIdentityAutoLookupEnabled(undefined, "*")).toBe(true);
  });

  it("* la enciende para todas las empresas", () => {
    expect(isIdentityAutoLookupEnabled("cualquiera", "*")).toBe(true);
  });
});

describe("getIdentityLookupCostPen", () => {
  it("sin variable no fija ningún costo", () => {
    expect(DEFAULT_IDENTITY_LOOKUP_COST_PEN).toBe(0);
    expect(getIdentityLookupCostPen(undefined)).toBe(DEFAULT_IDENTITY_LOOKUP_COST_PEN);
    expect(getIdentityLookupCostPen("")).toBe(DEFAULT_IDENTITY_LOOKUP_COST_PEN);
  });

  it("toma el valor de la variable", () => {
    expect(getIdentityLookupCostPen("0.35")).toBe(0.35);
    expect(getIdentityLookupCostPen(" 0 ")).toBe(0);
  });

  it("ignora valores no numéricos o negativos", () => {
    expect(getIdentityLookupCostPen("abc")).toBe(DEFAULT_IDENTITY_LOOKUP_COST_PEN);
    expect(getIdentityLookupCostPen("-1")).toBe(DEFAULT_IDENTITY_LOOKUP_COST_PEN);
  });
});

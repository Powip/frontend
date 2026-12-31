import {
  isSeriesAllowedForType,
  requiredSeriesPrefix,
  seriesPrefixProblem,
} from "../series-prefix";

describe("series-prefix", () => {
  it("requires F for facturas and B for boletas", () => {
    expect(requiredSeriesPrefix("01")).toBe("F");
    expect(requiredSeriesPrefix("03")).toBe("B");
    expect(requiredSeriesPrefix("07")).toBeNull();
  });

  it.each([
    ["03", "B001", true],
    ["03", "b002", true],
    ["03", "EB01", false],
    ["03", "F001", false],
    ["01", "F001", true],
    ["01", "E001", false],
    ["07", "BC01", true],
  ])("type %s with series %s -> %s", (type, series, allowed) => {
    expect(isSeriesAllowedForType(type, series)).toBe(allowed);
  });

  it("explains in Spanish why EB01 can't issue boletas", () => {
    expect(seriesPrefixProblem("03", "EB01")).toBe(
      "La serie EB01 no sirve para emitir boletas desde Powip: SUNAT la rechaza. Una serie de boleta debe empezar con B (por ejemplo B001).",
    );
    expect(seriesPrefixProblem("03", "B001")).toBeNull();
  });
});

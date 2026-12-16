import type { SunatDocumentSequence } from "../../models/sunat-document-sequence";
import { NO_SERIES_MESSAGE, NoSeriesError, resolveSeries } from "../resolve-series";

function seq(overrides: Partial<SunatDocumentSequence>): SunatDocumentSequence {
  return {
    companyId: "c1",
    rucIssuer: "20616141971",
    taxDocumentType: "03",
    series: "B001",
    nextCorrelative: 1,
    isDefault: false,
    posPointId: null,
    ...overrides,
  };
}

describe("resolveSeries", () => {
  it("devuelve la serie asignada al punto", () => {
    const list = [seq({ series: "B001", isDefault: true }), seq({ series: "B002", posPointId: "p1" })];

    expect(resolveSeries(list, "03", "p1")).toEqual({ series: "B002", source: "punto" });
  });

  it("si el punto no tiene serie usa la predeterminada general", () => {
    const list = [seq({ series: "B001", isDefault: true }), seq({ series: "B002", posPointId: "p1" })];

    expect(resolveSeries(list, "03", "p2")).toEqual({ series: "B001", source: "general" });
  });

  it("sin punto usa la predeterminada y nunca la de otro punto", () => {
    const list = [seq({ series: "B002", posPointId: "p1" }), seq({ series: "B003", isDefault: true })];

    expect(resolveSeries(list, "03", null)).toEqual({ series: "B003", source: "general" });
    expect(resolveSeries(list, "03")).toEqual({ series: "B003", source: "general" });
  });

  it("sin predeterminada toma la primera general del tipo", () => {
    expect(resolveSeries([seq({ series: "B009" })], "03", "p1")).toEqual({
      series: "B009",
      source: "general",
    });
  });

  it("distingue boleta de factura", () => {
    const list = [
      seq({ series: "B001", isDefault: true }),
      seq({ taxDocumentType: "01", series: "F005", posPointId: "p1" }),
    ];

    expect(resolveSeries(list, "01", "p1").series).toBe("F005");
    expect(resolveSeries(list, "03", "p1").series).toBe("B001");
  });

  it("falla con mensaje claro si no hay ninguna serie utilizable", () => {
    expect(() => resolveSeries([], "03", "p1")).toThrow(NO_SERIES_MESSAGE);
    expect(() => resolveSeries([seq({ series: "B002", posPointId: "p9" })], "03", "p1")).toThrow(
      NoSeriesError,
    );
    expect(() => resolveSeries([seq({})], "01", "p1")).toThrow(NO_SERIES_MESSAGE);
  });
});

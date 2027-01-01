import { errorDeRango, etiquetaPeriodo, hoyLima, pct, periodoDe, rentabilidad } from "../codPeriodos";

describe("periodos de los reportes COD", () => {
  it("el día es el de Lima, no el de la computadora", () => {
    expect(hoyLima(new Date("2026-12-23T03:00:00Z"))).toBe("2026-12-22");
    expect(hoyLima(new Date("2026-12-23T05:00:00Z"))).toBe("2026-12-23");
  });
  it.each([
    ["hoy", "2026-12-22", "2026-12-22"], ["7", "2026-12-16", "2026-12-22"], ["15", "2026-12-08", "2026-12-22"],
    ["mes", "2026-12-01", "2026-12-22"], ["mesant", "2026-11-01", "2026-11-30"],
  ] as const)("%s", (id, desde, hasta) => expect(periodoDe(id, "2026-12-22")).toEqual({ desde, hasta }));
  it("el mes anterior de enero es diciembre del otro año", () => expect(periodoDe("mesant", "2027-01-05")).toEqual({ desde: "2026-12-01", hasta: "2026-12-31" }));
  it("etiqueta un día o un rango", () => {
    expect(etiquetaPeriodo({ desde: "2026-12-22", hasta: "2026-12-22" })).toBe("22/12/2026");
    expect(etiquetaPeriodo({ desde: "2026-12-16", hasta: "2026-12-22" })).toBe("16/12/2026 – 22/12/2026");
  });
  it("avisa un rango que el servidor no acepta", () => {
    expect(errorDeRango({ desde: "2026-12-01", hasta: "2026-12-22" })).toBeNull();
    expect(errorDeRango({ desde: "", hasta: "2026-12-22" })).toBe("Elige las dos fechas.");
    expect(errorDeRango({ desde: "2026-12-23", hasta: "2026-12-22" })).toBe("La fecha final no puede ser anterior a la inicial.");
    expect(errorDeRango({ desde: "2026-10-01", hasta: "2026-12-31" })).toBeNull();
    expect(errorDeRango({ desde: "2026-09-30", hasta: "2026-12-31" })).toBe("Elige un rango de hasta 92 días.");
  });
  it("porcentaje sin dividir por cero", () => { expect(pct(1, 3)).toBe("33%"); expect(pct(1, 0)).toBe("0%"); });
});

describe("rentabilidad", () => {
  it("resta costo y publicidad", () => expect(rentabilidad(1000, 400, 100)).toEqual({ bruto: 600, neto: 500 }));
  it("sin costo no inventa ningún margen", () => expect(rentabilidad(1000, null, 100)).toEqual({ bruto: null, neto: null }));
  it("sin saber la publicidad, solo el margen bruto", () => expect(rentabilidad(1000, 400, null)).toEqual({ bruto: 600, neto: null }));
});

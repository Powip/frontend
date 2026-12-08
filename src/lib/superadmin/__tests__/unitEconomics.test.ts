/**
 * Tests: reglas puras de Unit Economics del superadmin (FEAT-37 T4-1).
 */
import type { ChannelOption } from "../types";
import {
  etiquetaCanal,
  parseMonto,
  parsePorcentaje,
  textoMeses,
  textoPct,
  textoRatio,
  textoSalud,
} from "../unitEconomics";

const ERROR_MONTO = "Usá un número de 0 o más, con hasta 2 decimales";
const ERROR_PORCENTAJE = "Usá un porcentaje de 0 a 100";

describe("parseMonto", () => {
  it("vacío o solo espacios no es un error: es 'sin dato'", () => {
    expect(parseMonto("")).toEqual({ valor: null, error: null });
    expect(parseMonto("   ")).toEqual({ valor: null, error: null });
  });

  it("el 0 es un valor, no un vacío", () => {
    expect(parseMonto("0")).toEqual({ valor: 0, error: null });
    expect(parseMonto("0,00")).toEqual({ valor: 0, error: null });
  });

  it("acepta coma decimal y punto decimal de hasta 2 decimales", () => {
    expect(parseMonto("1,5")).toEqual({ valor: 1.5, error: null });
    expect(parseMonto("12.34")).toEqual({ valor: 12.34, error: null });
    expect(parseMonto(" 8 ")).toEqual({ valor: 8, error: null });
  });

  it("el tope es 9999999.99", () => {
    expect(parseMonto("9999999,99")).toEqual({ valor: 9999999.99, error: null });
    expect(parseMonto("10000000")).toEqual({ valor: null, error: ERROR_MONTO });
  });

  it("rechaza negativos, texto, más de 2 decimales y números raros", () => {
    expect(parseMonto("-1")).toEqual({ valor: null, error: ERROR_MONTO });
    expect(parseMonto("1.234")).toEqual({ valor: null, error: ERROR_MONTO });
    expect(parseMonto("1,234")).toEqual({ valor: null, error: ERROR_MONTO });
    expect(parseMonto("abc")).toEqual({ valor: null, error: ERROR_MONTO });
    expect(parseMonto("1,2,3")).toEqual({ valor: null, error: ERROR_MONTO });
    expect(parseMonto("1e3")).toEqual({ valor: null, error: ERROR_MONTO });
    expect(parseMonto("Infinity")).toEqual({ valor: null, error: ERROR_MONTO });
  });
});

describe("parsePorcentaje", () => {
  it("vacío es sin dato; 0 y 100 son válidos", () => {
    expect(parsePorcentaje("")).toEqual({ valor: null, error: null });
    expect(parsePorcentaje("0")).toEqual({ valor: 0, error: null });
    expect(parsePorcentaje("100")).toEqual({ valor: 100, error: null });
    expect(parsePorcentaje("3,5")).toEqual({ valor: 3.5, error: null });
  });

  it("rechaza lo que pasa de 100, los negativos y los 3 decimales", () => {
    expect(parsePorcentaje("100,01")).toEqual({ valor: null, error: ERROR_PORCENTAJE });
    expect(parsePorcentaje("101")).toEqual({ valor: null, error: ERROR_PORCENTAJE });
    expect(parsePorcentaje("-1")).toEqual({ valor: null, error: ERROR_PORCENTAJE });
    expect(parsePorcentaje("2.555")).toEqual({ valor: null, error: ERROR_PORCENTAJE });
    expect(parsePorcentaje("abc")).toEqual({ valor: null, error: ERROR_PORCENTAJE });
  });
});

describe("textoRatio", () => {
  it("infinito se muestra ∞ aunque venga un valor", () => {
    expect(textoRatio(null, true)).toBe("∞");
    expect(textoRatio(3.3, true)).toBe("∞");
  });

  it("null es «—», nunca 0", () => {
    expect(textoRatio(null, false)).toBe("—");
  });

  it("un decimal con coma y 'x'", () => {
    expect(textoRatio(2.94, false)).toBe("2,9x");
    expect(textoRatio(0, false)).toBe("0,0x");
    expect(textoRatio(3.3, false)).toBe("3,3x");
  });

  it("un valor que no es número finito no se imprime como NaN ni Infinity", () => {
    expect(textoRatio(Number.NaN, false)).toBe("—");
    expect(textoRatio(Number.POSITIVE_INFINITY, false)).toBe("—");
  });
});

describe("textoSalud", () => {
  it("una etiqueta y un tono por cada nivel", () => {
    expect(textoSalud("HEALTHY")).toEqual({ texto: "Saludable (≥ 3x)", tono: "ok" });
    expect(textoSalud("ACCEPTABLE")).toEqual({ texto: "Aceptable", tono: "warn" });
    expect(textoSalud("RED")).toEqual({ texto: "En rojo (< 1,5x)", tono: "bad" });
    expect(textoSalud("RED").tono).toBe("bad");
  });

  it("sin dato es neutro", () => {
    expect(textoSalud(null)).toEqual({ texto: "—", tono: "neutro" });
  });
});

describe("textoMeses", () => {
  it("un decimal con coma y 'm'", () => {
    expect(textoMeses(5.75)).toBe("5,8 m");
    expect(textoMeses(16.7)).toBe("16,7 m");
    expect(textoMeses(0)).toBe("0,0 m");
  });

  it("null es «—»", () => {
    expect(textoMeses(null)).toBe("—");
  });
});

describe("textoPct", () => {
  it("una fracción se muestra en % con un decimal y coma", () => {
    expect(textoPct(0.6123)).toBe("61,2 %");
    expect(textoPct(0.8262)).toBe("82,6 %");
    expect(textoPct(0)).toBe("0,0 %");
    expect(textoPct(1)).toBe("100,0 %");
  });

  it("null es «—»", () => {
    expect(textoPct(null)).toBe("—");
  });
});

describe("etiquetaCanal", () => {
  const canales: ChannelOption[] = [
    { code: "META_ADS", label: "Meta Ads" },
    { code: "OTHER", label: "Otro" },
  ];

  it("null (o vacío) es «Sin canal»", () => {
    expect(etiquetaCanal(null, [])).toBe("Sin canal");
    expect(etiquetaCanal(null, canales)).toBe("Sin canal");
    expect(etiquetaCanal("", canales)).toBe("Sin canal");
  });

  it("un código conocido da su etiqueta", () => {
    expect(etiquetaCanal("META_ADS", canales)).toBe("Meta Ads");
  });

  it("un código desconocido se muestra tal cual", () => {
    expect(etiquetaCanal("TIKTOK", canales)).toBe("TIKTOK");
  });
});

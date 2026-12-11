import type { ChannelOption, UnitEconomicsHealth } from "./types";

// FEAT-37 T4-1 — reglas puras de Unit Economics: lectura de los campos del formulario de supuestos y textos de los
// números. Un null es «no hay dato» y se muestra «—»: nunca se reemplaza por 0.

const SIN_DATO = "—";
const MONTO_MAX = 9_999_999.99;
const PORCENTAJE_MAX = 100;
/** Dígitos con coma o punto decimal y hasta 2 decimales. */
const NUMERO = /^\d+(?:[.,]\d{1,2})?$/;

export interface MontoLeido {
  valor: number | null;
  error: string | null;
}

function leerNumero(texto: string, maximo: number, error: string): MontoLeido {
  const limpio = texto.trim();
  if (limpio === "") return { valor: null, error: null };
  if (!NUMERO.test(limpio)) return { valor: null, error };
  const valor = Number(limpio.replace(",", "."));
  if (!Number.isFinite(valor) || valor > maximo) return { valor: null, error };
  return { valor, error: null };
}

/** Un monto en soles de un campo de texto. Vacío = sin dato (null); 0 es un valor. */
export function parseMonto(texto: string): MontoLeido {
  return leerNumero(texto, MONTO_MAX, "Usá un número de 0 o más, con hasta 2 decimales");
}

/** Un porcentaje de 0 a 100 de un campo de texto. Vacío = sin dato (null); 0 es un valor. */
export function parsePorcentaje(texto: string): MontoLeido {
  return leerNumero(texto, PORCENTAJE_MAX, "Usá un porcentaje de 0 a 100");
}

const esNumero = (valor: number | null | undefined): valor is number =>
  typeof valor === "number" && Number.isFinite(valor);

/** Un decimal, con coma. Un cero negativo («-0,0») se muestra sin signo. */
function unDecimal(valor: number): string {
  const texto = valor.toFixed(1);
  return (texto === "-0.0" ? "0.0" : texto).replace(".", ",");
}

/** LTV/CAC: «2,9x»; infinito «∞»; sin dato «—». */
export function textoRatio(valor: number | null, infinito: boolean): string {
  if (infinito) return "∞";
  return esNumero(valor) ? `${unDecimal(valor)}x` : SIN_DATO;
}

export type TonoSalud = "ok" | "warn" | "bad" | "neutro";

export function textoSalud(h: UnitEconomicsHealth | null): { texto: string; tono: TonoSalud } {
  switch (h) {
    case "HEALTHY":
      return { texto: "Saludable (≥ 3x)", tono: "ok" };
    case "ACCEPTABLE":
      return { texto: "Aceptable", tono: "warn" };
    case "RED":
      return { texto: "En rojo (< 1,5x)", tono: "bad" };
    default:
      return { texto: SIN_DATO, tono: "neutro" };
  }
}

/** Meses con un decimal: «5,8 m». */
export function textoMeses(n: number | null): string {
  return esNumero(n) ? `${unDecimal(n)} m` : SIN_DATO;
}

/** Una fracción como porcentaje con un decimal: 0.6123 → «61,2 %». */
export function textoPct(fraccion: number | null): string {
  return esNumero(fraccion) ? `${unDecimal(fraccion * 100)} %` : SIN_DATO;
}

/** Etiqueta de un canal de adquisición. Sin código = «Sin canal»; un código que no está en la lista se muestra tal cual. */
export function etiquetaCanal(code: string | null, canales: ChannelOption[]): string {
  if (!code) return "Sin canal";
  return canales.find((canal) => canal.code === code)?.label ?? code;
}

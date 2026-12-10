// FEAT-37 T5 — formatos de pantalla del superadmin que comparten varias vistas. Solo dan formato: no calculan nada.

const SIN_DATO = "—";

const esNumero = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/**
 * Décimas de punto porcentual que se ven de una fracción: 0,075 → 75 («7.5 %»). Es lo que muestra `porcentaje` y lo que
 * miran los colores por rango: así un 0,8996 que se ve «90.0 %» cae en el rango del 90 %.
 */
export function decimasPct(fraccion: number | null | undefined): number | null {
  return esNumero(fraccion) ? Math.round(fraccion * 1000) : null;
}

/**
 * Una fracción como porcentaje con un decimal y punto, como los montos en soles de la misma pantalla: 0,6563 → «65.6 %».
 * Sin dato, «—».
 */
export function porcentaje(fraccion: number | null | undefined): string {
  const decimas = decimasPct(fraccion);
  if (decimas === null) return SIN_DATO;
  const texto = (decimas / 10).toFixed(1);
  return `${texto === "-0.0" ? "0.0" : texto} %`;
}

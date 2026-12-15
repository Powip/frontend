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

/**
 * Uptime con piso a un decimal de porcentaje: 0,9996 es «99.9 %», no «100.0 %» (con una sola falla nunca se ve 100). Se
 * trunca sobre las diezmilésimas que manda el backend, con un margen de 1e-6 para que 0,57 × 10 000 (5699,999…) no se
 * coma un décimo. Sin dato (menos de 20 llamadas o solo webhooks) es «—». Lo usan Integraciones y el Dashboard, así la
 * misma integración se lee igual en las dos pantallas.
 */
export function formatearUptime(fraccion: number | null | undefined): string {
  if (!esNumero(fraccion)) return SIN_DATO;
  const diezmilesimas = Math.floor(fraccion * 10_000 + 1e-6);
  const decimas = Math.floor(diezmilesimas / 10);
  return `${(decimas / 10).toFixed(1)} %`;
}

/** Dólares con 2 decimales, con el mismo separador que los soles («US$ 1,250.00»). Nunca se suman con soles. */
export function dolares(valor: number | null | undefined): string {
  if (!esNumero(valor)) return SIN_DATO;
  const abs = Math.abs(valor).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return valor < 0 ? `−US$ ${abs}` : `US$ ${abs}`;
}

/** Un número con hasta 2 decimales («0.27»): para promedios como pedidos por día. */
export function conDecimales(valor: number | null | undefined): string {
  if (!esNumero(valor)) return SIN_DATO;
  return valor.toLocaleString("es-PE", { maximumFractionDigits: 2 });
}

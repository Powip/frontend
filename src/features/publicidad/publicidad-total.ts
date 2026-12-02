/**
 * Publicidad total del periodo, la que restan Administración y el Panel de control (FEAT-34): consumo conectado de
 * Meta/TikTok (sin dato cuenta 0) + lo cargado en Gastos › Publicidad, prorrateado. Sin React: la usa `resultados.ts`.
 */
export function publicidadTotal(conectada: number | null, gastosPublicidad: number): number {
  return (conectada ?? 0) + gastosPublicidad;
}

import type { PublicidadDelPeriodo } from "./usePublicidadDelPeriodo";

const SIN_META_TIKTOK = new Set(["sin_permiso", "sin_servicio", "error"]);

/**
 * Aviso cuando la publicidad restada es menor que la real (la ganancia saldría inflada): Meta/TikTok sin leer, días
 * sin importar o gasto en otra moneda. Los mismos casos que avisa Administración › Resumen (FEAT-34). El consumo
 * provisional de hoy no se avisa: está en cualquier periodo que incluya hoy y la corrección es chica.
 */
export function avisoPublicidad(pub: PublicidadDelPeriodo): string | null {
  if (SIN_META_TIKTOK.has(pub.estadoConectada)) {
    return "Solo Gastos › Publicidad: no se pudo leer Meta/TikTok";
  }
  const partes: string[] = [];
  if (pub.faltanDias) partes.push("faltan días por importar de Meta/TikTok");
  if (pub.otrasMonedas.length > 0)
    partes.push(`sin contar el gasto en ${pub.otrasMonedas.join(", ")}`);
  return partes.length > 0 ? `Publicidad incompleta: ${partes.join(" · ")}` : null;
}

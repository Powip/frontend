/**
 * FEAT-37 T6 — el interruptor de los datos de ejemplo del superadmin: `NEXT_PUBLIC_SUPERADMIN_EJEMPLOS`.
 * Vacío, sin definir u `on` = se ven; solo `off` (sin distinguir mayúsculas ni espacios) los oculta.
 * Se lee en el momento de preguntar (no al cargar el módulo) para poder probarlo con distintos valores.
 */
export function ejemplosVisibles(valor: string | undefined = process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS): boolean {
  return valor?.trim().toLowerCase() !== "off";
}

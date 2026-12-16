/**
 * FEAT-40 F2 — tamaños de papel de la etiqueta (contratos §1 y §8). Módulo puro.
 *
 * Una plantilla guarda `size` (una medida de POWIP o el id de una medida propia
 * de la empresa) y, solo en A4, `a4_por_hoja`. De ahí salen la medida de cada
 * etiqueta, el tamaño de letra y el margen interno, y la clave y el nombre con
 * que un lote se agrupa por papel.
 *
 * Una medida que no es de POWIP ni está en la lista de la empresa (borrada)
 * se trata como `10x15` en todas las funciones que reciben `paperSizes`.
 * `sizeGroupKey` no recibe `paperSizes`: quien agrupa (build.ts) tiene que
 * pasarle una plantilla cuyo `size` ya pasó por `effectiveSize`; si no, una
 * medida borrada formaría su propio grupo, también llamado «10 × 15 cm».
 */
import type { BuiltinSize, LabelPaperSize, LabelTemplate, SizeKey } from "./types";

export interface LabelSize {
  w_mm: number;
  h_mm: number | null; // null = alto automático (rollo continuo)
  font_pt: number;
  pad_mm: number;
}

type SizeInput = Pick<LabelTemplate, "size" | "a4_por_hoja">;

type FixedSize = Exclude<BuiltinSize, "a4">;

const FALLBACK_SIZE: FixedSize = "10x15";

const BUILTIN_SIZES: Record<FixedSize, LabelSize> = {
  "10x10": { w_mm: 100, h_mm: 100, font_pt: 7.4, pad_mm: 3.2 },
  "10x15": { w_mm: 100, h_mm: 150, font_pt: 8.2, pad_mm: 4 },
  t80: { w_mm: 72, h_mm: null, font_pt: 8, pad_mm: 2 },
};

/** A4 con 10 mm de margen de hoja: 190 × 277 mm útiles, repartidos en 1, 2 o 4 etiquetas. */
const A4_SIZES: Record<1 | 2 | 4, LabelSize> = {
  1: { w_mm: 190, h_mm: 277, font_pt: 11, pad_mm: 6 },
  2: { w_mm: 190, h_mm: 138.5, font_pt: 9.4, pad_mm: 5 },
  4: { w_mm: 95, h_mm: 138.5, font_pt: 7.8, pad_mm: 3.5 },
};

const BUILTIN_NAMES: Record<FixedSize, string> = {
  "10x10": "10 × 10 cm",
  "10x15": "10 × 15 cm",
  t80: "Ticket 80 mm",
};

const clamp = (min: number, value: number, max: number): number => Math.min(max, Math.max(min, value));
const round2 = (x: number): number => Math.round(x * 100) / 100;

/** Solo existen 1, 2 y 4 por hoja; cualquier otro valor (dato corrupto) cuenta como 1. Lo usa también `document.ts`. */
export const perSheet = (n: number): 1 | 2 | 4 => (n === 2 || n === 4 ? n : 1);

/** mm / pt como texto con hasta 2 decimales («8.2», «138.5»), para el CSS de la etiqueta y del documento. */
export const num = (n: number): string => String(round2(n));

/** Propiedad propia, no heredada: «constructor» o «toString» no son medidas. */
const isFixed = (size: string): size is FixedSize => Object.prototype.hasOwnProperty.call(BUILTIN_SIZES, size);
const isBuiltin = (size: string): size is BuiltinSize => size === "a4" || isFixed(size);

/**
 * La medida con la que de verdad se imprime: la misma si es de POWIP o si es una
 * medida propia que sigue existiendo; `10x15` si no (medida borrada o desconocida).
 */
export function effectiveSize(size: SizeKey, paperSizes: LabelPaperSize[]): SizeKey {
  if (isBuiltin(size) || paperSizes.some((p) => p.id === size)) return size;
  return FALLBACK_SIZE;
}

export function labelSize(template: SizeInput, paperSizes: LabelPaperSize[]): LabelSize {
  const size = effectiveSize(template.size, paperSizes);
  if (size === "a4") return { ...A4_SIZES[perSheet(template.a4_por_hoja)] };
  if (isFixed(size)) return { ...BUILTIN_SIZES[size] };
  const own = paperSizes.find((p) => p.id === size);
  if (!own) return { ...BUILTIN_SIZES[FALLBACK_SIZE] }; // inalcanzable: effectiveSize ya lo resolvió
  return {
    w_mm: own.ancho_mm,
    h_mm: own.alto_mm,
    font_pt: round2(clamp(5.5, Math.min(own.ancho_mm, own.alto_mm ?? own.ancho_mm) * 0.082, 11)),
    pad_mm: round2(clamp(1.8, own.ancho_mm * 0.035, 6)),
  };
}

/**
 * Clave de grupo del lote: "10x15", "t80", "a4:4" o el id de la medida propia.
 * Ojo: usa el `size` tal cual; pasarle una plantilla cuyo `size` ya pasó por
 * `effectiveSize`, para que una medida borrada caiga en el grupo de `10x15`.
 */
export function sizeGroupKey(template: SizeInput): string {
  return template.size === "a4" ? `a4:${perSheet(template.a4_por_hoja)}` : template.size;
}

/** Nombre corto del papel: "10 × 15 cm", "Ticket 80 mm", "A4" o el nombre de la medida propia. */
export function sizeName(size: SizeKey, paperSizes: LabelPaperSize[]): string {
  const effective = effectiveSize(size, paperSizes);
  if (effective === "a4") return "A4";
  if (isFixed(effective)) return BUILTIN_NAMES[effective];
  return paperSizes.find((p) => p.id === effective)?.nombre ?? BUILTIN_NAMES[FALLBACK_SIZE];
}

/** Rótulo del papel para botones y listas: "A4 · 4 por hoja" o el nombre del papel. */
export function sizeLabel(template: SizeInput, paperSizes: LabelPaperSize[]): string {
  if (effectiveSize(template.size, paperSizes) === "a4") return `A4 · ${perSheet(template.a4_por_hoja)} por hoja`;
  return sizeName(template.size, paperSizes);
}

/**
 * FEAT-40 F2 — QR y Code128 de la etiqueta como SVG (vector, nítido en la térmica). Módulo puro.
 *
 * Se arman solo con `cachedQrMatrix`, `cachedBarcodeModules` y `barRuns` de `src/lib/labels/codes.ts`.
 * Los dos llevan zona de silencio dentro del `viewBox` (sin ella, el lector del celular y los de los
 * couriers leen de forma intermitente): el QR, 4 módulos por lado; el Code128, 10. El tamaño exterior
 * en mm es el que se pide; el código en sí queda un poco más chico. Como la zona de silencio va dentro del
 * SVG, el Code128 se alinea a la izquierda como en el mockup (`.bc svg { display: block }`) sin perder margen.
 */
import { barRuns, cachedBarcodeModules, cachedQrMatrix } from "@/lib/labels/codes";
import { hasText } from "./format";

const QR_QUIET_MODULES = 4;
const BARCODE_QUIET_MODULES = 10;

/** mm positivos y finitos → texto corto («15», «14.5»); si no, `null`. */
function mmText(mm: number): string | null {
  if (typeof mm !== "number" || !Number.isFinite(mm) || mm <= 0) return null;
  return String(Number(mm.toFixed(2)));
}

/** QR de `text` de `mm` × `mm`. `""` si el texto está vacío o no entra en un QR. */
export function qrSvg(text: string, mm: number): string {
  const size = mmText(mm);
  if (!hasText(text) || size === null) return "";
  const matrix = cachedQrMatrix(text);
  if (!matrix) return "";
  const path = matrix.runs.map(([row, col, len]) => `M${col} ${row}h${len}v1h-${len}z`).join("");
  const outer = matrix.size + QR_QUIET_MODULES * 2;
  return `<svg viewBox="${-QR_QUIET_MODULES} ${-QR_QUIET_MODULES} ${outer} ${outer}" width="${size}mm" height="${size}mm" shape-rendering="crispEdges"><path d="${path}" fill="#000"/></svg>`;
}

/** Code128 de `code` de `widthMm` × `heightMm`. `""` si Code128 no lo codifica (se omite la barra, no se rompe la etiqueta). */
export function barcodeSvg(code: string, widthMm: number, heightMm: number): string {
  const width = mmText(widthMm);
  const height = mmText(heightMm);
  if (!hasText(code) || width === null || height === null) return "";
  const modules = cachedBarcodeModules(code, "CODE128");
  if (!modules) return "";
  const path = barRuns(modules).map(([start, len]) => `M${start} 0h${len}v10h-${len}z`).join("");
  const total = modules.length + BARCODE_QUIET_MODULES * 2;
  return `<svg viewBox="${-BARCODE_QUIET_MODULES} 0 ${total} 10" width="${width}mm" height="${height}mm" preserveAspectRatio="none" shape-rendering="crispEdges"><path d="${path}" fill="#000"/></svg>`;
}

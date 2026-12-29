/**
 * FEAT-40 F3 — hojas de la vista previa de etiquetas (mockup `preview` + `a4Wrap`). La usan el editor y, en F5, el modal
 * de impresión.
 *
 * Cada hoja es un documento completo de `labelDocument` (F2), el mismo que se imprime: la vista previa no arma HTML
 * propio. En A4 se agrupan las etiquetas de a `a4_por_hoja` (las mismas hojas que arma `labelDocument`); en el resto,
 * una hoja por etiqueta.
 *
 * La leyenda de `previewSheets` es la del editor. El modal de impresión la reemplaza con `numberSheets`.
 */
import { labelDocument } from "@/lib/order-labels/document";
import { perSheet, type LabelSize } from "@/lib/order-labels/sizes";
import type { LabelTemplate } from "@/lib/order-labels/types";

export interface PreviewSheet {
  html: string; // documento completo de labelDocument
  caption: string | null;
}

type SheetTemplate = Pick<LabelTemplate, "size" | "a4_por_hoja">;

/** Una hoja A4 (210 × 297 mm), sin importar cuántas etiquetas lleve. */
const A4_MM = { w: 210, h: 297 } as const;

export function previewSheets(
  template: SheetTemplate,
  size: LabelSize,
  pages: string[],
  title: string,
): { sheets: PreviewSheet[]; sheetMm: { w: number; h: number | null } } {
  if (template.size === "a4") {
    const n = perSheet(template.a4_por_hoja);
    const sheets: PreviewSheet[] = [];
    for (let from = 0; from < pages.length; from += n) {
      sheets.push({
        html: labelDocument(pages.slice(from, from + n), template, size, title),
        caption: `Hoja A4 ${sheets.length + 1} · ${n} por hoja`,
      });
    }
    return { sheets, sheetMm: { ...A4_MM } };
  }
  const total = pages.length;
  return {
    sheets: pages.map((page, i) => ({
      html: labelDocument([page], template, size, title),
      caption: total > 1 ? `Etiqueta ${i + 1}/${total}` : null,
    })),
    sheetMm: { w: size.w_mm, h: size.h_mm },
  };
}

/**
 * Leyenda del modal de impresión (mockup `renderPP`: `${i+1} de ${all.length}`): «i de N» contando las hojas de todos
 * los lotes de la pestaña, en orden, también con una sola hoja. Devuelve hojas nuevas; el documento de cada una no cambia.
 */
export function numberSheets(batches: PreviewSheet[][]): PreviewSheet[][] {
  const total = batches.reduce((n, sheets) => n + sheets.length, 0);
  let index = 0;
  return batches.map((sheets) => sheets.map((sheet) => ({ ...sheet, caption: `${++index} de ${total}` })));
}

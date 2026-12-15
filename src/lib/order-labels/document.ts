/**
 * FEAT-40 F2 — documento de impresión de las etiquetas (contratos §8). Módulo puro: arma texto, no toca el DOM.
 *
 * `LABEL_CSS` es el CSS de la etiqueta del mockup (`insumos/etique.html`, «LABEL (thermal, black & white, mm
 * units)»): mm, pt y em, blanco y negro, Arial. Lo usan igual el documento que va a la impresora y el medidor
 * de paginación (que mide con el mismo CSS), y el editor de F3 para la vista previa.
 *
 * `labelDocument` pone una etiqueta por página (`@page` del tamaño exacto, sin márgenes) o las reparte en hojas
 * A4 de 1, 2 o 4 por hoja. En pantalla no deja margen ni fondo alrededor: la vista previa escalada muestra
 * exactamente la hoja.
 */
import { escapePrintHtml } from "@/utils/receiptUnitCodes";
import type { LabelSize } from "./sizes";
import type { LabelTemplate } from "./types";

/**
 * Cambios respecto del mockup (el resto va literal):
 * - `.lbl` es `border-box` (su ancho en mm incluye el margen interno), imprime los colores tal cual
 *   (`print-color-adjust`) y parte las palabras largas sin espacios (`overflow-wrap`).
 * - El texto del código de barras usa Arial (el mockup pedía una fuente que no se carga).
 * - `.sr` es la línea de series/IMEI de cada producto.
 * - El Code128 se centra en su caja: su zona de silencio va dentro del `viewBox` del SVG.
 * - La hoja A4 es de 210 × 297 mm con 10 mm de margen y la celda se marca con un borde negro que no ocupa
 *   lugar (`outline`; un `border` agrandaba la celda y el gris no sale en una térmica).
 * - Reglas de documento: sin margen, una página por etiqueta y sin página en blanco al final.
 */
export const LABEL_CSS = [
  "html,body{margin:0;padding:0;background:#fff}",
  ".pg{break-after:page;page-break-after:always;overflow:hidden}",
  ".pg:last-child{break-after:auto;page-break-after:auto}",
  ".lbl{background:#fff;color:#000;font-family:Arial,Helvetica,sans-serif;overflow:hidden;display:flex;flex-direction:column;line-height:1.2;position:relative;box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact;overflow-wrap:anywhere}",
  ".lbl *{box-sizing:border-box}",
  ".lbl .b{padding:1.1mm 0;border-bottom:.25mm dashed #000}",
  ".lbl .b:last-child{border-bottom:0}",
  ".lbl .b.solid{border-bottom:.5mm solid #000}",
  ".lbl .cab{display:flex;align-items:center;gap:2.4mm}",
  ".lbl .lg{width:9mm;height:9mm;border-radius:1.6mm;border:.35mm solid #000;display:grid;place-items:center;font-weight:700;overflow:hidden;flex:none;font-size:.95em}",
  ".lbl img{max-width:100%;filter:grayscale(1)}",
  ".lbl .lg img{width:100%;height:100%;object-fit:contain;filter:grayscale(1) contrast(1.4)}",
  ".lbl .t1{font-weight:700;font-size:1.32em}",
  ".lbl .t2{font-size:.82em}",
  ".lbl .xs{font-size:.78em}",
  ".lbl .sr{font-size:.78em}",
  ".lbl .k{font-size:.72em;font-weight:700;letter-spacing:.25mm;text-transform:uppercase}",
  ".lbl .num{font-weight:700;font-size:1.75em;letter-spacing:-.1mm}",
  ".lbl .stt{display:inline-block;border:.3mm solid #000;border-radius:1mm;padding:.3mm 1.4mm;font-weight:700;font-size:.78em;margin-top:.8mm}",
  ".lbl .ident{display:flex;gap:2.6mm;align-items:center}",
  ".lbl .qr{flex:none}",
  ".lbl .qr svg{display:block}",
  ".lbl .bc svg{display:block;margin:0 auto;max-width:100%}",
  ".lbl .bc{text-align:center;margin-top:1.2mm}",
  ".lbl .bc .bt{font-family:Arial,Helvetica,sans-serif;font-size:.8em;margin-top:.3mm}",
  ".lbl .band{background:#000;color:#fff;border-radius:1.4mm;padding:1.6mm 2.4mm;display:flex;align-items:center;justify-content:space-between;gap:2mm;margin:.6mm 0}",
  ".lbl .band .a{font-size:1.6em;font-weight:700;white-space:nowrap}",
  ".lbl .band .l{font-weight:700;font-size:.84em;line-height:1.3}",
  ".lbl .band.paid{background:#fff;color:#000;border:.5mm solid #000}",
  ".lbl .two{display:flex;justify-content:space-between;gap:2mm}",
  ".lbl .two>div:last-child{text-align:right;flex:none;max-width:42%}",
  ".lbl .zchip{display:inline-block;border:.35mm solid #000;border-radius:1mm;padding:.2mm 1.4mm;font-weight:700}",
  ".lbl .it{display:flex;gap:1.8mm;padding:1mm 0;border-bottom:.2mm dashed #888;align-items:flex-start}",
  ".lbl .it:last-child{border-bottom:0}",
  ".lbl .ck{width:3mm;height:3mm;border:.3mm solid #000;border-radius:.4mm;flex:none;margin-top:.4mm}",
  ".lbl .q{font-weight:700;font-size:1.25em;width:5mm;text-align:center;flex:none;line-height:1}",
  ".lbl .q small{display:block;font-size:.5em;font-weight:400}",
  ".lbl .in{flex:1;min-width:0}",
  ".lbl .in b{font-size:.95em}",
  ".lbl .pr{font-weight:700;white-space:nowrap}",
  ".lbl .tl{display:flex;justify-content:space-between;font-size:.86em;padding:.2mm 0}",
  ".lbl .tl.big{font-weight:700;font-size:1.2em;padding-top:.8mm}",
  ".lbl .cf{padding:1mm 0;font-size:.9em}",
  ".lbl .cf.dest{background:#000;color:#fff;text-align:center;font-weight:700;border-radius:1mm;padding:1.2mm;letter-spacing:.2mm}",
  ".lbl .cf.box{border:.4mm solid #000;border-radius:1mm;padding:1mm 1.6mm;font-weight:700;text-align:center}",
  ".lbl .cont{text-align:center;font-weight:700;font-size:.82em;border:.3mm solid #000;border-radius:1mm;padding:.6mm;margin-top:auto}",
  ".lbl.desp .frame{border:.6mm solid #000;border-radius:3mm;padding:1.6mm 2.6mm;display:flex;flex-direction:column;height:100%}",
  ".lbl.desp .b{border-bottom:.35mm solid #000}",
  ".lbl.desp .frame>.b:last-child{margin-top:auto;border-top:.35mm solid #000}",
  ".lbl.desp .big{font-size:1.65em;font-weight:700;line-height:1.1}",
  ".lbl.desp .mid{font-size:1.2em;font-weight:700}",
  ".lbl.desp .grid2{display:grid;grid-template-columns:1fr 1fr}",
  ".lbl.desp .grid2>div+div{border-left:.35mm solid #000;padding-left:2mm}",
  ".lbl .ft{display:flex;justify-content:space-between;font-size:.74em;font-weight:700}",
  // Nombres, direcciones, SKU, IMEI y números sin espacios se parten dentro de la etiqueta, nunca la desbordan.
  ".lbl .big,.lbl .t2,.lbl .in,.lbl .sr,.lbl .bt{overflow-wrap:anywhere}",
  ".a4page{background:#fff;box-sizing:border-box;padding:10mm;width:210mm;height:297mm;display:grid;gap:0}",
  ".a4page .slot{outline:.2mm dashed #000;display:flex;align-items:flex-start;justify-content:flex-start}",
].join("\n");

type DocumentTemplate = Pick<LabelTemplate, "size" | "a4_por_hoja">;

const num = (n: number): string => String(Math.round(n * 100) / 100);

/** Solo existen 1, 2 y 4 por hoja; cualquier otro valor (dato corrupto) cuenta como 1, igual que en `sizes.ts`. */
const perSheet = (n: number): 1 | 2 | 4 => (n === 2 || n === 4 ? n : 1);

/** Hojas A4 de `n` celdas: 2 columnas si son 4 por hoja (si no, 1) y 1 fila si es 1 por hoja (si no, 2). */
function a4Sheets(labels: string[], n: 1 | 2 | 4): string[] {
  const cols = n === 4 ? 2 : 1;
  const rows = n === 1 ? 1 : 2;
  const style = `grid-template-columns:repeat(${cols},1fr);grid-template-rows:repeat(${rows},1fr)`;
  const sheets: string[] = [];
  for (let i = 0; i < labels.length; i += n) {
    const slots: string[] = [];
    for (let j = 0; j < n; j++) slots.push(`<div class="slot">${labels[i + j] ?? ""}</div>`);
    sheets.push(`<div class="pg a4page" style="${style}">${slots.join("")}</div>`);
  }
  return sheets;
}

/**
 * Documento HTML completo listo para imprimir. `size` es la medida de cada etiqueta (`labelSize(template, …)`,
 * nunca `template.size` a mano: una medida borrada ya se resolvió a 10 × 15).
 *
 * - Alto fijo (10 × 10, 10 × 15, medida propia): una página por etiqueta, del tamaño exacto.
 * - Alto automático (ticket): sin `size` en `@page`; el driver del rollo corta donde termina cada página.
 * - A4: hojas de 1, 2 o 4 etiquetas.
 */
export function labelDocument(labels: string[], template: DocumentTemplate, size: LabelSize, title: string): string {
  const isA4 = template.size === "a4";
  let pageRules: string;
  let body: string;
  if (isA4) {
    pageRules = "@page { size: A4; margin: 0; }";
    body = a4Sheets(labels, perSheet(template.a4_por_hoja)).join("");
  } else {
    pageRules = size.h_mm == null
      ? "@page { margin: 0; }"
      : `@page { size: ${num(size.w_mm)}mm ${num(size.h_mm)}mm; margin: 0; }\n.pg { width: ${num(size.w_mm)}mm; height: ${num(size.h_mm)}mm; }`;
    body = labels.map((label) => `<div class="pg">${label}</div>`).join("");
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapePrintHtml(title)}</title><style>${LABEL_CSS}\n${pageRules}</style></head><body>${body}</body></html>`;
}

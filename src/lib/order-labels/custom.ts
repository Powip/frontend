/**
 * FEAT-40 F2 — campos propios de la plantilla (contratos §1 y §4). Módulo puro: texto libre con variables
 * `{clave}`, datos del pedido e imágenes, ya como HTML. Un campo mal armado (por una config desfasada o
 * escrita a mano) se salta: nunca rompe la etiqueta. Todo texto del usuario o del pedido pasa por
 * `escapePrintHtml`, también en los atributos; `style` y `align` solo dejan pasar valores de una lista.
 */
import { escapePrintHtml } from "@/utils/receiptUnitCodes";
import type { LabelRenderOrder } from "./enrich";
import { DATA_FIELD_KEYS, DATA_FIELD_NAMES, dataFieldValue } from "./dataFields";
import { hasText, isSafeImageUrl } from "./format";
import type { CustomField, DataFieldKey, LabelTemplate } from "./types";

const DATA_KEYS: ReadonlySet<string> = new Set(DATA_FIELD_KEYS);
const isDataKey = (key: unknown): key is DataFieldKey => typeof key === "string" && DATA_KEYS.has(key);

/** Alto fijo de la imagen (8 / 14 / 22 mm): no depende de que ya haya cargado, así la medición de la etiqueta es estable. Sin tamaño o con uno raro, el mediano. */
const imageHeightMm = (size: unknown): number => (size === "s" ? 8 : size === "l" ? 22 : 14);

/**
 * Texto con variables `{clave}` → HTML escapado. Primero se escapa el texto y después se reemplazan las
 * variables (con su valor también escapado); una `{clave}` que no es un dato del pedido queda tal cual.
 */
export function fillVariables(text: string, order: LabelRenderOrder): string {
  return escapePrintHtml(text).replace(/\{(\w+)\}/g, (match, key: string) =>
    isDataKey(key) ? escapePrintHtml(dataFieldValue(key, order)) : match);
}

/**
 * `cod` pide algo por cobrar; `paid`, que no quede nada; sin condición vale «todos»; una que no se conoce no se imprime.
 * Exportada para que el editor (F4) diga con la misma regla si un campo se imprime en el pedido de ejemplo.
 */
export function passesCondition(field: CustomField, order: LabelRenderOrder): boolean {
  const porCobrar = Math.max(0, order.montos.por_cobrar);
  switch (field.cond) {
    case undefined:
    case "all": return true;
    case "cod": return porCobrar > 0;
    case "paid": return porCobrar <= 0;
    default: return false;
  }
}

/** `box` o `dest`; todo lo demás es el estilo normal. */
const styleOf = (field: CustomField): "" | "box" | "dest" => (field.style === "box" || field.style === "dest" ? field.style : "");

/** Recuadro y destacado siempre centrados; el normal, a la izquierda solo si se pidió (lo demás es centro). */
const alignOf = (field: CustomField, style: "" | "box" | "dest"): "left" | "center" =>
  style === "" && field.align === "left" ? "left" : "center";

/** `<div class="cf [box|dest]" style="text-align:…">contenido</div>` (el contenido ya viene escapado). */
function box(field: CustomField, inner: string): string {
  const style = styleOf(field);
  return `<div class="${style === "" ? "cf" : `cf ${style}`}" style="text-align:${alignOf(field, style)}">${inner}</div>`;
}

function textField(field: CustomField, order: LabelRenderOrder, hideEmpty: boolean): string {
  if (typeof field.text !== "string" || !hasText(field.text)) return "";
  const html = fillVariables(field.text, order);
  // Un texto hecho solo de variables sin valor no deja un recuadro o una franja negra vacíos.
  if (hideEmpty && !hasText(html)) return "";
  return box(field, html);
}

function dataField(field: CustomField, order: LabelRenderOrder, hideEmpty: boolean): string {
  if (!isDataKey(field.field)) return "";
  const value = dataFieldValue(field.field, order);
  if (value === "" && hideEmpty) return "";
  const title = (typeof field.label === "string" ? field.label : DATA_FIELD_NAMES[field.field]).trim();
  return box(field, `${title ? `${escapePrintHtml(title)}: ` : ""}<b>${escapePrintHtml(value === "" ? "—" : value)}</b>`);
}

function imageField(field: CustomField): string {
  const url = typeof field.img_url === "string" ? field.img_url.trim() : "";
  if (!isSafeImageUrl(url)) return "";
  return `<div class="cf" style="text-align:${alignOf(field, "")}"><img src="${escapePrintHtml(url)}" alt="" style="height:${imageHeightMm(field.img_size)}mm;max-width:100%;object-fit:contain;filter:grayscale(1) contrast(1.3)"></div>`;
}

/**
 * Los campos propios de la plantilla, en su orden, para el pedido. Respeta la condición de cada campo
 * (`cod` / `paid`) y «ocultar vacíos» (`opts.hideEmpty`).
 */
export function customFieldsHtml(template: LabelTemplate, order: LabelRenderOrder): string {
  const fields = template.config?.custom;
  if (!Array.isArray(fields)) return "";
  const hideEmpty = template.config.opts?.hideEmpty === true;
  return fields
    .map((field: CustomField | null | undefined) => {
      if (field == null || typeof field !== "object" || !passesCondition(field, order)) return "";
      switch (field.type) {
        case "text": return textField(field, order, hideEmpty);
        case "data": return dataField(field, order, hideEmpty);
        case "img": return imageField(field);
        default: return "";
      }
    })
    .join("");
}

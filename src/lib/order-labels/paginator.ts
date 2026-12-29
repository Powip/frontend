/**
 * FEAT-40 F2 — paginador de la etiqueta de picking (contratos §8, doc §7.8 «nunca cortar una etiqueta a la
 * mitad»). Módulo puro: no toca el DOM; mide con el `Measurer` que recibe (en la app, el iframe de `measure.ts`).
 * Todo el HTML sale de `renderLabel` (ya escapado): el paginador solo elige qué parte del pedido va en cada una.
 *
 * - Despacho no se pagina: una sola etiqueta, marcada `overflow` si no entra (el editor avisa «no entra»).
 * - Papel sin alto (ticket 80 mm o medida propia sin alto): una sola etiqueta y no se mide.
 * - Picking se mide siempre una vez entero (plan F2, decisión 1); si no entra, se prueba con 2, 3… hasta
 *   `MAX_PAGES` etiquetas: cada una menos la última se llena con la mayor cantidad de productos que entra
 *   (búsqueda binaria) y la última lleva el resto con los totales, la nota y los campos propios.
 * - Si no hay reparto que entre, devuelve la etiqueta entera (todos los productos) marcada `overflow`: nunca
 *   se pierde un producto ni se reparte a medias, y el bucle siempre termina (a lo sumo `MAX_PAGES` intentos).
 */
import type { LabelRenderOrder } from "./enrich";
import { fullPart, renderLabel } from "./renderer";
import type { LabelSize } from "./sizes";
import type { LabelTemplate, LabelTipo } from "./types";

export interface Measurer { overflows(labelHtml: string): boolean }
export interface PaginatedLabel { pages: string[]; overflow: boolean }

/** Más etiquetas que estas por pedido no se imprimen: el pedido sale como «no entra» (doc §7.8). El modal de F5 la usa en su aviso. */
export const MAX_PAGES = 6;

/**
 * Reparte el pedido en `pages` etiquetas, o devuelve `"more"` si así la última no entra (hay que probar con
 * más). Las que no son la última se llenan con el mayor `to` (entre `from` y el total) cuya etiqueta no
 * desborda; la búsqueda da por bueno `to = from` sin medirlo. Si queda ahí (no entra ni un producto más) se
 * mide esa etiqueta sin productos: si igual desborda (la etiqueta 1 con sus datos, o una continuación),
 * ninguna cantidad de etiquetas lo arregla y devuelve `"never"`.
 */
function split(render: (from: number, to: number, page: number, last: boolean) => string, n: number, pages: number, measurer: Measurer): string[] | "more" | "never" {
  const out: string[] = [];
  let from = 0;
  for (let page = 1; page <= pages; page++) {
    if (page === pages) {
      const html = render(from, n, page, true);
      if (measurer.overflows(html)) return "more";
      out.push(html);
      break;
    }
    let lo = from;
    let hi = n;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (measurer.overflows(render(from, mid, page, false))) hi = mid - 1;
      else lo = mid;
    }
    const html = render(from, lo, page, false);
    // Sin ningún producto la búsqueda no midió la etiqueta: si desborda, se cortaría en silencio.
    if (lo === from && measurer.overflows(html)) return "never";
    out.push(html);
    from = lo;
  }
  return out;
}

/**
 * Etiquetas de un pedido para su papel (`size`, de `labelSize`). Picking puede salir en 1/N, 2/N…; despacho
 * siempre en una. `overflow`: el contenido no entra en el papel (la UI avisa; se imprime la etiqueta entera).
 */
export function paginateLabel(tipo: LabelTipo, template: LabelTemplate, order: LabelRenderOrder, size: LabelSize, measurer: Measurer): PaginatedLabel {
  const full = renderLabel(tipo, template, order, size, fullPart(order));
  if (size.h_mm == null) return { pages: [full], overflow: false }; // como renderer y documento: sin alto = automático
  if (tipo === "despacho") return { pages: [full], overflow: measurer.overflows(full) };
  if (!measurer.overflows(full)) return { pages: [full], overflow: false };

  const n = order.items.length;
  for (let pages = 2; pages <= MAX_PAGES; pages++) {
    const render = (from: number, to: number, page: number, last: boolean) =>
      renderLabel("picking", template, order, size, { from, to, page, pages, last });
    const result = split(render, n, pages, measurer);
    if (result === "never") break;
    if (result !== "more") return { pages: result, overflow: false };
  }
  return { pages: [full], overflow: true };
}

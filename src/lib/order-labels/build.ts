/**
 * FEAT-40 F2 — armado de un lote de etiquetas por papel (contratos §8, doc §10.3). Une resolución, tamaño y
 * paginador. Vive junto a `measure.ts` y `print.ts` porque cede el hilo con `requestAnimationFrame`.
 *
 * - Cada pedido usa la plantilla que le toca (`resolveTemplate`) y va a UN solo grupo: el de su papel efectivo.
 *   Una medida propia borrada cuenta como 10 × 15 y cae en ese grupo (`effectiveSize`), nunca en uno aparte.
 * - Los grupos salen en el orden en que aparece su primer pedido; dentro de cada grupo, los pedidos siguen el orden
 *   de entrada (el de la pantalla). `group.template` es la primera plantilla del grupo: todas comparten papel.
 * - Un pedido que no entra en su papel (`overflow` del paginador) se queda en su grupo con su etiqueta entera y se
 *   suma a `overflowOrderIds`: quien llama decide qué avisar, pero no se pierde en silencio.
 * - El medidor lo trae quien llama (uno por corrida): acá no se crea ni se desecha.
 * - Cada 20 pedidos (menos tras el último) avisa `onProgress(hechos, total)` y cede el hilo, para que la pantalla
 *   siga respondiendo en lotes grandes; al final avisa `onProgress(total, total)`.
 */
import type { LabelRenderOrder } from "./enrich";
import { paginateLabel, type Measurer } from "./paginator";
import { resolveTemplate } from "./resolve";
import { effectiveSize, labelSize, sizeGroupKey, sizeLabel, type LabelSize } from "./sizes";
import type { LabelTemplate, LabelTemplatesResponse, LabelTipo } from "./types";

/**
 * Un grupo del lote: las etiquetas de un mismo papel. Imprimir y titular con `size` / `name`; `template.size` puede
 * ser el uuid de una medida borrada (ese grupo se imprime en 10 × 15).
 */
export interface BuiltLabelGroup {
  key: string;
  name: string;
  template: LabelTemplate;
  size: LabelSize;
  labels: string[];
  orderIds: string[];
  overflowOrderIds: string[];
}

/** Cada cuántos pedidos se cede el hilo. */
const BATCH = 20;

/** Cede el hilo al navegador: el siguiente cuadro, o un `setTimeout(0)` donde no hay `requestAnimationFrame`. */
function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 0);
  });
}

export async function buildLabelGroups(
  tipo: LabelTipo,
  orders: LabelRenderOrder[],
  data: LabelTemplatesResponse,
  measurer: Measurer,
  onProgress?: (done: number, total: number) => void,
): Promise<BuiltLabelGroup[]> {
  const groups = new Map<string, BuiltLabelGroup>();
  const total = orders.length;

  for (let i = 0; i < total; i++) {
    const order = orders[i];
    const template = resolveTemplate(tipo, order, data);
    // El grupo se saca del papel EFECTIVO: una medida borrada ya es 10x15 acá, no un grupo con su uuid.
    const key = sizeGroupKey({ size: effectiveSize(template.size, data.paper_sizes), a4_por_hoja: template.a4_por_hoja });

    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        name: sizeLabel(template, data.paper_sizes),
        template,
        size: labelSize(template, data.paper_sizes),
        labels: [],
        orderIds: [],
        overflowOrderIds: [],
      };
      groups.set(key, group);
    }

    const { pages, overflow } = paginateLabel(tipo, template, order, group.size, measurer);
    group.labels.push(...pages);
    group.orderIds.push(order.id);
    if (overflow) group.overflowOrderIds.push(order.id);

    const done = i + 1;
    if (done % BATCH === 0 && done < total) {
      onProgress?.(done, total);
      await yieldToBrowser();
    }
  }

  onProgress?.(total, total);
  return Array.from(groups.values());
}

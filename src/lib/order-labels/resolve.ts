/**
 * FEAT-40 F2 — qué plantilla usa cada pedido (contratos §8). Módulo puro.
 *
 * - Picking: una sola plantilla para todos los pedidos.
 * - Despacho: la variante del courier del pedido o, si no hay, la General. La General que trae
 *   `LabelTemplatesResponse` ya es el default de POWIP cuando la empresa no guardó nada (§6.1).
 *
 * Una variante solo vale si su courier está entre los ACTIVOS de la respuesta: el servidor ya
 * lista solo variantes de couriers activos, pero acá no se confía en eso (un courier
 * desactivado vuelve a la General).
 */
import { normalizeCourierKey } from "@/utils/courierKey";
import type { LabelOrder, LabelTemplate, LabelTemplatesResponse, LabelTipo } from "./types";

/** Los ids (uuid) se comparan sin distinguir mayúsculas ni espacios en los bordes; vacío = sin id. También lo usan el modal y la carga de F5. */
export const idKey = (id: string | null | undefined): string => (id ?? "").trim().toLowerCase();

export function resolveTemplate(
  tipo: LabelTipo,
  order: Pick<LabelOrder, "courier_id" | "courier">,
  data: LabelTemplatesResponse,
): LabelTemplate {
  if (tipo === "picking") return data.picking;

  const { general, variants } = data.despacho;
  const activeIds = new Set(data.couriers.map((c) => idKey(c.id)).filter(Boolean));

  const courierKey = courierIdOf(order, data);
  if (!courierKey || !activeIds.has(courierKey)) return general;
  return variants.find((v) => idKey(v.courier_id) === courierKey) ?? general;
}

/**
 * El courier (id normalizado) al que pertenece el pedido. Con `courier_id` se usa solo ese id,
 * sin probar el nombre. Sin él, el nombre normalizado (`normalizeCourierKey`, la misma regla que
 * ms-ventas) tiene que coincidir con exactamente un courier activo; con cero o con varios, null.
 */
function courierIdOf(order: Pick<LabelOrder, "courier_id" | "courier">, data: LabelTemplatesResponse): string | null {
  const byId = idKey(order.courier_id);
  if (byId) return byId;

  const nameKey = normalizeCourierKey(order.courier);
  if (!nameKey) return null;
  const matches = new Set(
    data.couriers.filter((c) => normalizeCourierKey(c.name) === nameKey).map((c) => idKey(c.id)).filter(Boolean),
  );
  return matches.size === 1 ? Array.from(matches)[0] : null;
}

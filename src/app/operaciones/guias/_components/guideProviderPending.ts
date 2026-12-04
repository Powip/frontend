import { isAliclikCourier, isEvaCourier, isOlvaCourier, isShalomCourier } from "@/utils/courierNormalizer";
import { getOlvaBulkEligibleOrderIds, isOlvaBulkEligibleOrder } from "@/components/olva/send-to-olva/utils/olva-bulk-eligibility";

/**
 * FEAT-39 T6 (6.10) — pedidos de una guía que faltan registrar en el courier integrado. Es la regla de los botones
 * «Registrar en … (N)» de «Gestionar» (GuideDetailsModal), sacada acá para que la fila de Guías activas y los KPIs
 * cuenten lo mismo.
 */

export type GuideProvider = "SHALOM" | "OLVA" | "EVA" | "ALICLIK";

interface ProviderOrder {
  status?: string | null;
  shalomStatus?: string | null;
  evaStatus?: string | null;
  aliclikDispatchStatus?: string | null;
  externalTrackingNumber?: string | null;
  external_tracking_number?: string | null;
}

interface ProviderGuide {
  status: string;
  courierName?: string | null;
  orderIds?: readonly string[];
}

/** Falta registrarlo en Shalom: sin estado de Shalom o con el registro FALLIDO (botón de «Gestionar»). */
export const needsShalom = (order: { shalomStatus?: string | null }): boolean =>
  !order.shalomStatus || order.shalomStatus === "FALLIDO";

/** Pedidos sin registrar o fallidos en Shalom, sin mirar su estado: el botón de «Gestionar» (selección manual). */
export function shalomPendingOrders<T extends { shalomStatus?: string | null }>(orders: readonly T[]): T[] {
  return orders.filter(needsShalom);
}

/**
 * El pedido está preparado y todavía no salió: los mismos estados que el registro masivo de Olva (sin mirar su guía de
 * Olva). Una guía queda APROBADA después de entregarse: sin esto, un pedido ENTREGADO sin estado del courier (registrado
 * fuera de Powip) contaría como «sin registrar» y el atajo lo registraría (y pagaría) de nuevo.
 */
export const isProviderSendableOrder = (order: { status?: string | null }): boolean =>
  isOlvaBulkEligibleOrder({ status: order.status });

/**
 * Lo que cuentan el KPI, el «Registrar en Shalom (N)» de la fila y su preselección en «Gestionar»: sin registrar o
 * fallido y en un estado enviable.
 */
export function shalomRegistrableOrders<T extends { status?: string | null; shalomStatus?: string | null }>(orders: readonly T[]): T[] {
  return orders.filter((order) => needsShalom(order) && isProviderSendableOrder(order));
}

export function guideProvider(courierName: string | null | undefined): GuideProvider | null {
  if (isShalomCourier(courierName)) return "SHALOM";
  if (isOlvaCourier(courierName)) return "OLVA";
  if (isEvaCourier(courierName)) return "EVA";
  if (isAliclikCourier(courierName)) return "ALICLIK";
  return null;
}

/**
 * Cuántos pedidos de una guía APROBADA faltan registrar en su courier integrado (y todavía no salieron). Un pedido que
 * no está en la lista cargada no se cuenta (no se sabe si falta): el número exacto se ve en «Gestionar».
 */
export function guideProviderPending(
  guide: ProviderGuide,
  ordersById: ReadonlyMap<string, ProviderOrder>,
): { provider: GuideProvider | null; pending: number } {
  const provider = guideProvider(guide.courierName);
  if (!provider || guide.status !== "APROBADA") return { provider, pending: 0 };
  // Olva: la misma regla que «Registrar en Olva (N)» de la lista (registro masivo, FEAT-35); el id no se usa.
  if (provider === "OLVA") return { provider, pending: getOlvaBulkEligibleOrderIds({ ...guide, id: "" }, ordersById).length };
  const orders = (guide.orderIds ?? []).flatMap((id) => {
    const order = ordersById.get(id);
    return order ? [order] : [];
  });
  const pending =
    provider === "SHALOM"
      ? shalomRegistrableOrders(orders).length
      : provider === "EVA"
        ? orders.filter((o) => !o.evaStatus && isProviderSendableOrder(o)).length
        : orders.filter((o) => !o.aliclikDispatchStatus && isProviderSendableOrder(o)).length;
  return { provider, pending };
}

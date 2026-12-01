import { isOlvaCourier } from "@/utils/courierNormalizer";

/**
 * Statuses of an order that is prepared and has not left yet. An approved Olva guide stays
 * APROBADA after its orders are dispatched or delivered, and the backend accepts an ENTREGADO
 * order: without this, choosing an old guide would register (and pay for) a real shipment again.
 */
const SENDABLE_STATUSES: readonly string[] = [
  "PREPARADO",
  "LLAMADO",
  "ASIGNADO_A_GUIA",
  "EN_ENVIO",
];

interface EligibleOrder {
  status?: string | null;
  externalTrackingNumber?: string | null;
  external_tracking_number?: string | null;
}

interface EligibleGuide {
  id: string;
  status: string;
  courierName?: string | null;
  orderIds?: readonly string[];
}

/** The order is on its way to the courier and has no courier guide yet. */
export function isOlvaBulkEligibleOrder(order: EligibleOrder): boolean {
  const tracking = order.externalTrackingNumber || order.external_tracking_number;

  return SENDABLE_STATUSES.includes(order.status ?? "") && !tracking?.trim();
}

/** The orders of a guide that can go in a bulk registration; none unless it is an approved Olva guide. */
export function getOlvaBulkEligibleOrderIds(
  guide: EligibleGuide,
  ordersById: ReadonlyMap<string, EligibleOrder>,
): string[] {
  if (guide.status !== "APROBADA" || !isOlvaCourier(guide.courierName)) return [];

  return (guide.orderIds ?? []).filter((id) => {
    const order = ordersById.get(id);

    return order !== undefined && isOlvaBulkEligibleOrder(order);
  });
}

/** Order id -> the guide it is sent with. An order that is in two guides goes once, with the first. */
export function toOlvaBulkGuideByOrder(
  guides: readonly Pick<EligibleGuide, "id" | "orderIds">[],
): Map<string, string> {
  const byOrder = new Map<string, string>();

  for (const guide of guides) {
    for (const orderId of guide.orderIds ?? []) {
      if (!byOrder.has(orderId)) byOrder.set(orderId, guide.id);
    }
  }

  return byOrder;
}

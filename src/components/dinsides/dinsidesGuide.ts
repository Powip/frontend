import type { DinsidesDraft } from "@/app/configuracion/integraciones/dinsides/_components/DinsidesShipmentForm";
import { pendingAmount } from "@/components/mercourier/mercourierGuide";
import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import type {
  DinsidesDistrict,
  DinsidesPullItem,
  DinsidesShipmentRow,
} from "@/services/dinsidesService";

/** Envíos de Dinsides de una guía: una sola consulta por guía, compartida por todas sus filas. */
export const dinsidesGuideShipmentsKey = (orderIds: string[]) => [
  "dinsides",
  "guide-shipments",
  [...orderIds].sort().join(","),
];

const plain = (value: string | null | undefined) =>
  (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

/** Distrito del cliente tal como lo nombra Dinsides (sin tildes ni mayúsculas), o "" si no está en su lista. */
export function matchDinsidesDistrict(
  districts: DinsidesDistrict[],
  district: string | null | undefined,
): string {
  const wanted = plain(district);
  if (!wanted) return "";
  return districts.find((item) => plain(item.name) === wanted)?.name ?? "";
}

/** Celular de 9 dígitos: quita espacios, «+51» y otros signos. */
export function dinsidesPhone(phone: string | null | undefined): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length > 9 && digits.startsWith("51") ? digits.slice(-9) : digits;
}

/**
 * Datos del envío a partir de la venta. Si a la venta le falta pagar algo, Dinsides lo cobra en efectivo al entregar
 * (la tienda puede cambiarlo); si está pagada, no cobra.
 */
export function buildDinsidesDraft(
  order: OrderDetail,
  districts: DinsidesDistrict[],
): DinsidesDraft {
  const pending = pendingAmount(order);
  return {
    orderId: order.id,
    referenciaExterna: order.orderNumber,
    nombre: order.customer?.fullName?.trim() ?? "",
    telefono: dinsidesPhone(order.customer?.phoneNumber),
    documento: order.customer?.dni?.trim() ?? "",
    linea: order.customer?.address?.trim() ?? "",
    distrito: matchDinsidesDistrict(districts, order.customer?.district),
    ...(pending !== null && pending > 0 ? { montoCobro: pending } : {}),
  };
}

/** Envío vigente de cada venta (el anulado solo se muestra si no hay otro). */
export function shipmentsByOrder(rows: DinsidesShipmentRow[]): Map<string, DinsidesShipmentRow> {
  const byOrder = new Map<string, DinsidesShipmentRow>();
  for (const row of rows) {
    if (!row.orderId) continue;
    const current = byOrder.get(row.orderId);
    if (!current || (current.status === "anulado" && row.status !== "anulado"))
      byOrder.set(row.orderId, row);
  }
  return byOrder;
}

/**
 * Ventas de la guía que todavía se pueden registrar en Dinsides: sin envío o con el último anulado.
 * `null` = aún no se sabe (la lista de Dinsides no llegó).
 */
export function registrableOrderIds(
  orderIds: string[],
  shipments: Map<string, DinsidesShipmentRow> | undefined,
): string[] | null {
  if (!shipments) return null;
  return orderIds.filter((orderId) => {
    const row = shipments.get(orderId);
    return !row || row.status === "anulado";
  });
}

/** Aviso corto de «Traer de Dinsides»: qué se enlazó o actualizó y qué quedó sin envío o por revisar. */
export function pullSummary(items: DinsidesPullItem[]): {
  tone: "success" | "info" | "warning";
  text: string;
} {
  const count = (outcome: DinsidesPullItem["outcome"]) =>
    items.filter((i) => i.outcome === outcome).length;
  const linked = count("enlazado");
  const updated = count("actualizado");
  const missing = count("sin_envio");
  const review =
    count("ambiguo") + count("ya_enlazado") + count("otro_numero") + count("venta_no_disponible");
  const quoted = items.filter((i) => i.costSource === "cotizado").length;
  const parts: string[] = [];
  if (linked) parts.push(`${linked} ${linked === 1 ? "envío enlazado" : "envíos enlazados"}`);
  if (updated) parts.push(`${updated} al día`);
  if (quoted)
    parts.push(`${quoted} con costo cotizado (Dinsides no da el precio de los envíos del portal)`);
  if (missing) parts.push(`${missing} sin envío en Dinsides con ese número de venta`);
  if (review)
    parts.push(
      `${review} por revisar a mano (varios envíos, ya enlazado a otra venta, otra guía o venta no disponible)`,
    );
  const text = parts.join(" · ") || "Sin cambios.";
  if (review) return { tone: "warning", text };
  return { tone: linked + updated > 0 ? "success" : "info", text };
}

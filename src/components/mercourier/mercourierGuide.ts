import { isChosicaName } from "@/features/shipping/district-names";
import { indicacionRecojo, recojoDe } from "@/components/guides-v23/cambios";
import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import { orderFinancialState, receiptFinancialState } from "@/utils/orderState";
import type {
  MercourierCatalog,
  MercourierPaymentMode,
  MercourierShipmentInput,
  MercourierShipmentRow,
} from "@/services/mercourierService";

/** Lista de pedidos de MERCourier de una guía: una sola consulta por guía, compartida por todas sus filas. */
export const mercourierGuideShipmentsKey = (orderIds: string[]) => ["mercourier", "guide-shipments", [...orderIds].sort().join(",")];

const plain = (value: string | null | undefined) =>
  (value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

/** Distrito del cliente tal como lo nombra el catálogo de MERCourier (sin tildes ni mayúsculas), o "" si no llega. */
export function matchMercourierDistrict(catalog: MercourierCatalog | null | undefined, district: string | null | undefined): string {
  const wanted = plain(district);
  if (!wanted || !catalog) return "";
  const exact = catalog.districts.find((item) => plain(item.name) === wanted);
  // Lurigancho y Chosica son el mismo distrito: vale el nombre que use MERCourier.
  const found = exact ?? (isChosicaName(district) ? catalog.districts.find((item) => isChosicaName(item.name)) : undefined);
  return found?.name ?? "";
}

/** Celular de 9 dígitos: quita espacios, «+51» y otros signos. */
export function mercourierPhone(phone: string | null | undefined): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length > 9 && digits.startsWith("51") ? digits.slice(-9) : digits;
}

/** Lo que falta cobrar de la venta: el mismo cálculo que muestra la guía («Pendiente»). `null` = no se sabe. */
export function pendingAmount(order: OrderDetail): number | null {
  const financial = order.totals
    ? receiptFinancialState({ totals: order.totals, payments: order.payments })
    : orderFinancialState(order);
  const pending = Number(financial.pendingAmount);
  return Number.isFinite(pending) ? Math.max(0, Math.round(pending * 100) / 100) : null;
}

const LIMA_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit" });

/** Día (`AAAA-MM-DD`) de un instante en la hora de Perú, o "" si no hay fecha válida. */
export function limaDay(value: Date | string | null | undefined): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : LIMA_DAY.format(date);
}

export const PAST_DELIVERY_DATE = "La fecha de entrega no puede ser anterior a hoy.";

export const isPastDeliveryDate = (day: string, now = new Date()): boolean => day !== "" && day < limaDay(now);

export interface MercourierDraft {
  /** `AAAA-MM-DD`; vacío = la programa MERCourier. */
  scheduledDeliveryDate: string;
  recipientName: string;
  recipientPhone: string;
  recipientAddress: string;
  recipientDistrict: string;
  serviceType: string;
  paymentMode: MercourierPaymentMode;
  operationAmount: string;
  packageNotes: string;
}

/**
 * Datos del pedido de MERCourier a partir de la venta. Criterio conservador: si a la venta le falta pagar algo,
 * MERCourier lo cobra en efectivo al entregar (la tienda puede cambiarlo a Yape/Plin o POS); si está pagada, no cobra.
 * Si no se sabe cuánto falta, queda en efectivo sin monto: la tienda debe escribirlo antes de registrar.
 * La fecha de entrega sale de la venta programada, salvo que ese día ya haya pasado.
 */
export function buildMercourierDraft(order: OrderDetail, catalog: MercourierCatalog | null | undefined, now = new Date()): MercourierDraft {
  const pending = pendingAmount(order);
  const services = catalog?.services.map((service) => service.value) ?? [];
  const scheduled = limaDay(order.callbackAt);
  return {
    scheduledDeliveryDate: isPastDeliveryDate(scheduled, now) ? "" : scheduled,
    recipientName: order.customer?.fullName?.trim() ?? "",
    recipientPhone: mercourierPhone(order.customer?.phoneNumber),
    recipientAddress: order.customer?.address?.trim() ?? "",
    recipientDistrict: matchMercourierDistrict(catalog, order.customer?.district),
    serviceType: services.includes("normal") ? "normal" : (services[0] ?? "normal"),
    paymentMode: pending === 0 ? "NO_COBRAR" : "EFECTIVO",
    operationAmount: pending !== null && pending > 0 ? pending.toFixed(2) : "",
    packageNotes: indicacionRecojo(order.cambios, 500),
  };
}

export function toMercourierInput(order: OrderDetail, draft: MercourierDraft): MercourierShipmentInput {
  const charges = draft.paymentMode !== "NO_COBRAR";
  return {
    recipientName: draft.recipientName.trim(),
    recipientPhone: draft.recipientPhone.trim(),
    recipientAddress: draft.recipientAddress.trim(),
    recipientDistrict: draft.recipientDistrict,
    serviceType: draft.serviceType,
    paymentMode: draft.paymentMode,
    ...(charges ? { operationAmount: Number(draft.operationAmount) } : {}),
    externalReference: order.orderNumber,
    ...(draft.packageNotes.trim() ? { packageNotes: draft.packageNotes.trim() } : {}),
    ...(draft.scheduledDeliveryDate ? { scheduledDeliveryDate: draft.scheduledDeliveryDate } : {}),
    ...(recojoDe(order.cambios)?.entrega.length ? { isExchange: true } : {}),
    orderId: order.id,
  };
}

/** Qué falta para poder registrar, en palabras simples. `null` = listo. */
export function draftProblem(draft: MercourierDraft, now = new Date()): string | null {
  if (!draft.recipientName.trim()) return "Falta el nombre de quien recibe.";
  if (!/^9\d{8}$/.test(draft.recipientPhone.trim())) return "El celular debe tener 9 dígitos y empezar con 9.";
  if (!draft.recipientAddress.trim()) return "Falta la dirección.";
  if (!draft.recipientDistrict) return "Elige el distrito de entrega.";
  if (draft.paymentMode !== "NO_COBRAR" && !(Number(draft.operationAmount) > 0)) return "Escribe cuánto debe cobrar MERCourier.";
  if (isPastDeliveryDate(draft.scheduledDeliveryDate, now)) return PAST_DELIVERY_DATE;
  return null;
}

/** Pedido vigente de cada venta (el anulado solo se muestra si no hay otro). */
export function shipmentsByOrder(rows: MercourierShipmentRow[]): Map<string, MercourierShipmentRow> {
  const byOrder = new Map<string, MercourierShipmentRow>();
  for (const row of rows) {
    if (!row.orderId) continue;
    const current = byOrder.get(row.orderId);
    if (!current || (current.status === "ANULADO" && row.status !== "ANULADO")) byOrder.set(row.orderId, row);
  }
  return byOrder;
}

/**
 * Ventas de la guía que todavía se pueden registrar en MERCourier: sin pedido o con el último anulado.
 * Las que tienen un pedido vigente (pendiente, en camino o entregado) no cuentan: registrarlas sería un envío duplicado.
 * `null` = aún no se sabe (la lista de MERCourier no llegó).
 */
export function registrableOrderIds(
  orderIds: string[],
  shipments: Map<string, MercourierShipmentRow> | undefined,
): string[] | null {
  if (!shipments) return null;
  return orderIds.filter((orderId) => {
    const row = shipments.get(orderId);
    return !row || row.status === "ANULADO";
  });
}

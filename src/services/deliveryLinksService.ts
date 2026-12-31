import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";

// Módulo Repartidor (item 140), parte 1: links temporales del repartidor creados desde una guía.
// API de ms-ventas: /delivery-links. El token del link solo vuelve en la respuesta de crear y en el detalle.

export type DeliveryLinkStatus = "ACTIVE" | "CLOSED" | "CANCELLED" | "EXPIRED";
export type DeliveryLinkValidity = "TODAY" | "48H";

export interface DeliveryLinkConfig {
  showCollectAmount: boolean;
  showDni: boolean;
  allowVoucher: boolean;
  allowCash: boolean;
  requireDeliveryPhoto: boolean;
  /**
   * Elegido al generar el link: ¿el repartidor pide el código del cliente / toma la foto de la entrega?
   * Sin valor = vale el ajuste de la empresa (Entregas por validar > Códigos de entrega).
   */
  requireCode?: boolean;
  requirePhoto?: boolean;
}

export const DEFAULT_DELIVERY_LINK_CONFIG: DeliveryLinkConfig = {
  showCollectAmount: true,
  showDni: true,
  allowVoucher: true,
  allowCash: true,
  requireDeliveryPhoto: false,
};

export interface DeliveryLinkSummary {
  id: string;
  label: string;
  guideId: string | null;
  guideNumber: string | null;
  driverName: string;
  driverPhone: string | null;
  courierName: string;
  status: DeliveryLinkStatus;
  validity: DeliveryLinkValidity;
  expiresAt: string;
  config: DeliveryLinkConfig;
  openCount: number;
  lastOpenedAt: string | null;
  createdAt: string;
  createdByEmail: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  counts: { orders: number; delivered: number; failed: number; pending: number };
}

export interface DeliveryLinkKpis {
  activeLinks: number;
  ordersInRoute: number;
  deliveredToday: number;
  failedToday: number;
}

export type DeliveryFailureReason =
  | "NO_CONTESTA"
  | "DIRECCION_ERRADA"
  | "RECHAZO"
  | "REPROGRAMAR"
  | "OTRO"
  // Entrega validada: la tienda marcó la entrega «No conforme» y el pedido se reabrió.
  | "STORE_REJECTED";

/** Foto que subió el repartidor desde su link; la URL firmada dura 10 minutos (null si el storage falló). */
export interface DeliveryLinkPhoto {
  type: "DELIVERY" | "DELIVERY_FAILED";
  url: string | null;
  createdAt: string;
}

export interface DeliveryLinkOrderRow {
  orderId: string;
  orderNumber: string;
  /** Estado dentro del link: ASSIGNED, DELIVERED, FAILED, REASSIGNED o REMOVED. */
  status: string;
  orderStatus: string;
  deliveredAt?: string | null;
  deliveredVia?: string | null;
  failedAt?: string | null;
  failureReason?: DeliveryFailureReason | null;
  failureNote?: string | null;
  photos?: DeliveryLinkPhoto[];
  customerName?: string;
  address?: string | null;
  dni?: string | null;
  grandTotal?: number;
  /** Adelanto ya pagado (en línea o validado). */
  advance?: number;
  /** Lo que falta cobrar y el repartidor aún no declaró. */
  missing?: number;
  /** Lo que el repartidor ya declaró (efectivo o voucher) y está por validar: no es «nada por cobrar». */
  pendingDriver?: number;
  /** Entrega validada: PENDING = «Entregado, por validar»; null en links sin revisión. */
  reviewStatus?: "PENDING" | "APPROVED" | "REJECTED" | null;
  reviewReason?: string | null;
  /** Último pago del pedido; null si aún no hay. */
  payment?: { method: string; status: string; amount: number; hasVoucher: boolean } | null;
  /** URL firmada del voucher que subió el repartidor (solo si lo hay). */
  voucherUrl?: string | null;
}

/** Texto de la etiqueta morada del método de pago en el modal de pedidos. */
export function paymentMethodTag(payment: DeliveryLinkOrderRow["payment"]): string | null {
  if (!payment) return null;
  const labels: Record<string, string> = {
    YAPE: "YAPE",
    PLIN: "PLIN",
    TRANSFERENCIA: "TRANSFERENCIA",
    EFECTIVO: "EFECTIVO",
    CONTRAENTREGA: "CONTRAENTREGA",
    CONTRA_ENTREGA: "CONTRAENTREGA",
    BCP: "BCP",
    BANCO_NACION: "BANCO NACIÓN",
    MERCADO_PAGO: "MERCADO PAGO",
    POS: "POS",
    ONLINE: "PAGADO EN LÍNEA",
  };
  return labels[payment.method] ?? payment.method.replace(/_/g, " ");
}

export const DELIVERY_FAILURE_REASON_LABEL: Record<DeliveryFailureReason, string> = {
  NO_CONTESTA: "No contesta",
  DIRECCION_ERRADA: "Dirección errada",
  RECHAZO: "Rechazó el pedido",
  REPROGRAMAR: "Pidió reprogramar",
  OTRO: "Otro motivo",
  STORE_REJECTED: "La tienda la marcó no conforme",
};

export const DELIVERY_LINK_ORDER_STATUS: Record<
  string,
  { label: string; badge: "success" | "info" | "error" | "warning" | "tag" }
> = {
  ASSIGNED: { label: "Pendiente", badge: "tag" },
  DELIVERED: { label: "Entregado", badge: "success" },
  FAILED: { label: "No entregado", badge: "error" },
  REASSIGNED: { label: "Reasignado", badge: "info" },
  REMOVED: { label: "Quitado", badge: "warning" },
};

export interface CreateDeliveryLinkInput {
  guideId: string;
  orderIds?: string[];
  driverName: string;
  driverPhone?: string;
  courierName: string;
  validity: DeliveryLinkValidity;
  config?: Partial<DeliveryLinkConfig>;
}

const base = () => `${process.env.NEXT_PUBLIC_API_VENTAS || GATEWAY.ventas}/delivery-links`;

export async function listDeliveryLinks(status: "active" | "history" = "active") {
  const { data } = await axiosAuth.get<{ items: DeliveryLinkSummary[]; kpis: DeliveryLinkKpis }>(
    base(),
    { params: { status } },
  );
  return data;
}

export async function listGuideDeliveryLinks(guideId: string) {
  const { data } = await axiosAuth.get<{ items: DeliveryLinkSummary[] }>(
    `${base()}/by-guide/${encodeURIComponent(guideId)}`,
  );
  return data.items;
}

export async function createDeliveryLink(input: CreateDeliveryLinkInput) {
  const { data } = await axiosAuth.post<{ link: DeliveryLinkSummary; url: string }>(base(), input);
  return data;
}

/** Dinero de una ruta (FEAT-43 T5): solo el efectivo se rinde; Yape y Plin van directo a la tienda. */
export interface DeliveryRouteMoney {
  linkId: string;
  active: boolean;
  collected: number;
  direct: number;
  cash: number;
  deposited: number;
  approved: number;
  toRender: number;
  /** Lo que no pagaron los clientes de los pedidos entregados. */
  shortage: number;
  deposits: Array<{
    id: string;
    amount: number;
    status: "PENDING" | "APPROVED" | "REJECTED";
    proofUrl: string;
  }>;
}

export interface DeliveryRouteOrder {
  linkId: string;
  orderId: string;
  orderNumber: string;
  status: string;
  orderStatus: string;
  reviewStatus: "PENDING" | "APPROVED" | "REJECTED" | null;
  clientName: string | null;
  district: string | null;
  photos: number;
  code: "ready" | "locked" | "missing" | "void" | "used";
  /** Entrega sin código: pedida por el repartidor o ya liberada. Un ms-ventas anterior no lo manda. */
  releaseStatus?: "NONE" | "REQUESTED" | "APPROVED" | "REJECTED";
  toCollect: number;
  collected: number;
  shortRequested: boolean;
}

/** Pedidos y dinero de varios links (hasta 50) en una sola llamada. No trae la URL del link. */
export async function listDeliveryRouteOrders(linkIds: string[]) {
  const { data } = await axiosAuth.get<{
    orders: DeliveryRouteOrder[];
    routes: DeliveryRouteMoney[];
  }>(`${base()}/orders`, { params: { linkIds: linkIds.join(",") } });
  return data;
}

/** Detalle con la URL del link (solo si sigue activo). Cada consulta queda auditada en ms-ventas. */
export async function getDeliveryLink(id: string) {
  const { data } = await axiosAuth.get<{
    link: DeliveryLinkSummary;
    url: string | null;
    orders: DeliveryLinkOrderRow[];
  }>(`${base()}/${encodeURIComponent(id)}`);
  return data;
}

export async function cancelDeliveryLink(id: string, reason: string) {
  const { data } = await axiosAuth.post<{ link: DeliveryLinkSummary }>(
    `${base()}/${encodeURIComponent(id)}/cancel`,
    { reason },
  );
  return data.link;
}

// Parte 5: cierre del día del link. Lo cierra el repartidor desde su celular, alguien del panel o el sistema al vencer.

export type DeliveryClosingActor = "DRIVER" | "USER" | "SYSTEM";

export interface DeliveryLinkClosing {
  closedBy: DeliveryClosingActor;
  closedAt: string;
  delivered: number;
  failed: number;
  pending: number;
  cashExpected: number;
  cashDeclared: number | null;
  vouchersPending: number;
  note: string | null;
  cashReceived: number | null;
  reviewedAt: string | null;
  reviewedByEmail: string | null;
  /** Declarado − esperado (negativo: falta dinero). */
  declaredDifference: number | null;
  /** Recibido − esperado. */
  receivedDifference: number | null;
}

export interface DeliveryLinkClosingFigures {
  delivered: number;
  failed: number;
  pending: number;
  cashExpected: number;
  cashPending: number;
  vouchersPending: number;
}

export interface DeliveryLinkClosingView {
  link: {
    id: string;
    label: string;
    driverName: string;
    courierName: string;
    guideNumber: string | null;
    status: DeliveryLinkStatus;
    expiresAt: string;
    closedAt: string | null;
  };
  /** null mientras el día sigue abierto: entonces `figures` es la vista previa. */
  closing: DeliveryLinkClosing | null;
  figures: DeliveryLinkClosingFigures;
  failedOrders: Array<{
    orderId: string;
    orderNumber: string;
    failureReason: DeliveryFailureReason | null;
    failureNote: string | null;
  }>;
  pendingOrders: Array<{ orderId: string; orderNumber: string }>;
  payments: Array<{
    id: string;
    orderNumber: string;
    method: string;
    amount: number;
    status: string;
  }>;
  canClose: boolean;
  canReceiveCash: boolean;
  /** Pedidos no entregados que ya se resolvieron desde el panel. */
  resolved: { reassigned: number; returned: number };
  /** Estado de la guía en ms-courier (ENTREGADA cuando todo quedó entregado). */
  guide: DeliveryGuideSettlement;
}

export const DELIVERY_CLOSED_BY_LABEL: Record<DeliveryClosingActor, string> = {
  DRIVER: "el repartidor",
  USER: "la tienda",
  SYSTEM: "el sistema (venció el link)",
};

export async function getDeliveryLinkClosing(id: string) {
  const { data } = await axiosAuth.get<DeliveryLinkClosingView>(
    `${base()}/${encodeURIComponent(id)}/closing`,
  );
  return data;
}

/** Cierra el día desde el panel. Los pedidos sin entregar quedan libres para otro link. */
export async function closeDeliveryLinkDay(id: string, note?: string) {
  const trimmed = note?.trim();
  const { data } = await axiosAuth.post(
    `${base()}/${encodeURIComponent(id)}/close`,
    trimmed ? { note: trimmed } : {},
  );
  return data;
}

/** Finanzas recibe el efectivo del repartidor: aprueba en bloque sus cobros en efectivo por validar. */
export async function receiveDeliveryLinkCash(id: string, amount: number, note?: string) {
  const trimmed = note?.trim();
  const { data } = await axiosAuth.post(
    `${base()}/${encodeURIComponent(id)}/closing/receive-cash`,
    {
      amount,
      ...(trimmed ? { note: trimmed } : {}),
    },
  );
  return data;
}

// Pedidos no entregados y guía: el panel decide si un pedido fallido pasa a otro link o vuelve a preparado.

export type DeliveryGuideSettlementState = "DELIVERED" | "PENDING" | "NOT_APPLICABLE" | "BLOCKED";

export interface DeliveryGuideSettlement {
  state: DeliveryGuideSettlementState;
  guideId: string | null;
  guideNumber: string | null;
  guideStatus: string | null;
  total: number;
  delivered: number;
  pending: number;
  /** Aviso para el usuario; siempre viene cuando el estado es BLOCKED. */
  message: string | null;
}

export interface DeliveryFailedOrderActionResult {
  orderId: string;
  orderNumber: string;
  action: "REASSIGNED" | "RETURNED";
  /** true si ya estaba hecho (doble clic): no se repitió nada. */
  alreadyDone: boolean;
  message: string;
  targetLink?: { id: string; label: string; driverName: string };
  guide?: DeliveryGuideSettlement;
}

/** Pasa un pedido no entregado a otro link activo (el código de entrega no cambia). */
export async function reassignDeliveryLinkOrder(
  linkId: string,
  orderId: string,
  targetLinkId: string,
) {
  const { data } = await axiosAuth.post<DeliveryFailedOrderActionResult>(
    `${base()}/${encodeURIComponent(linkId)}/orders/${encodeURIComponent(orderId)}/reassign`,
    { targetLinkId },
  );
  return data;
}

/**
 * Entrega validada (A): el link del pedido venció o se cerró y no hay otro activo. Crea un link nuevo solo con este
 * pedido (mismo repartidor salvo que se cambie) y lo mueve ahí. Devuelve el link y su URL para enviarlo.
 */
export async function renewDeliveryLinkOrder(
  linkId: string,
  orderId: string,
  input: { driverName?: string; driverPhone?: string; validity?: DeliveryLinkValidity } = {},
) {
  const { data } = await axiosAuth.post<{ link: DeliveryLinkSummary; url: string }>(
    `${base()}/${encodeURIComponent(linkId)}/orders/${encodeURIComponent(orderId)}/new-link`,
    input,
  );
  return data;
}

/** Saca el pedido de la guía y lo vuelve a PREPARADO. */
export async function returnDeliveryLinkOrderToPrepared(linkId: string, orderId: string) {
  const { data } = await axiosAuth.post<DeliveryFailedOrderActionResult>(
    `${base()}/${encodeURIComponent(linkId)}/orders/${encodeURIComponent(orderId)}/return-to-prepared`,
  );
  return data;
}

/** Revisa la guía del link y, si todos sus pedidos están entregados, la marca ENTREGADA. */
export async function settleDeliveryLinkGuide(linkId: string) {
  const { data } = await axiosAuth.post<DeliveryGuideSettlement>(
    `${base()}/${encodeURIComponent(linkId)}/settle-guide`,
  );
  return data;
}

/** Mensaje del backend (400/409) o uno genérico. */
export function deliveryLinkError(error: unknown, fallback: string): string {
  const message = (error as { response?: { data?: { message?: unknown } } })?.response?.data
    ?.message;
  if (Array.isArray(message) && typeof message[0] === "string") return message[0];
  if (typeof message === "string" && message.trim() && message !== "Bad Request Exception")
    return message;
  return fallback;
}

/** Celular peruano de 9 dígitos sin prefijo: se le agrega 51 para wa.me. */
export function whatsappUrl(phone: string | null | undefined, text: string): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  const number = digits.length === 9 ? `51${digits}` : digits;
  const query = `text=${encodeURIComponent(text)}`;
  return number ? `https://wa.me/${number}?${query}` : `https://wa.me/?${query}`;
}

export function deliveryLinkMessage(
  link: Pick<DeliveryLinkSummary, "driverName" | "validity" | "counts">,
  url: string,
): string {
  const validity = link.validity === "TODAY" ? "solo hoy" : "48 horas";
  return `Hola ${link.driverName}, este es tu link de pedidos (${link.counts.orders}). Válido ${validity}: ${url}`;
}

export const DELIVERY_LINK_STATUS_LABEL: Record<DeliveryLinkStatus, string> = {
  ACTIVE: "Activo",
  CLOSED: "Cerrado",
  CANCELLED: "Anulado",
  EXPIRED: "Vencido",
};

export const DELIVERY_LINK_STATUS_BADGE: Record<
  DeliveryLinkStatus,
  "success" | "info" | "error" | "warning"
> = {
  ACTIVE: "success",
  CLOSED: "info",
  CANCELLED: "error",
  EXPIRED: "warning",
};

/** Pedido de la guía que todavía puede ir en un link (mismo criterio que ms-ventas). */
export const DELIVERY_LINK_READY_ORDER_STATUSES = ["ASIGNADO_A_GUIA", "EN_ENVIO"];
/** Guías desde las que se puede crear un link (mismo criterio que ms-ventas). */
export const DELIVERY_LINK_GUIDE_STATUSES = ["APROBADA", "ASIGNADA", "EN_RUTA"];

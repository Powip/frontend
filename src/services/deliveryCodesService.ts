import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";

// Módulo Repartidor (item 140), parte 3: códigos de entrega de 4 dígitos. Solo el dueño del negocio usa esta API
// (el servidor lo valida). La lista nunca trae el código en claro: se pide con «Ver código» y queda registrado.

export type DeliveryCodesTab = "active" | "validated" | "requests";
export type DeliveryCodeStatus = "ACTIVE" | "VALIDATED" | "RELEASED" | "VOID";
export type DeliveryCodeReleaseStatus = "NONE" | "REQUESTED" | "APPROVED" | "REJECTED";

export interface DeliveryCodeRow {
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  customerName: string | null;
  customerPhone: string | null;
  status: DeliveryCodeStatus;
  locked: boolean;
  failedAttempts: number;
  releaseStatus: DeliveryCodeReleaseStatus;
  releaseRequestedAt: string | null;
  releaseReason: string | null;
  validatedAt: string | null;
  releasedAt: string | null;
  sentAt: string | null;
  regeneratedCount: number;
  linkLabel: string | null;
  driverName: string | null;
  linkOrderStatus: string | null;
  deliveredVia: string | null;
  courier: string | null;
  department: string | null;
  province: string | null;
  district: string | null;
  total: number;
  balance: number;
  currency: string | null;
  salesChannel: string | null;
  /** Fecha de la venta en hora de Lima (YYYY-MM-DD). */
  saleDate: string;
  /** Pedido de Shalom: su código no se regenera (el servidor también lo rechaza). */
  isShalom: boolean;
}

export interface DeliveryCodesFilters {
  courier?: string;
  from?: string;
  to?: string;
}

export interface DeliveryCodesKpis {
  active: number;
  validatedToday: number;
  requests: number;
  locked: number;
}

export interface DeliveryCodesList {
  tab: DeliveryCodesTab;
  kpis: DeliveryCodesKpis;
  items: DeliveryCodeRow[];
  /** Couriers presentes en la pestaña, para el filtro. */
  couriers: string[];
}

/** Intentos errados que bloquean el código (igual que el servidor). */
export const DELIVERY_CODE_MAX_ATTEMPTS = 5;

const base = () => `${process.env.NEXT_PUBLIC_API_VENTAS || GATEWAY.ventas}/delivery-codes`;

export async function listDeliveryCodes(tab: DeliveryCodesTab = "active", filters: DeliveryCodesFilters = {}) {
  const params = Object.fromEntries(Object.entries({ tab, ...filters }).filter(([, value]) => value));
  const { data } = await axiosAuth.get<DeliveryCodesList>(base(), { params });
  return data;
}

/**
 * Ajustes por empresa de la entrega: ¿el repartidor pide el código del cliente y toma la foto? Ambos activados por
 * defecto. Son el valor de partida: al generar el link de una guía se puede cambiar solo para esa guía.
 */
export interface DeliveryCodeSettings {
  requireDeliveryCode: boolean;
  updatedAt: string | null;
  updatedByEmail: string | null;
  requireDeliveryPhoto: boolean;
  photoUpdatedAt: string | null;
  photoUpdatedByEmail: string | null;
}

/** Qué ajuste cambiar: uno o los dos. Sin ninguno el servidor responde 400. */
export interface DeliveryCodeSettingsChange {
  requireDeliveryCode?: boolean;
  requireDeliveryPhoto?: boolean;
}

export async function getDeliveryCodeSettings() {
  const { data } = await axiosAuth.get<DeliveryCodeSettings>(`${base()}/settings`);
  return data;
}

/** Solo el dueño del negocio: el servidor responde 403 a cualquier otro usuario. */
export async function updateDeliveryCodeSettings(change: DeliveryCodeSettingsChange) {
  const { data } = await axiosAuth.put<DeliveryCodeSettings>(`${base()}/settings`, change);
  return data;
}

export async function revealDeliveryCode(orderId: string) {
  const { data } = await axiosAuth.post<{ orderId: string; orderNumber: string; code: string; status: DeliveryCodeStatus }>(
    `${base()}/${orderId}/reveal`,
  );
  return data;
}

export async function regenerateDeliveryCode(orderId: string) {
  const { data } = await axiosAuth.post<{ orderId: string; orderNumber: string; code: string; status: "ACTIVE" }>(
    `${base()}/${orderId}/regenerate`,
  );
  return data;
}

export async function releaseDeliveryCode(orderId: string, reason: string) {
  const { data } = await axiosAuth.post<{ orderId: string; status: DeliveryCodeStatus; releaseStatus: DeliveryCodeReleaseStatus }>(
    `${base()}/${orderId}/release`,
    { reason },
  );
  return data;
}

export async function rejectDeliveryCodeRelease(orderId: string) {
  const { data } = await axiosAuth.post<{ orderId: string; status: DeliveryCodeStatus; releaseStatus: DeliveryCodeReleaseStatus }>(
    `${base()}/${orderId}/reject-release`,
  );
  return data;
}

export async function getDeliveryCodeCustomerLink(orderId: string) {
  const { data } = await axiosAuth.post<{
    orderId: string;
    orderNumber: string;
    customerName: string | null;
    phone: string | null;
    url: string;
  }>(`${base()}/${orderId}/customer-link`);
  return data;
}

/** Texto del WhatsApp al cliente: el link privado lleva su código; nunca se escribe el código en el mensaje. */
export function deliveryCodeCustomerMessage(customerName: string | null, orderNumber: string, url: string): string {
  const hello = customerName?.trim() ? `Hola ${customerName.trim().split(/\s+/)[0]}` : "Hola";
  return `${hello}, tu pedido ${orderNumber} está en camino. En este link ves su estado y tu código de entrega: ${url}\nDale el código al repartidor solo cuando tengas el pedido en tus manos.`;
}

/** Etiqueta y color del estado de un código en la tabla del dueño. */
export function deliveryCodeState(row: Pick<DeliveryCodeRow, "status" | "locked" | "releaseStatus" | "deliveredVia">): {
  label: string;
  badge: "success" | "info" | "error" | "warning" | "tag";
} {
  if (row.status === "VALIDATED") return { label: "Validado", badge: "success" };
  if (row.status === "RELEASED") return { label: "Liberado por ti", badge: "info" };
  if (row.status === "VOID") return { label: "Anulado", badge: "tag" };
  if (row.locked) return { label: "Bloqueado", badge: "error" };
  if (row.releaseStatus === "REQUESTED") return { label: "Pide liberación", badge: "warning" };
  return { label: "Activo", badge: "tag" };
}

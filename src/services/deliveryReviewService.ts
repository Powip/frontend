import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";
import type { DeliveryRouteMoney } from "./deliveryLinksService";

// Entrega validada (7-dic): «¿La entrega está conforme?». Lo que registra el repartidor queda «Entregado, por validar»
// hasta que la tienda lo aprueba o lo rechaza con un motivo. API de ms-ventas: /delivery-links/reviews y
// /deposits. El servidor decide qué cuentas pueden usarlas.

export type DeliveryReviewMode = "DIRECT" | "DOUBLE_CHECK";
export type DeliveryReviewStatus = "PENDING" | "APPROVED" | "REJECTED";
export type CashDepositStatus = "PENDING" | "APPROVED" | "REJECTED";

/** La foto sube aparte de la entrega (FEAT-43): puede seguir en el celular del repartidor o no existir. */
export interface DeliveryPhotoStatus {
  state: "OK" | "PENDING" | "NONE";
  reason: string | null;
}

/** Motivo que anota el servidor cuando la tienda (o el link) no pidió la foto: no es una falla, la entrega se aprueba igual. */
export const PHOTO_NOT_REQUIRED_REASON = "La tienda no pide foto en esta entrega";

export const isPhotoNotRequired = (photo?: DeliveryPhotoStatus) =>
  photo?.state === "NONE" && photo.reason === PHOTO_NOT_REQUIRED_REASON;

export interface DeliveryReviewListItem {
  orderId: string;
  orderNumber: string;
  clientName: string | null;
  linkId: string;
  linkLabel: string;
  driverName: string;
  courierName: string;
  deliveredAt: string | null;
  deliveredVia: string | null;
  reviewStatus: DeliveryReviewStatus;
  reviewedAt: string | null;
  reviewedByEmail: string | null;
  reviewReason: string | null;
  clientConfirmedAt: string | null;
  pendingPayments: number;
  photos: number;
  photo?: DeliveryPhotoStatus;
  /** Lo que debía cobrar el repartidor y lo que cobró. */
  toCollect: number;
  collected: number;
}

/** El cliente pagó menos que el saldo y el repartidor pide permiso para entregar. */
export interface ShortCollection {
  orderId: string;
  orderNumber: string;
  clientName: string | null;
  linkId: string;
  linkLabel: string;
  driverName: string;
  courierName: string;
  toCollect: number;
  collected: number;
  missing: number;
}

export interface DeliveryReviewList {
  items: DeliveryReviewListItem[];
  pending: number;
  routes?: DeliveryRouteMoney[];
  shortCollections?: ShortCollection[];
}

export interface CashDeposit {
  id: string;
  amount: number;
  method: string;
  proofUrl: string;
  status: CashDepositStatus;
  createdAt: string;
  reviewedAt: string | null;
  reviewedByEmail: string | null;
  reviewReason: string | null;
}

export interface CashDepositSummary {
  cashExpected: number;
  deposited: number;
  approved: number;
  missing: number;
  deposits: CashDeposit[];
}

export interface UploadCheck {
  kind: "DELIVERY" | "VOUCHER" | "DEPOSIT";
  serverAt: string;
  phoneTakenAt: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracyM: number | null;
  mapsUrl: string | null;
  timeMismatch: boolean;
}

export interface DeliveryReviewDetail {
  order: {
    orderId: string;
    orderNumber: string;
    orderStatus: string;
    total: number;
    balance: number;
    pendingDriver: number;
    clientName: string | null;
    clientPhone: string | null;
    address: string | null;
    reference: string | null;
    mapsUrl: string | null;
  };
  link: {
    id: string;
    label: string;
    status: string;
    driverName: string;
    driverPhone: string | null;
    courierName: string;
    reviewMode: DeliveryReviewMode | null;
  };
  delivery: {
    status: string;
    deliveredAt: string | null;
    deliveredVia: string | null;
    failedAt: string | null;
    failureReason: string | null;
    failureNote: string | null;
    reviewStatus: DeliveryReviewStatus | null;
    reviewedAt: string | null;
    reviewedByEmail: string | null;
    reviewReason: string | null;
  };
  code: {
    status: string;
    releaseStatus: string | null;
    releasedAt: string | null;
    releaseReason: string | null;
    validatedAt: string | null;
    failedAttempts: number;
  } | null;
  clientConfirmation: { via: "KEY" | "PHONE"; createdAt: string } | null;
  photos: Array<{ type: string; createdAt: string; fromThisLink: boolean; url: string | null }>;
  photo?: DeliveryPhotoStatus;
  payments: Array<{
    id: string;
    amount: number;
    status: string;
    method: string;
    fromDriver: boolean;
    kind: string | null;
    proofUrl: string | null;
    createdAt: string;
  }>;
  uploadChecks: UploadCheck[];
  deposits: CashDepositSummary;
  history: Array<{
    actor: string;
    action: string;
    createdAt: string;
    reason: string | null;
    via: string | null;
  }>;
  canApprove: boolean;
  canReject: boolean;
  blockers: string[];
}

const base = () => `${process.env.NEXT_PUBLIC_API_VENTAS || GATEWAY.ventas}/delivery-links`;

export async function listDeliveryReviews(scope: "pending" | "all" = "pending") {
  const { data } = await axiosAuth.get<DeliveryReviewList>(`${base()}/reviews`, {
    params: { scope },
  });
  return data;
}

/** Autoriza entregar cobrando menos. `missing` es el monto que se ve en pantalla: si cambió, responde 409. */
export async function authorizeShortCollection(linkId: string, orderId: string, missing: number) {
  await axiosAuth.post(`${base()}/${linkId}/orders/${orderId}/authorize-short`, { missing });
}

export async function getDeliveryReview(orderId: string) {
  const { data } = await axiosAuth.get<DeliveryReviewDetail>(`${base()}/reviews/${orderId}`);
  return data;
}

export async function approveDeliveryReview(orderId: string) {
  const { data } = await axiosAuth.post<DeliveryReviewDetail>(
    `${base()}/reviews/${orderId}/approve`,
    {},
  );
  return data;
}

export interface ApproveReviewsResult {
  approved: string[];
  skipped: Array<{ orderId: string; reason: string }>;
}

/** Aprueba hasta 50 entregas a la vez. Solo pasan las que tienen foto; el resto vuelve con su motivo. */
export async function approveDeliveryReviews(orderIds: string[]) {
  const { data } = await axiosAuth.post<ApproveReviewsResult>(`${base()}/reviews/approve`, {
    orderIds,
  });
  return data;
}

/** La tienda sube la foto de entrega que el repartidor le mandó por WhatsApp. */
export async function uploadStoreDeliveryPhoto(
  linkId: string,
  orderId: string,
  file: File,
  key: string,
) {
  const form = new FormData();
  form.append("photo", file);
  await axiosAuth.post(`${base()}/${linkId}/orders/${orderId}/photo`, form, {
    headers: { "Content-Type": "multipart/form-data", "Idempotency-Key": key },
  });
}

export interface PhotoFailure {
  id: string;
  orderId: string | null;
  orderNumber: string | null;
  linkId: string;
  linkLabel: string;
  driverName: string;
  kind: string;
  device: string;
  reason: string;
  now: "SUBIO" | "PEDIR" | "PENDIENTE";
  createdAt: string;
}

/** «Fotos que fallaron al subir» en los últimos 7 días. */
export async function listPhotoFailures() {
  const { data } = await axiosAuth.get<PhotoFailure[]>(`${base()}/photo-failures`);
  return data;
}

export async function rejectDeliveryReview(orderId: string, reason: string) {
  const { data } = await axiosAuth.post<DeliveryReviewDetail>(
    `${base()}/reviews/${orderId}/reject`,
    { reason },
  );
  return data;
}

export async function approveCashDeposit(depositId: string) {
  const { data } = await axiosAuth.post(`${base()}/deposits/${depositId}/approve`, {});
  return data;
}

export async function rejectCashDeposit(depositId: string, reason: string) {
  const { data } = await axiosAuth.post(`${base()}/deposits/${depositId}/reject`, { reason });
  return data;
}

export const DELIVERY_REVIEW_STATUS: Record<
  DeliveryReviewStatus,
  { label: string; badge: "warning" | "success" | "error" }
> = {
  PENDING: { label: "Entregado · por validar", badge: "warning" },
  APPROVED: { label: "Conforme", badge: "success" },
  REJECTED: { label: "No conforme", badge: "error" },
};

export const DELIVERED_VIA_LABEL: Record<string, string> = {
  CODE: "Con el código del cliente",
  OWNER_RELEASE: "Liberada por la tienda (sin código)",
  NO_CODE: "Sin código (la tienda no lo pide)",
};

export const CASH_DEPOSIT_STATUS: Record<
  CashDepositStatus,
  { label: string; badge: "warning" | "success" | "error" }
> = {
  PENDING: { label: "Por validar", badge: "warning" },
  APPROVED: { label: "Aprobado", badge: "success" },
  REJECTED: { label: "Rechazado", badge: "error" },
};

/** Texto simple de cada evento del historial de la entrega (lo no listado se muestra tal cual). */
export const DELIVERY_EVENT_LABEL: Record<string, string> = {
  CREATE: "Se creó el link",
  OPEN: "El repartidor abrió el link",
  DELIVER_CODE: "Entregó con el código del cliente",
  DELIVER_RELEASED: "Entregó con liberación de la tienda",
  CODE_WRONG: "Código incorrecto",
  RELEASE_REQUEST: "Pidió liberar sin código",
  RELEASE_CODE: "La tienda liberó la entrega",
  REJECT_RELEASE: "La tienda no liberó la entrega",
  REVEAL_CODE: "La tienda vio el código",
  REGENERATE_CODE: "La tienda cambió el código",
  CUSTOMER_LINK: "Se envió el link al cliente",
  FAILED: "Marcó no entregado",
  PHOTO_LATE: "Subió la foto que faltaba",
  PHOTO_STORE: "La tienda subió la foto",
  PHOTO_FAILED: "Una foto falló al subir",
  CASH: "Registró efectivo",
  VOUCHER: "Subió el voucher del cliente",
  DEPOSIT: "Subió el comprobante del depósito",
  DEPOSIT_APPROVED: "Depósito aprobado",
  DEPOSIT_REJECTED: "Depósito rechazado",
  RECEIVE_CASH: "La tienda recibió el efectivo",
  CLIENT_RECEIVED: "El cliente tocó «Recibí»",
  REVIEW_APPROVED: "La tienda aprobó la entrega",
  REVIEW_REJECTED: "La tienda rechazó la entrega",
  REASSIGN_IN: "Llegó desde otro link",
  REASSIGN_OUT: "Pasó a otro link",
  RETURN_TO_PREPARED: "Volvió a preparado",
  CLOSE: "Se cerró el día",
  EXPIRE: "El link venció",
  CANCEL: "Se anuló el link",
};

export const DELIVERY_ACTOR_LABEL: Record<string, string> = {
  DRIVER: "Repartidor",
  USER: "Tienda",
  SYSTEM: "Sistema",
};

import axios from "axios";
import axiosAuth from "@/lib/axiosAuth";

const API_INTEGRATIONS = (
  process.env.NEXT_PUBLIC_API_INTEGRATIONS || "http://localhost:3004"
).replace(/\/$/, "");

const BASE = `${API_INTEGRATIONS}/mercourier`;

// ─── TIPOS ──────────────────────────────────────────────

export type MercourierConnectionStatus =
  | "activa"
  | "pendiente_aprobacion"
  | "rechazada"
  | "desconectada";

export interface MercourierConnection {
  connected: boolean;
  status: MercourierConnectionStatus;
  statusReason: string | null;
  storeId: string | null;
  brandName: string | null;
  contactName: string | null;
  email: string | null;
  allowedServices: string[];
  connectedAt: string | null;
  activatedAt: string | null;
}

export type MercourierPaymentMode = "EFECTIVO" | "YAPE_PLIN" | "POS" | "NO_COBRAR";

export interface MercourierOption {
  value: string;
  label: string;
}

export interface MercourierBranch {
  id: number;
  name: string;
  detail: string | null;
}

export interface MercourierDistrict {
  name: string;
  /** Flete por servicio. `null` = ese servicio no llega a este distrito. */
  rates: Record<string, number | null>;
}

export interface MercourierCatalog {
  services: MercourierOption[];
  branches: MercourierBranch[];
  districts: MercourierDistrict[];
  nextServiceDate: string | null;
}

export interface MercourierQuote {
  district: string;
  serviceType: string;
  shippingCost: number | null;
}

export interface MercourierShipmentInput {
  recipientName: string;
  recipientPhone: string;
  recipientAddress: string;
  recipientDistrict: string;
  paymentMode: MercourierPaymentMode;
  operationAmount?: number;
  externalReference?: string;
  serviceType?: string;
  scheduledDeliveryDate?: string;
  pickupBranchId?: number;
  recipientReference?: string;
  packageNotes?: string;
  /** Entrega uno y recoge otro en la misma visita. */
  isExchange?: boolean;
  /** Venta de Powip: MERCourier queda enlazado a ella (número, estado y anulación). */
  orderId?: string;
}

/** Ficha de un pedido tal como la devuelve MERCourier (solo los campos que usa la pantalla). */
export interface MercourierShipmentData {
  tracking_code?: string;
  tracking_url?: string | null;
  external_reference?: string | null;
  status?: string;
  status_label?: string | null;
  service_label?: string | null;
  scheduled_date?: string | null;
  recipient?: { name?: string; phone?: string; address?: string; district?: string; reference?: string | null };
  pickup?: { branch_name?: string; address?: string; district?: string } | null;
  payment?: {
    mode?: string;
    operation_amount?: number | null;
    shipping_cost?: number | null;
    product_amount?: number | null;
    /** Recargos que MERCourier suma al envío (p. ej. «Envío único»). */
    charges?: Array<{ description?: string | null; amount?: number | string | null }> | null;
    charges_total?: number | string | null;
  };
  timeline?: unknown;
  eta?: unknown;
  [key: string]: unknown;
}

export interface MercourierCreateResult {
  dryRun: boolean;
  replayed: boolean;
  shipment: MercourierShipmentData;
  /** Solo con venta: `ok` el número quedó en la venta; `pendiente` se reintenta; `otro_numero` la venta ya tenía otro courier. */
  salesSync?: "ok" | "pendiente" | "otro_numero" | "sin_cambios";
}

export interface MercourierShipmentRow {
  trackingCode: string;
  trackingUrl: string | null;
  externalReference: string | null;
  /** Venta de Powip enlazada, si se registró desde una venta o una guía. */
  orderId?: string | null;
  status: string;
  statusLabel: string | null;
  statusAt: string | null;
  serviceLabel: string | null;
  scheduledDate: string | null;
  recipientName: string | null;
  recipientPhone: string | null;
  recipientDistrict: string | null;
  paymentMode: string | null;
  operationAmount: number | string | null;
  shippingCost: number | string | null;
  /** Recargos y total (envío + recargos) que paga la tienda, si MERCourier ya los informó. */
  chargesTotal?: number | string | null;
  totalCost?: number | string | null;
  cancelReason: string | null;
  createdAt: string | null;
}

export interface MercourierShipmentList {
  items: MercourierShipmentRow[];
  total: number;
  page: number;
  perPage: number;
}

export interface MercourierTimelineStep {
  label: string;
  at: string | null;
  note: string | null;
}

// ─── NORMALIZADORES ─────────────────────────────────────

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown): string | null =>
  value === null || value === undefined || value === "" ? null : String(value);
const amount = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};
const firstText = (source: Json, keys: string[]): string | null => {
  for (const key of keys) {
    const found = text(source[key]);
    if (found) return found;
  }
  return null;
};
const asList = (value: unknown): unknown[] => {
  if (Array.isArray(value)) return value;
  // Mapa `{ clave: valor }` → lista de `{ key, value }` para tratarlo igual que un arreglo.
  if (isRecord(value)) return Object.entries(value).map(([key, entry]) => (isRecord(entry) ? { key, ...entry } : { key, value: entry }));
  return [];
};

export const MERCOURIER_SERVICE_LABELS: Record<string, string> = {
  normal: "Normal",
  express: "Express",
  full_fitment: "Full Fitment",
};

const toOption = (entry: unknown): MercourierOption | null => {
  if (typeof entry === "string") return { value: entry, label: MERCOURIER_SERVICE_LABELS[entry] ?? entry };
  if (!isRecord(entry)) return null;
  const value = firstText(entry, ["code", "service_type", "type", "key", "id", "slug"]);
  if (!value) return null;
  const label =
    firstText(entry, ["label", "name", "title"]) ??
    (typeof entry.value === "string" ? entry.value : null) ??
    MERCOURIER_SERVICE_LABELS[value] ??
    value;
  return { value, label };
};

const toRates = (entry: Json): Record<string, number | null> => {
  const source = [entry.rates, entry.prices, entry.shipping_costs, entry.costs, entry.services].find(isRecord) ?? entry;
  const rates: Record<string, number | null> = {};
  for (const [key, value] of Object.entries(source)) {
    if (key === "name" || key === "district" || key === "key" || key === "id") continue;
    if (value === null) rates[key] = null;
    else if (isRecord(value)) rates[key] = amount(value.shipping_cost ?? value.cost ?? value.price);
    else if (typeof value === "number" || (typeof value === "string" && value.trim() !== "" && !Number.isNaN(Number(value)))) {
      rates[key] = Number(value);
    }
  }
  return rates;
};

/** El catálogo de MERCourier llega tal cual; aquí se deja en una forma fija para la pantalla. */
export function normalizeMercourierCatalog(raw: unknown): MercourierCatalog {
  const data = isRecord(raw) ? raw : {};
  const services = asList(data.services ?? data.service_types)
    .map(toOption)
    .filter((option): option is MercourierOption => option !== null);
  const branches = asList(data.branches ?? data.pickup_branches ?? data.sedes)
    .filter(isRecord)
    .map((branch) => {
      const id = amount(branch.id ?? branch.branch_id);
      const name = firstText(branch, ["name", "branch_name", "label"]);
      if (id === null || !name) return null;
      const detail = [text(branch.address), text(branch.district)].filter(Boolean).join(", ") || null;
      return { id, name, detail };
    })
    .filter((branch): branch is MercourierBranch => branch !== null);
  const districts = asList(data.districts)
    .map((entry) => {
      if (typeof entry === "string") return { name: entry, rates: {} };
      if (!isRecord(entry)) return null;
      const name = firstText(entry, ["name", "district", "label", "key"]);
      return name ? { name, rates: toRates(entry) } : null;
    })
    .filter((district): district is MercourierDistrict => district !== null)
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
  return {
    services,
    branches,
    districts,
    nextServiceDate: firstText(data, ["next_operating_date", "next_service_date", "next_service_day", "next_delivery_date"]),
  };
}

/** Nombre en español de cada estado, para cuando MERCourier manda solo el código. */
export const MERCOURIER_STATUS_LABELS: Record<string, string> = {
  PENDIENTE: "Pendiente de recojo",
  RECOGIDO: "Recogido",
  EN_BASE: "En base",
  RECEPCIONADO: "Recepcionado",
  EN_RUTA: "En ruta",
  REPROGRAMADO: "Reprogramado",
  NO_CONTESTA: "No contesta",
  NO_RECOGIDO: "No recogido",
  ENTREGADO: "Entregado",
  NO_RECIBIDO: "No recibido",
  ANULADO: "Anulado",
  DEVUELTO: "Devuelto",
};

const timelineLabel = (step: Json): string => {
  const explicit = firstText(step, ["label", "status_label", "title", "description"]);
  if (explicit) return explicit;
  const status = text(step.status);
  const statusLabel = status ? MERCOURIER_STATUS_LABELS[status.toUpperCase()] : undefined;
  // «Cambio de estado» no dice nada: en ese caso vale más el nombre del estado nuevo.
  if (step.event === "STATUS_CHANGE" && statusLabel) return statusLabel;
  return text(step.event_label) ?? statusLabel ?? firstText(step, ["status", "event", "key"]) ?? "Movimiento";
};

/** Quita de la observación el nombre interno de la clave de API: «(clave: Powip (conexión))». */
const timelineNote = (step: Json): string | null =>
  firstText(step, ["note", "notes", "remarks", "detail", "comment", "message"])
    ?.replace(/\s*\(clave:(?:[^()]|\([^()]*\))*\)/g, "")
    .trim() || null;

/** Línea de tiempo del seguimiento, sin depender de los nombres exactos de cada campo. */
export function normalizeMercourierTimeline(raw: unknown): MercourierTimelineStep[] {
  return asList(raw)
    .filter(isRecord)
    .map((step) => ({
      label: timelineLabel(step),
      at: firstText(step, ["at", "occurred_at", "date", "datetime", "timestamp", "created_at", "time"]),
      note: timelineNote(step),
    }));
}

export interface MercourierCostBreakdown {
  shipping: number | null;
  charges: Array<{ description: string; amount: number }>;
  chargesTotal: number;
  /** Lo que la tienda paga a MERCourier: envío + recargos. `null` si aún no hay costo de envío. */
  total: number | null;
}

/** Envío + recargos (`payment.charges`) = lo que paga la tienda por el pedido. */
export function mercourierCostBreakdown(payment: MercourierShipmentData["payment"] | null | undefined): MercourierCostBreakdown {
  const shipping = amount(payment?.shipping_cost);
  const charges = (Array.isArray(payment?.charges) ? payment.charges : [])
    .map((charge) => ({ description: text(charge?.description) ?? "Recargo", amount: amount(charge?.amount) ?? 0 }))
    .filter((charge) => charge.amount !== 0);
  const listed = charges.reduce((sum, charge) => sum + charge.amount, 0);
  const chargesTotal = amount(payment?.charges_total) ?? listed;
  return {
    shipping,
    charges,
    chargesTotal,
    total: shipping === null ? null : Math.round((shipping + chargesTotal) * 100) / 100,
  };
}

// ─── ERRORES ────────────────────────────────────────────

export interface MercourierUiError {
  code: string | null;
  message: string;
  /** Errores por campo (nombres de MERCourier, p. ej. `recipient_phone`). */
  fields: Record<string, string[]>;
  retryAfterSeconds: number | null;
  existingTrackingCode: string | null;
}

/** Convierte cualquier fallo en un mensaje simple para mostrar. */
export function toMercourierUiError(error: unknown, fallback: string): MercourierUiError {
  const empty: MercourierUiError = { code: null, message: fallback, fields: {}, retryAfterSeconds: null, existingTrackingCode: null };
  if (!axios.isAxiosError(error)) return empty;
  if (!error.response) {
    return { ...empty, message: "No pudimos conectar con Powip. Revisa tu internet y vuelve a intentar." };
  }
  const body: Json = isRecord(error.response.data) ? error.response.data : {};
  const rawMessage = body.message;
  const message = Array.isArray(rawMessage)
    ? rawMessage.map(String).join(" ")
    : typeof rawMessage === "string" && rawMessage.trim()
      ? rawMessage
      : fallback;
  const fields: Record<string, string[]> = {};
  if (isRecord(body.fields)) {
    for (const [key, value] of Object.entries(body.fields)) {
      fields[key] = Array.isArray(value) ? value.map(String) : [String(value)];
    }
  }
  const headerRetry = amount((error.response.headers as Json | undefined)?.["retry-after"]);
  return {
    code: text(body.code),
    message,
    fields,
    retryAfterSeconds: amount(body.retryAfterSeconds) ?? headerRetry,
    existingTrackingCode: text(body.existingTrackingCode),
  };
}

// ─── LLAMADAS ───────────────────────────────────────────

export async function getMercourierConnection(): Promise<MercourierConnection> {
  return (await axiosAuth.get<MercourierConnection>(`${BASE}/connection`)).data;
}

export async function refreshMercourierConnection(): Promise<MercourierConnection> {
  return (await axiosAuth.post<MercourierConnection>(`${BASE}/connection/refresh`)).data;
}

/** Devuelve la dirección de MERCourier donde la tienda inicia sesión y da el permiso. */
export async function startMercourierConnect(): Promise<{ authorizeUrl: string; expiresAt: string }> {
  return (await axiosAuth.post<{ authorizeUrl: string; expiresAt: string }>(`${BASE}/connect/start`)).data;
}

export async function disconnectMercourier(): Promise<MercourierConnection> {
  return (await axiosAuth.post<MercourierConnection>(`${BASE}/disconnect`)).data;
}

export async function getMercourierCatalog(): Promise<MercourierCatalog> {
  return normalizeMercourierCatalog((await axiosAuth.get<unknown>(`${BASE}/catalog`)).data);
}

export async function quoteMercourier(serviceType: string, recipientDistrict: string): Promise<MercourierQuote> {
  const data = (await axiosAuth.post<Json>(`${BASE}/quote`, { serviceType, recipientDistrict })).data ?? {};
  return {
    district: text(data.district) ?? recipientDistrict,
    serviceType: text(data.service_type) ?? serviceType,
    shippingCost: amount(data.shipping_cost),
  };
}

/** Revisa el pedido en MERCourier sin crearlo (no genera guía). */
export async function validateMercourierShipment(input: MercourierShipmentInput): Promise<MercourierCreateResult> {
  return (await axiosAuth.post<MercourierCreateResult>(`${BASE}/shipments`, { ...input, dryRun: true })).data;
}

/** Registra el pedido. La misma `idempotencyKey` nunca crea dos guías. */
export async function createMercourierShipment(
  input: MercourierShipmentInput,
  idempotencyKey: string,
): Promise<MercourierCreateResult> {
  return (
    await axiosAuth.post<MercourierCreateResult>(`${BASE}/shipments`, input, {
      headers: { "Idempotency-Key": idempotencyKey },
    })
  ).data;
}

export async function listMercourierShipments(params: {
  search?: string;
  page?: number;
  perPage?: number;
  /** Solo los pedidos de estas ventas (p. ej. las de una guía). */
  orderIds?: string[];
}): Promise<MercourierShipmentList> {
  const { orderIds, ...rest } = params;
  const query = orderIds?.length ? { ...rest, orderIds: orderIds.join(",") } : rest;
  return (await axiosAuth.get<MercourierShipmentList>(`${BASE}/shipments`, { params: query })).data;
}

export async function getMercourierShipment(trackingCode: string): Promise<MercourierShipmentData> {
  return (await axiosAuth.get<MercourierShipmentData>(`${BASE}/shipments/${encodeURIComponent(trackingCode)}`)).data;
}

/** Rótulo en HTML (50 × 75 mm) listo para imprimir. */
export async function getMercourierLabel(trackingCode: string): Promise<string> {
  const response = await axiosAuth.get<string>(`${BASE}/shipments/${encodeURIComponent(trackingCode)}/label`, {
    responseType: "text",
    transformResponse: (data: unknown) => data,
  });
  return String(response.data ?? "");
}

export async function cancelMercourierShipment(trackingCode: string, reason: string): Promise<MercourierShipmentData> {
  return (
    await axiosAuth.post<MercourierShipmentData>(`${BASE}/shipments/${encodeURIComponent(trackingCode)}/cancel`, { reason })
  ).data;
}

export interface MercourierRescheduleResult {
  /** Guía que se anuló para reprogramar; el pedido nuevo (`shipment`) trae otro número. */
  previousTrackingCode: string;
  replayed: boolean;
  shipment: MercourierShipmentData;
  salesSync?: "ok" | "pendiente" | "otro_numero" | "sin_cambios";
}

/**
 * MERCourier no permite cambiar la fecha de un pedido: Powip lo anula (sin costo, solo si sigue pendiente)
 * y registra uno nuevo con los mismos datos y la fecha elegida. El número de guía cambia.
 */
export async function rescheduleMercourierShipment(trackingCode: string, scheduledDeliveryDate: string): Promise<MercourierRescheduleResult> {
  return (
    await axiosAuth.post<MercourierRescheduleResult>(`${BASE}/shipments/${encodeURIComponent(trackingCode)}/reschedule`, { scheduledDeliveryDate })
  ).data;
}

// ─── FINANZAS (solo lectura) ────────────────────────────

/** Caja de un día en MERCourier. Los montos van en soles. */
export interface MercourierFinanceDay {
  date: string;
  orders: { total: number; delivered: number; onRoute: number; pending: number; incidents: number };
  /** Todo lo que pagaron los clientes al recibir. */
  collectedTotal: number;
  /** De lo cobrado, lo que tiene MERCourier (efectivo, transferencias a MERCourier y tarjeta). */
  collectedByMerc: number;
  /** De lo cobrado, lo que el cliente pagó directo a la tienda. */
  paidDirectlyToBrand: number;
  posCommission: number;
  /** Costo de los envíos: MERCourier lo descuenta de lo cobrado. */
  serviceCost: number;
  /** Parte de `serviceCost` de pedidos aún sin terminar: puede cambiar. */
  serviceCostInProgress: number;
  /** Positivo: MERCourier le debe a la tienda. Negativo: la tienda le debe a MERCourier. */
  balance: number;
  balanceType: string | null;
  dayClosed: boolean;
  /** Lo que MERCourier ya depositó a la tienda por este día. */
  paidByMerc: number;
  /** Lo que la tienda ya pagó a MERCourier por este día. */
  paidByStore: number;
  underReview: number;
  pending: number;
  paymentStatus: string | null;
}

export interface MercourierFinanceShipment {
  trackingCode: string;
  recipientName: string | null;
  recipientDistrict: string | null;
  status: string | null;
  collectedTotal: number;
  paidToBrand: number;
  serviceCost: number;
  /** El pedido aún no termina: el costo puede cambiar. */
  costInProgress: boolean;
}

export interface MercourierFinanceDayDetail extends MercourierFinanceDay {
  shipments: MercourierFinanceShipment[];
}

export interface MercourierPayout {
  id: string;
  date: string | null;
  action: string | null;
  amount: number | null;
  note: string | null;
  /** Comprobante del depósito o pago, si MERCourier lo adjuntó. Se descarga con `downloadMercourierReceipt`. */
  receiptUrl: string | null;
}

export interface MercourierPayoutList {
  items: MercourierPayout[];
  total: number;
  page: number;
  perPage: number;
}

const money = (value: unknown): number => amount(value) ?? 0;

export function normalizeMercourierFinanceDay(raw: unknown): MercourierFinanceDay | null {
  if (!isRecord(raw)) return null;
  const date = text(raw.date);
  if (!date) return null;
  const counts = isRecord(raw.shipment_counts) ? raw.shipment_counts : {};
  return {
    date,
    orders: {
      total: money(counts.total),
      delivered: money(counts.delivered),
      onRoute: money(counts.on_route),
      pending: money(counts.pending),
      incidents: money(counts.incidents),
    },
    collectedTotal: money(raw.collected_total),
    collectedByMerc: money(raw.collected_by_merc),
    paidDirectlyToBrand: money(raw.paid_directly_to_brand),
    posCommission: money(raw.pos_commission),
    serviceCost: money(raw.service_cost),
    serviceCostInProgress: money(raw.service_cost_in_progress),
    balance: money(raw.balance),
    balanceType: text(raw.balance_type),
    dayClosed: raw.day_closed === true,
    paidByMerc: money(raw.paid_by_merc),
    paidByStore: money(raw.paid_by_store),
    underReview: money(raw.under_review),
    pending: money(raw.pending),
    paymentStatus: text(raw.payment_status),
  };
}

export function normalizeMercourierFinanceDayDetail(raw: unknown): MercourierFinanceDayDetail | null {
  const day = normalizeMercourierFinanceDay(raw);
  if (!day || !isRecord(raw)) return null;
  const shipments = asList(raw.shipments)
    .filter(isRecord)
    .map((row) => {
      const trackingCode = text(row.tracking_code);
      if (!trackingCode) return null;
      const collected = isRecord(row.collected) ? row.collected : {};
      return {
        trackingCode,
        recipientName: text(row.recipient_name),
        recipientDistrict: text(row.recipient_district),
        status: text(row.status),
        collectedTotal: money(collected.total),
        paidToBrand: money(collected.paid_to_brand),
        serviceCost: money(row.service_cost),
        costInProgress: row.service_cost_in_progress === true,
      };
    })
    .filter((row): row is MercourierFinanceShipment => row !== null);
  return { ...day, shipments };
}

/** Liquidación: se leen los nombres de campo que lleguen (el sandbox aún no devuelve ninguna). */
export function normalizeMercourierPayout(raw: unknown, index = 0): MercourierPayout | null {
  if (!isRecord(raw)) return null;
  return {
    id: firstText(raw, ["id", "payout_id", "code", "reference"]) ?? `fila-${index}`,
    date: firstText(raw, ["date", "paid_at", "registered_at", "created_at", "day"]),
    action: firstText(raw, ["action", "type"]),
    amount: amount(raw.amount ?? raw.total ?? raw.monto),
    note: firstText(raw, ["note", "notes", "comment", "description", "observation"]),
    receiptUrl: firstText(raw, ["receipt_url", "receipt", "voucher_url"]),
  };
}

export async function getMercourierFinanceDays(from: string, to: string): Promise<MercourierFinanceDay[]> {
  const data = (await axiosAuth.get<{ days?: unknown }>(`${BASE}/finance/days`, { params: { from, to } })).data;
  return asList(data?.days)
    .map(normalizeMercourierFinanceDay)
    .filter((day): day is MercourierFinanceDay => day !== null)
    .sort((a, b) => b.date.localeCompare(a.date));
}

export async function getMercourierFinanceDay(date: string): Promise<MercourierFinanceDayDetail | null> {
  return normalizeMercourierFinanceDayDetail((await axiosAuth.get<unknown>(`${BASE}/finance/days/${encodeURIComponent(date)}`)).data);
}

export async function getMercourierPayouts(params: { from?: string; to?: string; page?: number; perPage?: number }): Promise<MercourierPayoutList> {
  const data = (await axiosAuth.get<Json>(`${BASE}/finance/payouts`, { params })).data ?? {};
  const items = (Array.isArray(data.items) ? data.items : [])
    .map((row, index) => normalizeMercourierPayout(row, index))
    .filter((row): row is MercourierPayout => row !== null);
  return { items, total: amount(data.total) ?? items.length, page: amount(data.page) ?? 1, perPage: amount(data.perPage) ?? items.length };
}

/**
 * Descarga el comprobante de una liquidación (`receipt_url`). Pasa por Powip: la clave de la tienda nunca llega al
 * navegador y solo se aceptan direcciones de MERCourier.
 */
export async function downloadMercourierReceipt(url: string): Promise<{ blob: Blob; fileName: string }> {
  const response = await axiosAuth.get<Blob>(`${BASE}/finance/receipt`, { params: { url }, responseType: "blob" });
  const disposition = String((response.headers as Json | undefined)?.["content-disposition"] ?? "");
  const fileName = /filename="?([^";]+)"?/i.exec(disposition)?.[1] ?? "comprobante-mercourier";
  return { blob: response.data, fileName };
}

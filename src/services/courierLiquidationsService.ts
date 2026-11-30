import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";

// FEAT-36 v3 — Liquidaciones COD por courier (liquidación neta por guía). API de ms-courier:
// /courier-liquidations/company/:companyId/... Montos en soles (la API calcula en céntimos).

export type ChargeType = "A" | "B" | "C";
export type CodSubtype = "todo" | "envio" | "nada";
export type LiquidationStatus =
  | "pendiente"
  | "en_agencia"
  | "pago_parcial"
  | "vencido"
  | "liquidado"
  | "incobrable"
  | "sin_cod";
export type OrderBucket =
  | "entregado"
  | "en_agencia"
  | "en_envio"
  | "fallido"
  | "reasignado"
  | "retorno"
  | "anulado"
  | "otra_guia"
  | "pendiente";
export type CourierScore = "ok" | "var" | "bad";
export type PaymentDirection = "COURIER_TO_BUSINESS" | "BUSINESS_TO_COURIER";
export type PaymentStatus = "PENDIENTE" | "APROBADO" | "RECHAZADO" | "ANULADO";
export type ChargeKind = "almacenaje" | "penalidad" | "descuento" | "otro";
export type PaymentMethod =
  | "yape_negocio"
  | "plin_negocio"
  | "transferencia_negocio"
  | "deposito_negocio"
  | "efectivo_oficina"
  | "yape_courier"
  | "efectivo_courier"
  | "transferencia_courier";

export interface LiquidationCapabilities {
  canApprove: boolean;
  canManageRates: boolean;
}
export interface CostBreakdown {
  entregas: number;
  entregaReasignada: number;
  fallos: number;
  comision: number;
  almacenaje: number;
  retorno: number;
  otros: number;
  total: number;
}
export type BucketCounts = Record<OrderBucket | "total", number>;

export interface GuideLiquidation {
  guideId: string;
  guideNumber: string;
  createdAt: string;
  dispatchDate: string;
  courierKey: string;
  courierId: string | null;
  courierName: string;
  courierPhone: string | null;
  score: CourierScore | null;
  chargeType: ChargeType;
  chargeTypeSource: "saved" | "default";
  codSubtype: CodSubtype;
  collectDifference: boolean;
  zones: string[];
  counts: BucketCounts;
  codBruto: number;
  adelantos: number;
  codNeto: number;
  costs: CostBreakdown;
  /** > 0: el courier le debe al negocio; < 0: el negocio le debe al courier. */
  neto: number;
  cobrado: number;
  saldo: number;
  pendingPayments: number;
  status: LiquidationStatus;
  sending: boolean;
  firstDeliveryAt: string | null;
  dueDate: string | null;
  daysSinceFirstDelivery: number | null;
  overdueDays: number;
  liquidatedAt: string | null;
  maxAgencyDays: number | null;
  agencyExpiringSoon: number;
  manualStatusNotes: string | null;
  costsConfirmedAt: string | null;
  version: number;
}

export interface WeekPoint {
  semana: string;
  weekStart: string;
  due: number;
  paid: number;
}
export interface CourierSummary {
  courierKey: string;
  courierId: string | null;
  courierName: string;
  phone: string | null;
  score: CourierScore;
  avgDiasRendicion: number | null;
  pctLiquidacionesOk: number | null;
  vecesVencido: number;
  sample: number;
  codPendiente: number;
  fletePorPagar: number;
  /** Vencido por reclamar: sin los pagos que esperan aprobación. */
  overdueAmount: number;
  maxOverdueDays: number;
  guiasActivas: number;
  guiasPeriodo: number;
  enAgencia: number;
  guiasMes: number;
  estadoGeneral: "vencido" | "sin_cod" | "pendiente" | "al_dia";
  historialSemanal: WeekPoint[];
}
export interface LiquidationKpis {
  codPendiente: { amount: number; guides: number; couriers: number };
  enAgencia: { orders: number; amount: number; expiringSoon: number; guides: number };
  vencido: { amount: number; guides: number; maxDays: number };
  liquidadoMes: { amount: number; month: string; guides?: number };
  fletePorPagar: { amount: number; guides: number };
  /** Pedidos nuevos de una reasignación: total, entregados y todavía en camino. */
  reasignados: { count: number; delivered: number; active: number };
}
export interface LiquidationOverview {
  capabilities: LiquidationCapabilities;
  period: { from: string; to: string; today: string };
  kpis: LiquidationKpis;
  couriers: CourierSummary[];
  guides: GuideLiquidation[];
}

export interface AgencyInfo {
  arrivedAt: string | null;
  days: number | null;
  daysLeft: number | null;
  deadline: string | null;
  expired: boolean;
}
export interface LiquidationOrder {
  orderId: string;
  orderNumber: string;
  status: string;
  bucket: OrderBucket;
  customerName: string | null;
  customerPhone: string | null;
  department: string | null;
  province: string | null;
  district: string | null;
  zone: string | null;
  address: string | null;
  agencyName: string | null;
  total: number;
  shippingTotal: number;
  paidToBusiness: number;
  /** Lo que el courier ya cobró (pedido entregado): suma a la liquidación. */
  cobrar: number;
  /** Lo que todavía tiene que cobrarle al cliente (en camino o en agencia). */
  porCobrar: number;
  /** N.º de la guía que liquida este pedido, si no es esta (bucket `otra_guia`). */
  otherGuide: string | null;
  bruto: number;
  adelanto: number;
  deliveryCost: number;
  deliveryCostSource: "pedido" | "tarifa" | "sin_tarifa" | null;
  failedCost: number;
  returnCost: number;
  commission: number;
  deliveredAt: string | null;
  rejectedAt: string | null;
  cancellationReason: string | null;
  shalomStatus: string | null;
  olvaStatus: string | null;
  agency: AgencyInfo | null;
  returnStatus: "EN_RETORNO" | "DEVUELTO" | "TRACKING_DEVUELTO" | null;
  reassignedTo: { orderId: string; orderNumber: string | null } | null;
  reassignedFrom: { orderId: string; orderNumber: string | null } | null;
  hasShippingKey: boolean;
  shippingKey: string | null;
  pickupKeySentAt: string | null;
  /** Productos del pedido (solo en el detalle). */
  items?: Array<{ name: string | null; quantity: number }>;
}
export interface LiquidationPayment {
  id: string;
  batchId: string | null;
  direction: PaymentDirection;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  observations: string | null;
  paymentDate: string;
  status: PaymentStatus;
  hasProof: boolean;
  proofName: string | null;
  createdBy: string;
  createdAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNotes: string | null;
}
export interface LiquidationCharge {
  id: string;
  kind: ChargeKind;
  amount: number;
  concept: string;
  createdBy: string;
  createdAt: string;
  voidedAt: string | null;
  voidedBy: string | null;
  voidNotes: string | null;
}
export interface CostLine {
  kind: keyof Omit<CostBreakdown, "total">;
  label: string;
  amount: number;
  orderId: string | null;
  orderNumber: string | null;
  source: string | null;
}
export interface LiquidationEvent {
  id: string;
  guideId: string | null;
  eventType: string;
  actorId: string;
  data: Record<string, unknown>;
  createdAt: string;
}
export interface LiquidationDetail {
  capabilities: LiquidationCapabilities;
  liquidation: GuideLiquidation & {
    notes: string | null;
    paymentTermDays: number;
    courierRegistered: boolean;
    hasRates: boolean;
    costLines: CostLine[];
  };
  orders: LiquidationOrder[];
  payments: LiquidationPayment[];
  charges: LiquidationCharge[];
  reassignments: Array<{
    id: string;
    originalOrderId: string;
    newOrderId: string;
    originalOrderNumber: string | null;
    newOrderNumber: string | null;
    notes: string | null;
    createdAt: string;
  }>;
  returns: Array<{ id: string; orderId: string; status: "EN_RETORNO" | "DEVUELTO"; returnCost: number; startedAt: string; returnedAt: string | null }>;
  events: LiquidationEvent[];
}

export interface CandidateItem {
  name: string | null;
  sku: string | null;
  quantity: number;
  price: number;
  imageUrl: string | null;
}
export interface ReassignCandidate {
  orderId: string;
  orderNumber: string;
  customerName: string | null;
  customerPhone: string | null;
  department: string | null;
  province: string | null;
  district: string | null;
  zone: string | null;
  address: string | null;
  createdAt: string;
  total: number;
  notes: string | null;
  sameProduct: boolean;
  sameVariant: boolean;
  sameCity: boolean;
  sameZone: boolean;
  items: CandidateItem[];
}
export interface CandidatesResponse {
  original: {
    orderId: string;
    orderNumber: string;
    customerName: string | null;
    district: string | null;
    province: string | null;
    total: number;
    cancellationReason: string | null;
    failedCost: number;
    items: CandidateItem[];
  };
  candidates: ReassignCandidate[];
}
export interface ReassignResult {
  success: true;
  orden_original: string;
  orden_nueva: string;
  guia: string;
  nuevo_cliente: string | null;
  mensaje: string;
  detail: LiquidationDetail;
}
export interface AgencyPendingOrder extends LiquidationOrder {
  guideId: string;
  guideNumber: string;
  courierName: string;
}

export interface CourierRate {
  id: string;
  courierId: string;
  zone: string | null;
  district: string | null;
  deliveryFee: number;
  failedFee: number;
  returnFee: number;
  codCommissionPct: number;
  validFrom: string;
  isActive: boolean;
  notes: string | null;
}
export interface CourierSettingsRow {
  courierId: string;
  collectDifference: boolean;
  paymentTermDays: number;
}
export interface RatesResponse {
  capabilities: LiquidationCapabilities;
  defaultPaymentTermDays: number;
  couriers: Array<{ id: string; name: string; phone: string | null; isActive: boolean; settings: CourierSettingsRow | null }>;
  rates: CourierRate[];
}

export interface OverviewFilters {
  from?: string;
  to?: string;
  courier?: string;
  type?: ChargeType;
  status?: LiquidationStatus;
  q?: string;
}
export interface PaymentInput {
  requestId: string;
  amount: string;
  method: PaymentMethod;
  reference?: string;
  paymentDate: string;
  observations?: string;
}
export interface RateInput {
  courierId: string;
  zone?: string | null;
  district?: string | null;
  deliveryFee: string;
  failedFee: string;
  returnFee: string;
  codCommissionPct: string;
  validFrom?: string;
  notes?: string;
}

const courierBase = (process.env.NEXT_PUBLIC_API_COURIER || GATEWAY.courier).replace(/\/$/, "");
const base = (companyId: string) => `${courierBase}/courier-liquidations/company/${encodeURIComponent(companyId)}`;
const guidePath = (companyId: string, guideId: string) => `${base(companyId)}/guides/${encodeURIComponent(guideId)}`;
const orderPath = (companyId: string, guideId: string, orderId: string) =>
  `${guidePath(companyId, guideId)}/orders/${encodeURIComponent(orderId)}`;
const clean = (filters: OverviewFilters) =>
  Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== undefined && v !== "" && v !== null));

export async function getLiquidationOverview(companyId: string, filters: OverviewFilters, signal?: AbortSignal) {
  const { data } = await axiosAuth.get<LiquidationOverview>(base(companyId), { params: clean(filters), signal });
  if (!data?.capabilities || !Array.isArray(data.guides) || !Array.isArray(data.couriers) || !data.kpis)
    throw new Error("La respuesta de liquidaciones no tiene el formato esperado.");
  return data;
}
export async function getLiquidationDetail(companyId: string, guideId: string, signal?: AbortSignal) {
  const { data } = await axiosAuth.get<LiquidationDetail>(guidePath(companyId, guideId), { signal });
  if (!data?.liquidation || data.liquidation.guideId !== guideId || !Array.isArray(data.orders))
    throw new Error("No se pudo verificar la liquidación de la guía.");
  return data;
}
export async function getAgencyPending(companyId: string, signal?: AbortSignal) {
  return (await axiosAuth.get<{ today: string; orders: AgencyPendingOrder[] }>(`${base(companyId)}/agency/pending`, { signal })).data;
}
export async function setChargeType(
  companyId: string,
  guideId: string,
  body: { chargeType: ChargeType; codSubtype?: CodSubtype; collectDifference?: boolean | null },
) {
  return (await axiosAuth.patch<LiquidationDetail>(`${guidePath(companyId, guideId)}/charge-type`, body)).data;
}
export async function setLiquidationStatus(
  companyId: string,
  guideId: string,
  body: { action: "incobrable" | "reabrir" | "confirmar_costos" | "desconfirmar_costos"; notes?: string },
) {
  return (await axiosAuth.patch<LiquidationDetail>(`${guidePath(companyId, guideId)}/status`, body)).data;
}

export const MAX_PROOF_BYTES = 10 * 1024 * 1024;
export function validateProof(file: File) {
  if (file.size > MAX_PROOF_BYTES) throw new Error("El comprobante debe pesar como máximo 10 MB.");
  if (!file.size || !["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(file.type))
    throw new Error("Adjunta un archivo JPG, PNG, WebP o PDF válido.");
}
function paymentForm(fields: Record<string, string | undefined>, file?: File | null) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) if (value !== undefined && value !== "") body.append(key, value);
  if (file) {
    validateProof(file);
    body.append("file", file);
  }
  return body;
}
export async function createPayment(companyId: string, guideId: string, input: PaymentInput, file?: File | null) {
  const body = paymentForm({ ...input }, file);
  return (await axiosAuth.post<LiquidationDetail>(`${guidePath(companyId, guideId)}/payments`, body)).data;
}
export async function createBatchPayment(
  companyId: string,
  input: Omit<PaymentInput, "amount"> & { allocations: Array<{ guideId: string; amount: string }> },
  file?: File | null,
) {
  const { allocations, ...rest } = input;
  const body = paymentForm({ ...rest, allocations: JSON.stringify(allocations) }, file);
  return (await axiosAuth.post<{ batchId: string; guides: number }>(`${base(companyId)}/payments/batch`, body)).data;
}
export async function reviewPayment(
  companyId: string,
  guideId: string,
  paymentId: string,
  body: { action: "approve" | "reject" | "void"; notes?: string },
) {
  return (
    await axiosAuth.patch<LiquidationDetail>(`${guidePath(companyId, guideId)}/payments/${encodeURIComponent(paymentId)}`, body)
  ).data;
}
export async function getPaymentProofUrl(companyId: string, paymentId: string) {
  const { data } = await axiosAuth.get<{ url: string; expiresIn: number }>(
    `${base(companyId)}/payments/${encodeURIComponent(paymentId)}/proof-url`,
  );
  if (new URL(data.url).protocol !== "https:") throw new Error("No se pudo verificar el enlace del comprobante.");
  return data;
}
export async function createCharge(companyId: string, guideId: string, body: { kind: ChargeKind; amount: string; concept: string }) {
  return (await axiosAuth.post<LiquidationDetail>(`${guidePath(companyId, guideId)}/charges`, body)).data;
}
export async function voidCharge(companyId: string, guideId: string, chargeId: string, notes: string) {
  return (
    await axiosAuth.post<LiquidationDetail>(`${guidePath(companyId, guideId)}/charges/${encodeURIComponent(chargeId)}/void`, { notes })
  ).data;
}
export async function markPickedUp(companyId: string, guideId: string, orderId: string, notes?: string) {
  return (await axiosAuth.post<LiquidationDetail>(`${orderPath(companyId, guideId, orderId)}/agency/picked-up`, { notes })).data;
}
export async function startAgencyReturn(companyId: string, guideId: string, orderId: string, body: { cost?: string; notes?: string }) {
  return (await axiosAuth.post<LiquidationDetail>(`${orderPath(companyId, guideId, orderId)}/agency/return`, body)).data;
}
export async function confirmAgencyReturned(companyId: string, guideId: string, orderId: string, notes?: string) {
  return (await axiosAuth.post<LiquidationDetail>(`${orderPath(companyId, guideId, orderId)}/agency/returned`, { notes })).data;
}
export async function getReassignCandidates(companyId: string, guideId: string, orderId: string, q?: string, signal?: AbortSignal) {
  return (
    await axiosAuth.get<CandidatesResponse>(`${orderPath(companyId, guideId, orderId)}/candidates`, {
      params: q?.trim() ? { q: q.trim() } : undefined,
      signal,
    })
  ).data;
}
export async function reassignOrder(companyId: string, guideId: string, orderId: string, body: { newOrderId: string; notes?: string }) {
  return (await axiosAuth.post<ReassignResult>(`${orderPath(companyId, guideId, orderId)}/reassign`, body)).data;
}
export async function logWhatsapp(
  companyId: string,
  body: { kind: "cobro_courier" | "recordatorio_agencia" | "clave_recojo"; guideId?: string; courierKey?: string; orderIds?: string[] },
) {
  return (await axiosAuth.post<{ ok: true }>(`${base(companyId)}/whatsapp-log`, body)).data;
}
export async function getCourierRates(companyId: string, signal?: AbortSignal) {
  return (await axiosAuth.get<RatesResponse>(`${base(companyId)}/rates`, { signal })).data;
}
export async function createCourierRate(companyId: string, body: RateInput) {
  return (await axiosAuth.post<RatesResponse>(`${base(companyId)}/rates`, body)).data;
}
export async function updateCourierRate(companyId: string, rateId: string, body: Partial<Omit<RateInput, "courierId" | "zone" | "district">> & { isActive?: boolean }) {
  return (await axiosAuth.patch<RatesResponse>(`${base(companyId)}/rates/${encodeURIComponent(rateId)}`, body)).data;
}
export async function deleteCourierRate(companyId: string, rateId: string) {
  return (await axiosAuth.delete<RatesResponse>(`${base(companyId)}/rates/${encodeURIComponent(rateId)}`)).data;
}
export async function saveCourierSettings(companyId: string, body: CourierSettingsRow) {
  return (await axiosAuth.put<RatesResponse>(`${base(companyId)}/settings`, body)).data;
}

/** Mensaje de error legible de una respuesta de la API (o del Error local). */
export function liquidationErrorMessage(error: unknown, fallback: string): string {
  const response = (error as { response?: { status?: number; data?: { message?: unknown } } })?.response;
  const message = response?.data?.message;
  if (Array.isArray(message)) return message.join(". ");
  if (typeof message === "string" && message.trim()) return message;
  if (response?.status === 403) return "No tienes permiso para esta acción.";
  if (error instanceof Error && error.message && !response) return error.message;
  return fallback;
}

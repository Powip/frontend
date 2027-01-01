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
/** FEAT-39 T5 R2 — cómo cobra el courier su tarifa (solo tipo A): la descuenta de la cobranza o la cobra aparte. */
export type CostCollection = "DESCUENTA" | "APARTE";
/** FEAT-39 T5 R6 — de dónde sale el costo del courier de un pedido. */
export type CourierCostKind = "real" | "estimado" | "sin_tarifa";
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
  // FEAT-39 T5 (R2, R6, R7). Pueden faltar si responde un ms-courier anterior: ausente = no se muestra.
  /** null si la guía no es tipo A. */
  costCollection?: CostCollection | null;
  /** Lo que rinde el courier: todo el COD (aparte) o el COD menos los costos (descuenta). */
  codARendir?: number | null;
  fletePorPagar?: number | null;
  envioCobradoClientes?: number;
  /** null si a algún pedido le falta el costo. */
  margenEnvio?: number | null;
  costsStatus?: "tarifa" | "faltan" | "real";
  /** true = creada desde la fecha de corte de T5: rechazado = ida + retorno + intentos y se cargan intentos extra. */
  newRejectionRules?: boolean;
  /** El tipo por defecto salió de la ficha del courier (R1). */
  chargeTypeFromProfile?: boolean;
  /** «Cómo cobra su tarifa» sale de la ficha (la guía no tiene uno propio). */
  costCollectionFromProfile?: boolean;
  // FEAT-43 T3: solo viajan con la versión 2.3 de Guías.
  /** Lo que los clientes le deben al negocio; null si cobra el courier (tipo A). */
  clientesDeben?: number | null;
  fletesListos?: ReadyFreights;
  fletesCubiertos?: number;
  /** Caso Dealer: pedidos de Shalom «paga el cliente» que faltan confirmar en la página de Shalom (su flete aún se descuenta). */
  fleteSinConfirmar?: number;
}

/** FEAT-43 T3 — fletes de Shalom con el saldo ya validado, que el negocio puede pagar. */
export interface ReadyFreights {
  cantidad: number;
  monto: number;
  orderIds: string[];
}
export type PickupKeyState = "no_aplica" | "falta_registrar" | "falta_validar" | "debe_saldo" | "falta_flete" | "enviada" | "lista" | "destino_en_cambio" | "clave_en_cambio";
/** FEAT-43 T3 — clave de recojo y flete de un pedido (ms-courier lo calcula; la pantalla solo lo muestra). */
export interface OrderPickupView {
  /** `label` dice qué falta; `enviar` = se puede enviar o reenviar. */
  clave?: { estado: PickupKeyState; label: string; enviar: boolean };
  debeCliente?: number | null;
  pagoPorValidar?: boolean;
  /** API o COURIER: lo informa el courier. MANUAL: lo escribió alguien. */
  costoOrigen?: string | null;
  flete?: {
    paga: "negocio" | "cliente";
    momento: "dejar" | "saldo" | "descuenta" | null;
    costo: number | null;
    listo: boolean;
    pagado: boolean;
    texto: string;
    detalle: string | null;
  };
}
export interface PickupKeyOrder extends OrderPickupView {
  guideId: string;
  guideNumber: string;
  courierName: string;
  orderId: string;
  orderNumber: string;
  customerName: string | null;
  customerPhone: string | null;
  agencyName: string | null;
  hasShippingKey: boolean;
  shippingKey: string | null;
  pickupKeySentAt: string | null;
}

export interface WeekPoint {
  semana: string;
  weekStart: string;
  due: number;
  paid: number;
}
/** Guía que forma parte de un monto y cuánto aporta (soles, o pedidos en las tarjetas que cuentan pedidos). */
export interface CardAmount {
  guideId: string;
  amount: number;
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
  /** Guías detrás de cada monto de la tarjeta. Ausente si responde un ms-courier anterior. */
  detalle?: { codPendiente: CardAmount[]; fletePorPagar: CardAmount[]; enAgencia: CardAmount[] };
  /** FEAT-43 T3: su ficha dice que deja los paquetes en Shalom. */
  dejaEnShalom?: boolean;
}
export interface LiquidationKpis {
  codPendiente: { amount: number; guides: number; couriers: number; detalle?: CardAmount[] };
  enAgencia: { orders: number; amount: number; expiringSoon: number; guides: number; detalle?: CardAmount[] };
  vencido: { amount: number; guides: number; maxDays: number; detalle?: CardAmount[] };
  liquidadoMes: { amount: number; month: string; guides?: number; detalle?: CardAmount[] };
  fletePorPagar: { amount: number; guides: number; detalle?: CardAmount[] };
  /** Pedidos nuevos de una reasignación: total, entregados y todavía en camino. */
  reasignados: { count: number; delivered: number; active: number; detalle?: CardAmount[] };
  /** FEAT-39 T5 R7: costos de las guías activas sin liquidar; `faltanTarifas` = guías con algún pedido sin tarifa. */
  costosPendientes?: { monto: number; guias: number; faltanTarifas: number; detalle?: CardAmount[] };
  /** FEAT-39 T5 R7: suma de los saldos positivos de las guías activas. */
  netoPorCobrar?: { monto: number; guias: number; detalle?: CardAmount[] };
}
export interface LiquidationOverview {
  capabilities: LiquidationCapabilities;
  period: { from: string; to: string; today: string };
  /** FEAT-43 T3: solo con la versión 2.3. */
  clavesYFletes?: { clientesDeben: number; fletesListos: ReadyFreights };
  kpis: LiquidationKpis;
  couriers: CourierSummary[];
  guides: GuideLiquidation[];
  /** Guías que forman algún monto y no están en el período elegido. */
  otherGuides?: GuideLiquidation[];
}

export interface AgencyInfo {
  arrivedAt: string | null;
  days: number | null;
  daysLeft: number | null;
  deadline: string | null;
  expired: boolean;
}
export interface LiquidationOrder extends OrderPickupView {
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
  /** Solo la entrega (la ida, si fue rechazado): es lo que escribe PATCH …/cost. null = falta la tarifa (FEAT-39 T5). */
  deliveryCost: number | null;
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
  // FEAT-39 T5 (R4, R6), solo en el detalle. Pueden faltar si responde un ms-courier anterior.
  /** Envío cobrado al cliente (0 si rechazó). */
  shippingCharged?: number;
  /** Entrega + comisión + fallidas + retorno; null si falta la tarifa. */
  courierCost?: number | null;
  courierCostKind?: CourierCostKind;
  /** Cobrado − costo; null si el costo es null. */
  shippingMargin?: number | null;
  /** Intentos fallidos que paga (base + extra). */
  failedAttempts?: number;
  /** Los sumados a mano con «+1 intento» (0 a 10). */
  extraFailedAttempts?: number;
  /** El retorno es el estimado de la ficha (rechazado sin registro de retorno). */
  returnCostEstimated?: boolean;
  /** Se puede escribir el costo de la entrega (si falta, no se ofrece editar). */
  costEditable?: boolean;
  /** Caso Dealer: el cliente paga el flete al recoger en la agencia de Shalom (no es costo del negocio). */
  fletePagaCliente?: boolean;
  /** Se puede corregir a «lo paga el cliente» (guía de Shalom sin liquidar). Si falta, no se ofrece. */
  fleteClienteCorregible?: boolean;
  /** Se puede deshacer esa corrección (se hizo en esta liquidación y la guía sigue abierta). Si falta, no se ofrece. */
  fleteClienteDeshacible?: boolean;
  /** En Shalom: figura «paga el cliente» pero falta confirmar que en la página de Shalom quedó así; su flete sigue descontándose. */
  fleteSinConfirmar?: boolean;
  /** Se puede confirmar ahora (guía abierta). Si falta, no se ofrece. */
  fleteConfirmable?: boolean;
  /** Se puede marcar «Shalom me cobró el flete»: vuelve a «paga el negocio». Si falta, no se ofrece. */
  fleteCobrableAlNegocio?: boolean;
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
  /** Solo en pagos conjuntos: lo que suma el lote completo (cobros − fletes). */
  batch?: {
    guides: number;
    net: number;
    collections: number;
    freight: number;
    /** El lote mezcla cobros y fletes (pago conjunto neto). */
    isNet: boolean;
    /** Esta fila va en dirección contraria al método con que se pagó el lote: se compensa, no mueve dinero propio. */
    compensation: boolean;
  } | null;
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
/** Aviso global «Falta confirmar en Shalom»: pedidos con guía abierta de Shalom que esperan confirmar que el flete lo paga el cliente. */
export interface FleteSinConfirmar {
  pedidos: number;
  guias: Array<{ guideId: string; guideNumber: string; courierName: string; pedidos: number }>;
}
export async function getFleteSinConfirmar(companyId: string, signal?: AbortSignal) {
  const { data } = await axiosAuth.get<FleteSinConfirmar>(`${base(companyId)}/flete-cliente/sin-confirmar`, { signal });
  return { pedidos: Number(data?.pedidos) || 0, guias: Array.isArray(data?.guias) ? data.guias : [] };
}
export async function getAgencyPending(companyId: string, signal?: AbortSignal) {
  return (await axiosAuth.get<{ today: string; orders: AgencyPendingOrder[] }>(`${base(companyId)}/agency/pending`, { signal })).data;
}
export async function setChargeType(
  companyId: string,
  guideId: string,
  body: { chargeType: ChargeType; codSubtype?: CodSubtype; collectDifference?: boolean | null; costCollection?: CostCollection | null },
) {
  // FEAT-39 T5: «cómo cobra su tarifa» solo existe con tipo A (con B o C ms-courier responde 400).
  const { costCollection, ...rest } = body;
  const payload = body.chargeType === "A" && costCollection !== undefined ? { ...rest, costCollection } : rest;
  return (await axiosAuth.patch<LiquidationDetail>(`${guidePath(companyId, guideId)}/charge-type`, payload)).data;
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
  input: Omit<PaymentInput, "amount" | "method"> & { method?: PaymentMethod; allocations: Array<{ guideId: string; amount: string }> },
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
/** Aprobar, rechazar o anular un pago conjunto completo: todas sus guías juntas o ninguna. */
export async function reviewBatchPayment(
  companyId: string,
  batchId: string,
  body: { action: "approve" | "reject" | "void"; notes?: string },
) {
  return (
    await axiosAuth.patch<{ batchId: string; status: PaymentStatus; guides: number }>(
      `${base(companyId)}/payments/batch/${encodeURIComponent(batchId)}`,
      body,
    )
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
/** FEAT-39 T5 R4 — «+1 intento» / «−1» de un pedido. Devuelve el detalle de la guía. */
export async function changeFailedAttempts(companyId: string, guideId: string, orderId: string, delta: 1 | -1) {
  return (await axiosAuth.post<LiquidationDetail>(`${orderPath(companyId, guideId, orderId)}/failed-attempts`, { delta })).data;
}
/** FEAT-39 T5 R5 — costo del courier escrito a mano (soles, 2 decimales, ≥ 0); null vuelve al calculado. */
export async function setOrderCourierCost(companyId: string, guideId: string, orderId: string, cost: number | null) {
  return (await axiosAuth.patch<LiquidationDetail>(`${orderPath(companyId, guideId, orderId)}/cost`, { cost })).data;
}
/** Caso Dealer — pedidos ya registrados en Shalom cuyo flete paga el cliente al recoger. Devuelve el detalle y lo omitido. */
export async function setFleteCliente(companyId: string, guideId: string, orderIds: string[], motivo: string) {
  return (
    await axiosAuth.post<LiquidationDetail & { fleteCliente?: { omitidos: Array<{ id: string; orderNumber: string | null; motivo: string }> } }>(
      `${guidePath(companyId, guideId)}/flete-cliente`,
      { orderIds, motivo },
    )
  ).data;
}
/** Deshace la corrección: el pedido vuelve a «paga el negocio» y su flete vuelve a descontarse. Devuelve el detalle y lo omitido. */
export async function undoFleteCliente(companyId: string, guideId: string, orderIds: string[], motivo: string) {
  return (
    await axiosAuth.post<LiquidationDetail & { fleteCliente?: { omitidos: Array<{ id: string; orderNumber: string | null; motivo: string }> } }>(
      `${guidePath(companyId, guideId)}/flete-cliente/deshacer`,
      { orderIds, motivo },
    )
  ).data;
}
/**
 * Caso Dealer — confirma que en la página de Shalom el envío quedó como pago en destino: el flete deja de descontarse.
 * Queda quién y cuándo en el historial del pedido. Devuelve el detalle y lo omitido.
 */
export async function confirmarFleteShalom(companyId: string, guideId: string, orderIds: string[]) {
  return (
    await axiosAuth.post<LiquidationDetail & { fleteCliente?: { omitidos: Array<{ id: string; orderNumber: string | null; motivo: string }> } }>(
      `${guidePath(companyId, guideId)}/flete-cliente/confirmar`,
      { orderIds },
    )
  ).data;
}
/** «Shalom me cobró el flete»: el pedido vuelve a «paga el negocio» y su flete se descuenta. Devuelve el detalle y lo omitido. */
export async function fleteCobradoAlNegocio(companyId: string, guideId: string, orderIds: string[], motivo?: string) {
  return (
    await axiosAuth.post<LiquidationDetail & { fleteCliente?: { omitidos: Array<{ id: string; orderNumber: string | null; motivo: string }> } }>(
      `${guidePath(companyId, guideId)}/flete-cliente/cobrado-al-negocio`,
      { orderIds, ...(motivo ? { motivo } : {}) },
    )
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
/** FEAT-43 T3 — pedidos de Shalom abiertos con el estado de su clave de recojo (404 sin la versión 2.3). */
export async function getPickupKeys(companyId: string, signal?: AbortSignal) {
  return (await axiosAuth.get<{ listas: number; orders: PickupKeyOrder[] }>(`${base(companyId)}/pickup-keys`, { signal })).data;
}
/** FEAT-43 T4 — un paquete que espera en agencia o (sin API) falta marcar como llegado. Los retornos: `retornosService`. Soles. */
export interface AgencyPickupOrder {
  guideId: string;
  guideNumber: string;
  courierId: string | null;
  courierName: string;
  orderId: string;
  orderNumber: string;
  customerName: string | null;
  customerPhone: string | null;
  district: string | null;
  agencyName: string | null;
  /** Código de Shalom, para pedir el retorno. Nunca es la clave. */
  codigo?: string | null;
  /** Número de seguimiento del courier. */
  tracking?: string | null;
  etapa: "por_llegar" | "agencia";
  /** Se dijo «Todavía no»: falta pedir el retorno al courier. */
  porPedir?: boolean;
  /** El courier informa por API cuándo llegó y si se entregó. */
  conApi: boolean;
  /** Alguien lo marcó entregado a mano, pero el courier dice que sigue en agencia. */
  entregadoAMano: boolean;
  /** Última vez que Shalom confirmó dónde está; solo en los que figuran entregados. */
  confirmadoEl?: string | null;
  dias: number | null;
  limite: number;
  aviso: "recien_llego" | "recordatorio" | "llama_asesora" | "pide_retorno" | "alerta_diaria" | "paso_limite" | null;
  /** WhatsApp que toca enviar ahora (primero o segundo). */
  recordatorio: 1 | 2 | null;
  clave: { estado: PickupKeyState; label: string } | null;
  solicitud: "destino" | "clave" | "retorno" | null;
  debe: number;
  costoProducto: number | null;
  costoRecuperar: number | null;
  incluyeIda: boolean;
  convieneDejarlo: boolean;
}
export interface AgencyPickupResponse {
  today: string;
  resumen: { pasaronLimite: number; pidenRetorno: number; couriers: string[] };
  /** Días de cada courier: 1.er WhatsApp, 2.º, asesora, pide retorno, aviso diario y límite. */
  couriers: Array<{ courierId: string; name: string; dias: number[]; diasReclamo?: number }>;
  pedidos: AgencyPickupOrder[];
  /** Guías de Shalom que figuran entregadas y Shalom todavía no cierra: se consultan al abrir la pestaña. */
  porConfirmar?: Array<{ orderNumber: string; orderCode: string }>;
}
export type AgencyPickupAction = "llego" | "recogido";
/** FEAT-43 T4 — «Por recoger» (404 sin la versión 2.3). */
export async function getAgencyPickup(companyId: string, signal?: AbortSignal) {
  return (await axiosAuth.get<AgencyPickupResponse>(`${base(companyId)}/agency/pickup`, { signal })).data;
}
export async function markAgencyPickup(companyId: string, body: { orderIds: string[]; accion: AgencyPickupAction; fecha?: string }) {
  return (await axiosAuth.post<{ hechos: number; omitidos: Array<{ orderId: string; motivo: string }> }>(`${base(companyId)}/agency/pickup`, body)).data;
}
/** FEAT-43 T3 — «Ya pagué»: el negocio pagó estos fletes en Shalom Pro. */
export async function markFreightPaid(companyId: string, orderIds: string[]) {
  return (await axiosAuth.post<{ marcados: number; omitidos: Array<{ orderId: string; motivo: string }> }>(`${base(companyId)}/freight-paid`, { orderIds })).data;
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

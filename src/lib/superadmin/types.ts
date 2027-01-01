/**
 * Respuestas que lee el superadmin (FEAT-37). Espejo de los DTO de ms-subscription (`AdminOverviewDto`,
 * `AdminClientsDto`, `AdminPaymentDto`, `AdminInsightsDto`), ms-auth (`UserSummary`) y ms-ventas (`platform-usage.service.ts`).
 * Las fechas de ms-subscription ya vienen en hora de Lima y sin zona; las de ms-auth son instantes (…Z).
 */

/** "yyyy-MM-dd" de Lima. */
export type LimaDay = string;
/** "yyyy-MM-ddTHH:mm:ss" de Lima, sin zona. */
export type LimaDateTime = string;

export interface AdminMonth {
  /** "yyyy-MM" */
  month: string;
  collectedPlan: number;
  collectedOther: number;
  customers: number;
  newCustomers: number;
  newAmount: number;
  renewed: number;
  renewedAmount: number;
  returned: number;
  returnedAmount: number;
  lost: number;
  /** Por mes (lo que se deja de cobrar); los otros montos son cobrados. */
  lostAmount: number;
  failed: number;
  failedAmount: number;
  closingMrr: number;
  closingCustomers: number;
  /**
   * T5-2 — cascada del MRR: cierre del mes anterior contra cierre del mes (el mes en curso, contra hoy), cliente por
   * cliente. Cierra: `closingMrr = openingMrr + newMrr + returnedMrr + expansionMrr − contractionMrr − churnMrr +
   * (unbilledChange ?? 0)`, con centavos de redondeo. No son los mismos números que `lost`/`returned` (eventos).
   */
  openingMrr: number;
  newMrr: number;
  returnedMrr: number;
  expansionMrr: number;
  expansionCount: number;
  contractionMrr: number;
  contractionCount: number;
  churnMrr: number;
  /** (inicio + subas − bajadas de plan − bajas) ÷ inicio, fracción; null con inicio 0. En el mes en curso, a hoy. */
  nrr: number | null;
  /** Solo en el mes en curso: MRR de hoy según el catálogo − MRR de hoy según los pagos. null en los cerrados. */
  unbilledChange: number | null;
}

export interface AdminExpiring {
  userId: string;
  subscriptionId: string;
  plan: string | null;
  gateway: string | null;
  endDate: LimaDay;
  amount: number;
  autoRenewal: boolean;
  /** Ya tiene una Flow programada: no hay que cobrarle a mano. */
  scheduled: boolean;
}

export interface AdminOverview {
  generatedAt: string;
  today: LimaDay;
  mrr: { total: number; plans: number; addOns: number; extraRuc: number };
  payingCustomers: number;
  payingByGateway: { gateway: string; customers: number; mrr: number }[];
  byPlan: { plan: string; customers: number; mrr: number }[];
  overdue: { customers: number; amount: number };
  /** Planes + add-ons, sin RUC extra en ninguno de los dos lados. */
  comparable: { today: number; previousClose: number };
  collected: { month: string; plan: number; proration: number; extraRuc: number; total: number };
  /** `total` = collected + automatic. */
  projection: { collected: number; automatic: number; manualToCollect: number; renewalOff: number; total: number };
  expiring: AdminExpiring[];
  months: AdminMonth[];
  goals: { mrr: number; customers: number };
  /** T4-2: clientes y MRR por add-on. `code` null = un add-on sin código en el catálogo. */
  byAddOn: { code: string | null; name: string; customers: number; courtesyCustomers: number; mrr: number }[];
  /** T4-2: el catálogo de add-ons que se pueden ofrecer, con su precio mensual. */
  addOnCatalog: { code: string; name: string; monthlyAmount: number; active: boolean }[];
  /** T5-2: `mrr.total` × 12 (RUC extra incluido, como el KPI de MRR). */
  arr: number;
  /** T5-2: promedio de los `nrr` no nulos de los 3 meses cerrados anteriores al actual; null si ninguno. */
  nrr3m: number | null;
}

/** T5-2 — `GET admin/cohorts`: una celda por mes desde la cohorte hasta el mes en curso (este, a hoy). */
export interface AdminCohortCell {
  /** "yyyy-MM" */
  month: string;
  /** Meses desde la cohorte (0 = el mes del primer pago). */
  offset: number;
  /** Clientes de la cohorte cubiertos al cierre de ese mes. */
  active: number;
  retainedMrr: number;
  /** active ÷ size, fracción. */
  retainedPct: number;
  /** retainedMrr ÷ initialMrr, fracción (puede pasar de 1); null con initialMrr 0. */
  mrrPct: number | null;
}

export interface AdminCohort {
  /** Mes del primer pago de plan ("yyyy-MM"). */
  month: string;
  size: number;
  initialMrr: number;
  cells: AdminCohortCell[];
}

export interface AdminCohorts {
  generatedAt: string;
  today: LimaDay;
  months: number;
  /** Solo cohortes con clientes, de la más vieja a la más nueva. */
  cohorts: AdminCohort[];
}

/** Un canal de adquisición: `code` es el valor que viaja a la API; `label` es lo que se muestra. */
export interface ChannelOption {
  code: string;
  label: string;
}

export type ClientState = "PAYING" | "OVERDUE" | "COURTESY" | "LOST" | "NEVER_PAID";
export type AccessState = "OK" | "AVISO" | "BLOQUEADO";

export interface AdminClient {
  userId: string;
  state: ClientState;
  chargeInProgress: boolean;
  access: AccessState | null;
  plan: string | null;
  gateway: string | null;
  startDate: LimaDay | null;
  endDate: LimaDay | null;
  autoRenewal: boolean | null;
  mrr: number;
  /** T4-2: parte del `mrr` que viene del plan y parte que viene de los add-ons. Un ms-subscription viejo no los manda. */
  planMrr?: number;
  addOnsMrr?: number;
  /** D5-6: «Total mensual» de la ficha (plan + add-ons, sin RUC extra), sumado por el backend. Uno viejo no lo manda. */
  monthlyTotal?: number;
  /** null si nadie va a cobrar (no paga ni debe, o renovación apagada en Flow). */
  nextChargeDate: LimaDay | null;
  /** En mora: lo que debe. */
  nextAmount: number | null;
  pendingPlan: string | null;
  scheduled: { plan: string | null; startDate: LimaDay; amount: number } | null;
  addOns: { code: string; name: string; amount: number; endDate: LimaDay | null; manual: boolean }[];
  extraRucs: { activeUntil: LimaDay | null; amount: number; renewing: boolean }[];
  /** first/last/paymentsCount: pagos de plan; totalPaid suma también diferencias y RUC extra. */
  firstPaymentAt: LimaDateTime | null;
  lastPaymentAt: LimaDateTime | null;
  lastPaymentAmount: number | null;
  paymentsCount: number;
  totalPaid: number;
  lastFailedAt: LimaDateTime | null;
  checkoutAttempts: number;
  /** Id de la suscripción que se muestra: sobre ella actúa el panel. */
  subscriptionId: string | null;
  /**
   * La Flow o la Shopify que le va a cobrar; con ella no se registran pagos manuales ni se extiende la manual.
   * `gateway` ("FLOW" | "SHOPIFY") es la de ese cobro, no la de la suscripción principal; si no viene, se asume Flow.
   */
  flowCharging: { subscriptionId: string; nextChargeDate: LimaDay | null; gateway?: string | null } | null;
  /** Duración del plan de esa suscripción: la misma con la que el backend corre el período al registrar un pago. */
  durationDays?: number;
  /** T4-1: canal por el que llegó el cliente (código de `acquisitionChannels`); null = sin canal. */
  acquisitionChannel: string | null;
  /** T4-1: código del socio, solo con el canal de referidos; null en el resto. */
  acquisitionPartnerCode: string | null;
  /** E3: cuándo se programó la baja de la suscripción que se muestra (hora de Lima, sin zona); null = no hay baja. */
  cancelRequestedAt: LimaDateTime | null;
  /** E3: el motivo con que se programó la baja; null si no hay baja. */
  cancelReason: string | null;
  /** E3: solo una suscripción manual con la baja programada se puede deshacer; la de Flow no (Flow no reactiva). */
  canUndoCancel: boolean;
}

export interface AdminClients {
  generatedAt: string;
  today: LimaDay;
  /** null = la regla de acceso está apagada y `access` viene null. */
  accessDeadline: LimaDay | null;
  pilotCompanyIds: string[];
  exemptCompanyIds: string[];
  accessWithoutSubscription: AccessState | null;
  clients: AdminClient[];
  /** Tanda 2: empresas suspendidas desde el panel. */
  suspendedCompanyIds: string[];
  /** Tanda 2: exenciones y suspensiones del panel que rigen hoy (las de la variable no aparecen). */
  accessOverrides: AccessOverride[];
  /** T4-1: los canales de adquisición que se pueden elegir, en el orden en que se muestran. */
  acquisitionChannels: ChannelOption[];
}

export interface AccessOverride {
  companyId: string;
  kind: "EXEMPT" | "SUSPEND";
  /** Último día (incluido); null = sin fecha. */
  until: LimaDay | null;
  reason: string;
  createdBy: string | null;
  /** Instante (…Z). */
  createdAt: string;
}

export type ManualPaymentMethod = "YAPE" | "PLIN" | "TRANSFERENCIA" | "EFECTIVO" | "OTRO";

/** Una fila del historial de acciones del superadmin. `source` lo pone el front (la E2 suma "usuarios"). */
export interface AdminAction {
  id: string;
  /** Instante (…Z). */
  createdAt: string;
  actorUserId: string | null;
  action: string;
  targetUserId: string | null;
  companyId: string | null;
  subscriptionId: string | null;
  reason: string | null;
  detail: Record<string, unknown> | null;
  source: "suscripciones" | "usuarios";
}

// --- FEAT-37 T4-2: ofertas de add-ons. Espejo de `AdminOfferRequest` y `AdminOfferDto` de ms-subscription. ---

export type OfferChannel = "WHATSAPP" | "EMAIL" | "CALL";
/** El descuento solo se anota: no se aplica en ningún cobro. */
export type OfferDiscount = "NONE" | "TEN_PCT_FIRST_MONTH" | "FIRST_MONTH_FREE";

export interface AdminOffer {
  id: string;
  userId: string;
  /** null = la oferta no nombra una empresa. */
  companyId: string | null;
  addOnCode: string;
  channel: OfferChannel;
  discount: OfferDiscount;
  message: string;
  /** Quien hizo la oferta, en texto libre; null = sin dato. */
  responsible: string | null;
  /** Instante (…Z). */
  createdAt: string;
  /** Id del superadmin que la registró. */
  createdBy: string;
}

/** Suscripción como queda después de una acción. */
export interface AdminSubscription {
  id: string;
  userId: string;
  gateway: string | null;
  status: string | null;
  plan: string | null;
  startDate: LimaDay | null;
  endDate: LimaDay | null;
  autoRenewal: boolean | null;
}

export type AdminClientAddOn = AdminClient["addOns"][number];

/** Respuesta de cambiar el plan, deshacer el cambio, programar la baja y cortar ahora (`AdminPaymentResultDto`). */
export interface ResultadoSuscripcion {
  subscription: AdminSubscription;
  /** La diferencia que se guardó como prorrateo (solo al cambiar el plan de una manual); null en el resto. */
  payment: AdminPayment | null;
}

/**
 * Respuesta de deshacer una baja (`AdminUndoCancelResultDto`): lo que la baja había cancelado y no vuelve.
 * `scheduledFlowsNotRestored` va vacía en una baja guardada antes de que se anotaran.
 */
export interface BajaDeshecha {
  subscription: AdminSubscription;
  /** RUC extra que la baja dio de baja: el cliente los compra de nuevo. */
  rucsNotRestored: number;
  /** Flow programadas (migración FEAT-25) que la baja canceló en Flow: tampoco vuelven. */
  scheduledFlowsNotRestored: { subscriptionId: string; startDate: LimaDay }[];
}

/**
 * Qué pasaría al cambiar de plan (`AdminPlanPreviewDto`): la única fuente del texto del diálogo, el panel no calcula.
 * - `UP` (Flow): Flow cobra `chargeToday` a la tarjeta hoy; desde `effectiveOn` paga `nextTotal`.
 * - `DOWN` (Flow): rige desde `effectiveOn`; hasta ahí sigue con el plan actual.
 * - `SCHEDULED`: se reemplaza la Flow programada; su primer cobro es `effectiveOn`.
 * - `MANUAL`: rige en el acto; la diferencia, si la hay, se guarda como prorrateo.
 */
export type PlanPreviewKind = "UP" | "DOWN" | "SCHEDULED" | "MANUAL";

export interface PlanPreview {
  kind: PlanPreviewKind;
  /** Solo en `UP`; null en el resto. */
  chargeToday: number | null;
  currency: string;
  effectiveOn: LimaDay;
  /** El plan nuevo más los add-ons que siguen. */
  nextTotal: number;
  /**
   * T5-3 (solo `MANUAL`): la diferencia que sugiere el backend, (precio nuevo − actual) × días que quedan ÷ duración, con
   * 2 decimales. null al bajar de plan, sin días o en Flow. El panel la muestra y no la recalcula.
   */
  suggestedDifference?: number | null;
  /** T5-3: días que le quedan a la suscripción (de hoy al fin), entre 0 y la duración; null en Flow. */
  daysLeft?: number | null;
  /** T5-3: duración del ciclo (30 o 365 días); null en Flow. */
  durationDays?: number | null;
}

export interface AdminPayment {
  date: LimaDateTime;
  concept: "PLAN" | "PRORATION" | "RUC_EXTRA";
  amount: number;
  status: "PAID" | "PENDING" | "FAILED";
  method: string | null;
}

export interface UserSummary {
  id: string;
  name: string | null;
  surname: string | null;
  email: string;
  phoneNumber: string | null;
  companyId: string | null;
  /** `CUSTOM_…` = rol propio de una empresa. */
  roleName: string | null;
  status: boolean;
  createdAt: string | null;
  lastSignInAt: string | null;
}

export interface PlatformUsageRow {
  companyId: string;
  /** Pedidos que no son lead, anulados incluidos. */
  created: number;
  leads: number;
  worked: number;
  workedPrev: number;
  delivered: number;
  deliveredAmount: number;
  /** Último pedido que no es lead, de cualquier fecha. */
  lastOrderAt: string | null;
  /**
   * T4-2: pedidos del canal marketplace en la ventana (uso del add-on de marketplace). Un ms-ventas viejo no manda el
   * campo: ausente o null = el uso no se puede medir («—»), no 0.
   */
  marketplaceOrders?: number | null;
  /** T4-2: guías de Shalom y Olva en la ventana. null = ms-ventas no pudo leerlas: el uso se muestra «—», no 0. */
  shalomOlvaGuides: number | null;
}

export interface PlatformUsage {
  generatedAt: string;
  /** Primer y último día de la ventana de 30 días, en Lima. */
  from: LimaDay;
  to: LimaDay;
  rows: PlatformUsageRow[];
}

// --- FEAT-37 T4-1: Unit Economics. Espejo de `UnitEconomicsDto` y `UnitEconomicsInputsDto` de ms-subscription. ---
// Un `null` es «no hay dato» (falta un supuesto, no hay clientes, no hay inversión): se muestra «—», nunca 0.

/** Relación LTV/CAC: HEALTHY (≥ 3x o infinito), ACCEPTABLE (≥ 1,5x), RED (< 1,5x). */
export type UnitEconomicsHealth = "HEALTHY" | "ACCEPTABLE" | "RED";

/** Los cinco supuestos mensuales. Todos pueden faltar: un campo vacío es null, no 0. */
export interface UnitEconomicsValues {
  infraPerClient: number | null;
  /** Porcentaje de 0 a 100 del cobro. */
  gatewayPct: number | null;
  supportPerClient: number | null;
  courierOpsPerClient: number | null;
  sunatOpsPerClient: number | null;
}

export interface UnitEconomicsCostToServe {
  total: number | null;
  infra: number | null;
  gateway: number | null;
  gatewayPct: number | null;
  support: number | null;
  courierOps: number | null;
  courierOpsPerClient: number | null;
  courierCustomers: number;
  sunatOps: number | null;
  sunatOpsPerClient: number | null;
  sunatCustomers: number;
  customers: number;
  /** Mes cerrado sin foto: el prorrateo usa los add-ons de hoy. */
  addOnsFromToday: boolean;
}

export interface UnitEconomicsExtraRevenue {
  /** false = ms-ventas no respondió: los montos vienen null y la contribución no suma el extra. */
  ok: boolean;
  courierAgreements: number | null;
  mercadoPagoCommission: number | null;
  perClient: number | null;
}

export interface UnitEconomicsChurnItem {
  /** "yyyy-MM" */
  month: string;
  lost: number;
  base: number;
}

export interface UnitEconomicsChurn {
  /** Promedio de los meses que cuentan; null si ninguno cuenta. 0 = sin bajas. */
  rate: number | null;
  months: UnitEconomicsChurnItem[];
}

export interface UnitEconomicsPlanRow {
  plan: string;
  customers: number;
  mrr: number;
  arpu: number | null;
  costToServe: number | null;
  margin: number | null;
  marginPct: number | null;
  ltv: number | null;
}

export interface UnitEconomicsChannelRow {
  /** Código del canal; "NONE" = sin canal y "BLENDED" = todos juntos. */
  channel: string;
  label: string;
  /** null = inversión no cargada. */
  investment: number | null;
  newCustomers: number;
  cac: number | null;
  ltvToCac: number | null;
  ltvToCacInfinite: boolean;
}

export interface UnitEconomics {
  /** "yyyy-MM" */
  month: string;
  /** Mes en curso (parcial). */
  current: boolean;
  /** Del más nuevo al más viejo. */
  availableMonths: string[];
  payingCustomers: number;
  mrr: number;
  arpu: number | null;
  /** Mes de los supuestos que se usaron; null = no hay supuestos cargados. */
  assumptionsMonth: string | null;
  /** Los supuestos son de un mes anterior (el mes pedido no tiene fila propia). */
  assumptionsInherited: boolean;
  costToServe: UnitEconomicsCostToServe;
  margin: number | null;
  marginPct: number | null;
  extraRevenue: UnitEconomicsExtraRevenue;
  contribution: number | null;
  churn: UnitEconomicsChurn;
  lifetimeMonths: number | null;
  ltv: number | null;
  adSpendTotal: number | null;
  newCustomers: number;
  cac: number | null;
  ltvToCac: number | null;
  /** CAC 0 con LTV conocido: el ratio es infinito (`ltvToCac` viene null). */
  ltvToCacInfinite: boolean;
  health: UnitEconomicsHealth | null;
  paybackMonths: number | null;
  /** Contribución ≤ 0: el CAC no se recupera nunca. */
  paybackNever: boolean;
  /** null = mes cerrado sin foto. */
  byPlan: UnitEconomicsPlanRow[] | null;
  byChannel: UnitEconomicsChannelRow[];
  withoutChannel: UnitEconomicsChannelRow;
  blended: UnitEconomicsChannelRow;
  newWithoutChannelUserIds: string[];
}

export interface UnitEconomicsAdSpend {
  channel: string;
  amount: number;
}

export interface UnitEconomicsInputs {
  /** "yyyy-MM" */
  month: string;
  /** La fila propia del mes; null si todavía no se cargó. */
  values: UnitEconomicsValues | null;
  /** Mes del que se heredarían los supuestos si no hay fila propia. */
  inheritedFrom: string | null;
  inherited: UnitEconomicsValues | null;
  /** Solo los canales con inversión cargada: la inversión no se hereda. */
  adSpend: UnitEconomicsAdSpend[];
  updatedBy: string | null;
  /** Instante (…Z). */
  updatedAt: string | null;
  channels: ChannelOption[];
}

/** Respuesta de `PUT /clients/{userId}/acquisition`. */
export interface AcquisitionChange {
  userId: string;
  channel: string;
  partnerCode: string | null;
  /** Instante (…Z). */
  updatedAt: string;
}

// --- FEAT-37 E2: alta completa del cliente (cuenta del dueño, suscripción manual, empresa, link para la clave). ---

/**
 * Una cuenta que coincide con la búsqueda del paso 1. Espejo de `UserLookupDto` de ms-auth
 * (`GET /api/v1/auth/admin/users/lookup`). No trae documento ni teléfono. Una cuenta con `active = false` no se puede usar.
 */
export interface CuentaEncontrada {
  id: string;
  name: string | null;
  surname: string | null;
  email: string;
  /** Ojo: se llama `roleName` (como en `UserSummary`), no `role`. */
  roleName: string | null;
  /** null = la cuenta no tiene empresa todavía. */
  companyId: string | null;
  /** Instante (…Z). */
  createdAt: string | null;
  active: boolean;
}

/** Los cinco datos del dueño de una cuenta nueva (los pide el backend solo sin `existingUserId`). */
export interface DatosDueño {
  email: string;
  firstName: string;
  lastName: string;
  document: string;
  phone: string;
}

/**
 * Cuerpo de `POST /api/v1/auth/admin/owners` (`AdminOwnerRequest` de ms-auth). Con `existingUserId` el backend ignora
 * los datos del dueño y nunca cambia los de esa cuenta: por eso van solo `requestId` y `existingUserId`.
 */
export type AsegurarDueñoBody =
  | { requestId: string; existingUserId: string }
  | ({ requestId: string } & DatosDueño);

/** Respuesta de `POST /owners` (`AdminOwnerResponse`). `created` es true solo si esta solicitud creó la cuenta. */
export interface DueñoAsegurado {
  userId: string;
  created: boolean;
  /** Rol de la cuenta tras el paso (hoy ADMINISTRADOR). */
  role: string | null;
}

/** Respuesta de `POST /users/{id}/invite` (`AdminInviteResponse`). Nunca trae el link ni el token. */
export interface InvitacionEnviada {
  /** Correo al que se mandó. null solo si es la repetición de un envío viejo sin ese dato. */
  sentTo: string | null;
  /** Instante (…Z) en que vence el link (72 h). */
  expiresAt: string | null;
}

/**
 * Cuerpo de `POST /subscriptions/admin/clients/{userId}/manual-subscription` (`AdminManualSubscriptionRequest` de
 * ms-subscription). `payment` null = cortesía: entonces `courtesyUntil` y `reason` son obligatorios.
 */
export interface AltaSuscripcionBody {
  requestId: string;
  /** Id (uuid) del plan, no su nombre. */
  planId: string;
  /** Inicio; null o ausente = hoy. No puede ser futuro ni de hace más de 60 días. */
  startDate?: LimaDay | null;
  /**
   * Add-ons con el monto pactado (mayor que 0). Sin repetir códigos. D5-6: `amount` null = el de catálogo del ciclo del
   * plan (lo pone el backend; 12 × el mensual en un anual).
   */
  addOns: { code: string; amount: number | null }[];
  /** El pago que ya recibió el superadmin; null = cortesía. */
  payment: { amount: number; paidOn: LimaDay; method: ManualPaymentMethod; operation?: string | null } | null;
  /** Solo en cortesía: último día (de hoy a 92 días). */
  courtesyUntil?: LimaDay | null;
  /** Motivo (hasta 500). Obligatorio en cortesía. */
  reason?: string | null;
  /** Por dónde llegó el cliente (tanda 4): `channel` es un código de `acquisitionChannels`. */
  acquisition: { channel: string; partnerCode?: string | null };
}

/**
 * T5-3 (alta anual): el backend avisa, sin bloquear, si un add-on pago de un plan anual parece mensual (vale menos de 6 × su
 * mensual de catálogo). `message` ya viene armado.
 */
export interface AvisoAlta {
  code: string;
  addOnCode?: string | null;
  amount?: number | null;
  expectedAnnual?: number | null;
  message: string;
  /**
   * D5-6 (vistas previas): true = la acción lo rechazaría con un 422 de este mismo código y texto. Las acciones solo
   * devuelven avisos que no bloquean.
   */
  blocking?: boolean;
}

// FEAT-37 D5-6 — vistas previas de los diálogos (regla de oro: el navegador no calcula plata ni fechas de plata). Las
// arma ms-subscription con las mismas funciones que la acción; no escriben nada. Montos en soles con 2 decimales.

/** Alta manual: montos, total, total por mes y período. `period.end` null = cortesía sin fecha. */
export interface VistaPreviaAlta {
  currency: string;
  plan: string;
  durationDays: number;
  annual: boolean;
  planAmount: number;
  /** `amount` = el escrito o, vacío, `catalogAmount` (el de catálogo del ciclo del plan). */
  addOns: { code: string; name: string; amount: number; catalogAmount: number }[];
  /** Plan + add-ons: el monto sugerido del pago. */
  total: number;
  perMonth: number;
  courtesy: boolean;
  period: { start: LimaDay; end: LimaDay | null };
  warnings: AvisoAlta[];
}

/** Cuerpo de la vista previa del alta: el del alta, con los montos opcionales. */
export interface VistaPreviaAltaBody {
  planId: string;
  startDate: LimaDay | null;
  addOns: { code: string; amount: number | null }[];
  payment: { paidOn: LimaDay | null } | null;
  courtesyUntil: LimaDay | null;
}

/** Registrar pago: el próximo cobro (null en un extra) y lo que cubre si renueva (null si no renueva o es extra). */
export interface VistaPreviaPago {
  currency: string;
  kind: TipoPago;
  suggestedAmount: number | null;
  coverage: { from: LimaDay; to: LimaDay } | null;
  durationDays: number;
  warnings: AvisoAlta[];
}

/** Agregar add-on: lo que se guardaría por ciclo y por mes. */
export interface VistaPreviaAddOn {
  code: string;
  name: string;
  durationDays: number;
  annual: boolean;
  chargedBy: "MANUAL" | "FLOW" | "COURTESY";
  catalogAmount: number;
  amount: number;
  perMonth: number;
  warnings: AvisoAlta[];
}

/** Quitar add-on: `immediate` = se quita hoy (`lastDay` null); si no, rige hasta `lastDay`. */
export interface VistaPreviaQuitarAddOn {
  code: string;
  name: string;
  flow: boolean;
  immediate: boolean;
  lastDay: LimaDay | null;
}

/** Baja y cortar ahora: `immediate` = sin días pagados (la baja rige hoy); `lostDays` = los que se pierden al cortar. */
export interface VistaPreviaBaja {
  endDate: LimaDay | null;
  immediate: boolean;
  lostDays: number;
  durationDays: number;
}

/** Respuesta de la suscripción manual (`AdminPaymentResultDto`): `payment` es null en una cortesía. */
export interface AltaSuscripcionResultado {
  subscription: AdminSubscription;
  payment: AdminPayment | null;
  /** T5-3: solo si hay algo que avisar; sin avisos la clave no viene. */
  warnings?: AvisoAlta[];
}

/** T5-3 (D5-22): «Registrar pago» como renovación (concepto PLAN, puede correr la fecha) o pago extra (PRORATION, no renueva). */
export type TipoPago = "RENEWAL" | "EXTRA";

/** Datos de la empresa del alta. El servicio los manda con los nombres de `CreateCompanyDto` de ms-company. */
export interface AltaEmpresaBody {
  /** El dueño (`user_id`): ms-company le pide permiso a ms-auth. */
  userId: string;
  name: string;
  /** Va como `cuit` (en ms-company es opcional). */
  ruc: string | null;
  /** Va como `billing_address`. */
  billingAddress: string;
  phone: string;
  /** Va como `billing_email`. */
  billingEmail: string;
}

/** Cómo salió un paso posterior al guardado de la empresa. */
export type PasoEmpresa = "ok" | "failed";

/**
 * Respuesta de `POST /company` (`CompanyService.create` de ms-company). La empresa ya está guardada aunque
 * `ownerSync` o `warehouse` sean `failed`: repetir la misma llamada completa lo que falló.
 */
export interface EmpresaAltaCreada {
  id: string;
  name: string;
  /** Tienda por defecto; ausente si no se pudo crear. */
  store_id?: string;
  /** Vincular la empresa al dueño en ms-auth. */
  ownerSync: PasoEmpresa;
  /** Asociar la tienda a su almacén principal en ms-logistics. */
  warehouse: PasoEmpresa;
}

// --- FEAT-37 T3-4: acciones sobre usuarios (`/api/v1/auth/admin/users/{id}/...` de ms-auth). ---

/** Respuesta de `POST /users/{id}/status`. En una repetición es lo que se hizo entonces, no el estado de hoy. */
export interface EstadoCambiado {
  userId: string;
  active: boolean;
}

/** Respuesta de `PUT /users/{id}/role`. `ownerChanged`: cambió quién administra la empresa de la cuenta. */
export interface RolCambiado {
  userId: string;
  role: string;
  ownerChanged: boolean;
}

/** Respuesta de `POST /users/{id}/password-link`. El panel nunca ve el link: solo el correo enmascarado (`j•••@dominio.com`). */
export interface LinkContrasenaEnviado {
  sentTo: string;
}

/**
 * Cuerpo de `PUT /users/{id}/profile`. Solo va lo que cambió: un campo que no viene no se toca, y uno en blanco da
 * 400 `INVALID_FIELD`. `reason` es obligatorio (queda en el historial).
 */
export interface PerfilBody {
  requestId: string;
  reason: string;
  name?: string;
  surname?: string;
  phoneNumber?: string;
  identityDocument?: string;
  address?: string;
  district?: string;
}

/**
 * Respuesta de `GET /users/{id}/profile` (solo superadmin): los datos que `PUT /profile` edita. Sirve para llenar «Editar»
 * también con una cuenta de rol propio de la empresa (`GET /user/{id}` le da 404 al superadmin). Los valores pueden ser null.
 */
export interface PerfilUsuario {
  id: string;
  name: string | null;
  surname: string | null;
  phoneNumber: string | null;
  identityDocument: string | null;
  address: string | null;
  district: string | null;
}

// --- FEAT-37 T5-1: `GET /subscriptions/admin/insights`. Espejo de `AdminInsightsDto` e `InsightsTypes` de ms-subscription. ---
// Todo llega calculado, «listo para pintar»: el panel no une fuentes ni evalúa reglas, estados, add-ons, avisos ni
// conteos. Lo que depende de una fuente en ERROR llega como null («—») o como regla «sin-datos», nunca como 0.

/** Las fuentes que junta el backend. `subscriptions` es la propia de ms-subscription: si cae, cae la respuesta entera. */
export type FuenteInsights = "subscriptions" | "companies" | "users" | "usage" | "sunat" | "sunatProblems" | "integrations";
export type EstadoFuente = "OK" | "ERROR";

/** Activa: ingreso en 7 días o trabajados > 0 · Fría: 8 a 30 días sin trabajar · Abandonada: más de 30 o nunca. */
export type UsageState = "ACTIVA" | "FRIA" | "ABANDONADA";
/** El acceso de la empresa con sus excepciones (suspendida gana a todo); null = sin fecha límite o sin empresa. */
export type AccessLabel = "Suspendida" | "Exenta" | "OK" | "Aviso" | "Bloqueado";
export type EstadoAddOn = "CONTRATADO" | "SIN_COBRAR" | "NO_TIENE" | "PROXIMAMENTE";
/** Las filas del catálogo del jefe, en su orden. */
export type ClaveAddOn = "courier" | "sunat" | "marketplace" | "ia" | "crm" | "pay";
/** De dónde sale el dato de una regla: lo que falta cuando queda «sin-datos». */
export type FuenteSenal = "usuarios" | "uso" | "sunat" | "addons" | "precios";

/** La empresa de la fila, solo con lo que el backend usa. Teléfono, tiendas y cuestionario siguen en `GET /company`. */
export interface InsightsCompany {
  id: string;
  name: string | null;
  userId: string | null;
  cuit: string | null;
  createdAt: string | null;
}

/** Una integración de la fila. `name` y `cut` («entra en el corte de INTEGRATIONS_ENFORCEMENT») los arma el backend. */
export interface InsightsIntegration {
  code: string;
  group: string | null;
  /** Instante; null = sin dato (SUNAT trae `detail` en su lugar). */
  lastActivity: string | null;
  /** Solo SUNAT: «12 comprobantes en 30 días». */
  detail: string | null;
  name: string;
  cut: boolean;
}

/** Un add-on de un cliente: la fila del catálogo aplanada, con su estado, su uso de 30 días y lo que deja por mes. */
export interface InsightsAddOn {
  key: ClaveAddOn;
  label: string;
  icon: string;
  /** null = no existe en el catálogo (POWIP Payment). */
  code: string | null;
  /** Precio mensual del catálogo; null = sin precio. */
  monthlyPrice: number | null;
  /** false = sin producto activo en el catálogo. */
  active: boolean;
  status: EstadoAddOn;
  /** Uso real en 30 días; null = no se puede medir. */
  usage: number | null;
  /** «12 guías / 30 d» o «—». */
  usageText: string;
  /** Solo en Contratado el monto por mes; 0 en un add-on regalado; null en el resto. */
  monthlyIncome: number | null;
  /** Contratado con uso medido en 0: «No lo usa». */
  notUsed: boolean;
  /** Tiene un uso que se mide y no llegó. */
  usageUnknown: boolean;
  /** El cliente tiene el add-on (con cobro o regalado). */
  owned: boolean;
  /** Activo, con precio mayor que 0 y sin el add-on: se le puede ofrecer. */
  offerable: boolean;
}

/** Una regla que se cumple, con el dato que la prueba («sin ingresos hace 21 días»). */
export interface InsightsSignal {
  rule: string;
  detail: string;
}

/** Una regla con su resultado. `source` y `scope` solo con «sin-datos» (la fuente entera falta, o solo lo de esta fila). */
export interface InsightsRule {
  id: string;
  type: "riesgo" | "oportunidad";
  rule: string;
  status: "cumple" | "no" | "sin-datos";
  source: FuenteSenal | null;
  scope: "fuente" | "fila" | null;
  signals: InsightsSignal[];
}

/** Las señales de una fila. `count` cuenta REGLAS que se cumplen (dos add-ons sin uso son una regla y dos señales). */
export interface InsightsSignals {
  risk: InsightsSignal[];
  opportunities: InsightsSignal[];
  rules: InsightsRule[];
  count: { risk: number; opportunities: number };
}

/** Una fila de Clientes: una por empresa, más una por quien tiene suscripción y ninguna empresa (`key` = `user:<id>`). */
export interface InsightsRow {
  key: string;
  companyId: string | null;
  name: string;
  company: InsightsCompany | null;
  ownerId: string | null;
  owner: UserSummary | null;
  team: UserSummary[];
  /** El mismo cliente de `admin/clients`; null = sin suscripción. */
  client: AdminClient | null;
  acquisitionChannel: string | null;
  /** null = no llegaron las suscripciones. */
  state: ClientState | null;
  exempt: boolean;
  suspended: boolean;
  /** Baja programada (sigue con acceso hasta su fin): la ficha no ofrece cobrar, extender ni cambiar el plan. */
  cancelScheduled: boolean;
  /** Exenciones y suspensiones del panel que rigen hoy para su empresa. */
  overrides: AccessOverride[];
  access: AccessLabel | null;
  /** null = no se sabe (el bloque no llegó o la fila no tiene empresa); [] = no tiene nada conectado. */
  integrations: InsightsIntegration[] | null;
  /** Tiene conectada una integración del corte y su acceso está bloqueado (o suspendida). */
  connectedWithoutAccess: boolean;
  paidWithoutCompany: boolean;
  /** Paga con Flow o Shopify, con la renovación apagada y sin baja programada. */
  renewalOff: boolean;
  usage: PlatformUsageRow | null;
  usageKnown: boolean;
  lastSignInAt: string | null;
  signInKnown: boolean;
  usageState: UsageState | null;
  /** Abandonada y con pedidos o leads en 30 días: «Recibe pedidos y nadie entra». */
  receivesNobodyEnters: boolean;
  /** null = el catálogo de add-ons no llegó. */
  addOns: InsightsAddOn[] | null;
  signals: InsightsSignals;
}

/** Una fila de «Add-ons de la red». En una «Próximamente» todo es null («—»). */
export interface InsightsNetworkRow {
  key: ClaveAddOn;
  label: string;
  icon: string;
  code: string | null;
  comingSoon: boolean;
  customers: number | null;
  /** Clientes con el add-on ÷ dueños que pagan (D5-2); null si no paga nadie. */
  pct: number | null;
  /** null = el uso no se puede medir. */
  usedBy: number | null;
  income: number | null;
  businesses: string[];
}

/** Un add-on de una fila: `addOnKey` es la clave de la fila del catálogo. */
export interface InsightsPair {
  rowKey: string;
  addOnKey: ClaveAddOn;
}

export interface InsightsOpportunity extends InsightsPair {
  /** El precio mensual del catálogo: lo que sumaría al MRR. */
  mrr: number;
}

/** La red de add-ons de Oportunidades. «Con add-ons» y el porcentaje cuentan dueños (D5-2); las listas, filas. */
export interface InsightsNetwork {
  payingOwners: number;
  /** Las filas que pagan, por nombre. */
  payingRowKeys: string[];
  withAddOns: number;
  withAddOnsPct: number | null;
  totalAddOns: number;
  rows: InsightsNetworkRow[];
  /** Cada add-on a la venta de cada fila que paga (lo que va al Excel). */
  pairs: InsightsPair[];
  unbilled: InsightsPair[];
  notUsed: InsightsPair[];
  /** Algún add-on con uso medible no trae su uso: las dos listas pueden quedarse cortas. */
  usageUnknown: boolean;
  /** Lo mismo, solo entre quienes tienen ese add-on. */
  usageUnknownAmongOwners: boolean;
  /** Ordenadas de más a menos MRR y por nombre. */
  opportunities: InsightsOpportunity[];
  potentialMrr: number;
  /** «Alertas proactivas»: filas con riesgo u oportunidad, ordenadas por reglas que cumplen. */
  proactive: { rowKeys: string[]; missingData: boolean };
}

/** Un aviso de «Qué atender hoy», con el texto ya armado. El de servicios caídos lo suma el front (D5-4). */
export interface InsightsAlert {
  id: string;
  tone: "bad" | "warn" | "info";
  text: string;
  href: string;
  count: number;
  amount: number | null;
}

/** Los chips de Clientes (y los dos filtros de enlace). null = falta una fuente que el chip necesita: «—». */
export type ChipClientes =
  | "todos"
  | "pagan"
  | "mora"
  | "se-fueron"
  | "sin-plan"
  | "cortesia"
  | "sin-empresa"
  | "sin-canal"
  | "suspendidas"
  | "conectada-sin-acceso"
  | "en-riesgo"
  | "con-oportunidad"
  | "renovacion-apagada"
  | "baja-programada";

export type InsightsFilterCounts = Record<ChipClientes, number | null> & {
  uso: Record<"activa" | "fria" | "abandonada" | "recibe-sin-uso", number>;
  exentas: number;
};

/** Las constantes con las que calcula el backend: los textos de ayuda no tienen su propia copia. */
export interface InsightsThresholds {
  daysWithoutSignIn: number;
  dropPct: number;
  minPrevOrders: number;
  minAccountDaysAddOn: number;
  activeDays: number;
  coldDays: number;
  alertWindowDays: number;
}

export interface AdminInsights {
  generatedAt: string;
  today: LimaDay;
  sources: Record<FuenteInsights, EstadoFuente>;
  thresholds: InsightsThresholds;
  /** La ayuda («?») de «En riesgo», con las mismas constantes. */
  riskHelp: string;
  /** Ordenadas como Clientes: MRR de mayor a menor y nombre. */
  rows: InsightsRow[];
  network: InsightsNetwork;
  /** «Qué atender hoy» sin el aviso de servicios caídos. */
  alerts: InsightsAlert[];
  filterCounts: InsightsFilterCounts;
}

// ---------------------------------------------------------------------------------------------------------------
// T5-7 · Paginación por el servidor: Clientes (`admin/insights` con `page`), la ficha (`admin/insights/{key}`), el
// historial con cursor (ms-subscription y ms-auth), Usuarios (ms-auth `admin/users`) y los pagos de la ficha.
// ---------------------------------------------------------------------------------------------------------------

/** El pie de una lista paginada. `page_size` es "all" solo cuando Clientes se pidió entero (el Excel). */
export interface PageMeta {
  page: number;
  page_size: number | "all";
  total: number;
}

export interface PaginaConMeta<T> {
  data: T[];
  meta: PageMeta;
}

/** Una página del historial: `nextCursor` null = no hay más en esa fuente. */
export interface PaginaCursor<T> {
  data: T[];
  nextCursor: string | null;
}

/** Las columnas por las que Clientes ordena en el servidor (los `id` de las columnas de la tabla). */
export type OrdenClientes =
  | "empresa"
  | "estado"
  | "senales"
  | "plan"
  | "mrr"
  | "vence"
  | "pago"
  | "uso"
  | "ingreso"
  | "trabajados"
  | "integraciones";

export type UsoClientes = "activa" | "fria" | "abandonada" | "recibe-sin-uso";

/** Lo que pide la tabla de Clientes. null / "" / false = sin ese filtro (no se manda). */
export interface ParamsClientes {
  page: number;
  pageSize: number | "all";
  filtro: ChipClientes | null;
  uso: UsoClientes | null;
  exentas: boolean;
  q: string;
  sort: OrdenClientes | null;
  dir: "asc" | "desc";
}

/** `admin/insights` con `page`: solo las filas de la página; `filterCounts`, `network` y `alerts` sobre el total. */
export interface AdminInsightsPagina extends AdminInsights {
  meta: PageMeta;
}

/** Una empresa del mismo dueño (para «Cortar ahora»). El backend no manda su exención ni su suspensión. */
export interface EmpresaDelDueño {
  key: string;
  companyId: string;
  name: string;
}

/** `admin/insights/{key}`: la fila de un cliente sin pedir la lista. 404 `CLIENT_NOT_FOUND`; 503 `SOURCE_UNAVAILABLE`. */
export interface AdminInsightsFicha {
  generatedAt: string;
  today: LimaDay;
  sources: Record<FuenteInsights, EstadoFuente>;
  thresholds: InsightsThresholds;
  riskHelp: string;
  row: InsightsRow;
  ownerCompanies: EmpresaDelDueño[];
}

/** Los filtros del historial que resuelve el servidor. `q` busca solo en el motivo. */
export interface FiltroHistorial {
  acciones: string[];
  actorId: string | null;
  /** El cliente: su dueño y su empresa (el servidor junta las dos, como en la ficha). */
  userId: string | null;
  companyId: string | null;
  q: string;
}

/** Lo que pide la tabla de Usuarios. `rol` "propio" = cualquier `CUSTOM_…`; `companyId` "none" = sin empresa. */
export interface ParamsUsuarios {
  page: number;
  pageSize: number;
  rol: string | null;
  estado: "activo" | "inactivo" | null;
  companyId: string | null;
  q: string;
}

// ---------------------------------------------------------------------------------------------------------------
// T5-4 · Perfil 360: ms-ventas `GET /order-header/summary/company/:companyId/profile?days=30` (solo superadmin)
// ---------------------------------------------------------------------------------------------------------------

/** Una ventana de días de Lima, hoy incluido. */
export interface VentanaDias {
  from: LimaDay;
  to: LimaDay;
  days: number;
}

export interface CourierDelPerfil {
  /** null = pedidos sin courier («Sin courier»). */
  key: string | null;
  label: string;
  /** Los rechazados cuentan como pedidos del courier. */
  orders: number;
  delivered: number;
  rejected: number;
  /** Entregados ÷ terminados; null sin pedidos terminados. */
  deliveryRate: number | null;
}

export interface SkuDelPerfil {
  sku: string;
  name: string | null;
  units: number;
  amount: number;
}

/**
 * La operación de una empresa en la ventana, ya calculada (D5-12 a D5-14): tasas sobre terminados (entregados +
 * rechazados) de los pedidos creados en la ventana; ticket bruto = GMV ÷ pedidos; COD siempre de `cod.days` días.
 */
export interface CompanyProfile {
  companyId: string;
  generatedAt: string;
  window: VentanaDias;
  gmv: number;
  orders: number;
  /** null sin pedidos. */
  ticket: number | null;
  perDay: number;
  delivered: number;
  rejected: number;
  inTransit: number;
  deliveryRate: number | null;
  returnRate: number | null;
  cod: { inTransit: number; deliveredUnpaid: number; advances: number; days: number };
  couriers: CourierDelPerfil[];
  /** Hasta 10, sin líneas de servicio. */
  topSkus: SkuDelPerfil[];
  skusSold: number;
}

// ---------------------------------------------------------------------------------------------------------------
// T5-6 · Operación de red: ms-ventas `GET /order-header/summary/platform/cod` y `/fraud` (solo superadmin)
// ---------------------------------------------------------------------------------------------------------------

/** Saldos contra entrega (en soles) y cuántos pedidos los forman. `outstanding` = en tránsito + entregado sin cobrar. */
export interface CodSaldos {
  inTransit: number;
  inTransitOrders: number;
  deliveredUnpaid: number;
  deliveredUnpaidOrders: number;
  deliveredUnpaidOver14d: number;
  deliveredUnpaidOver14dOrders: number;
  outstanding: number;
}

export interface CodDeEmpresa extends CodSaldos {
  companyId: string;
  advances: number;
  advanceOrders: number;
}

export interface CodDeCourier extends CodSaldos {
  /** null = pedidos sin courier («Sin courier»). */
  key: string | null;
  label: string;
}

/** COD de toda la red (60 s de caché en ms-ventas): solo empresas y couriers con algo por cobrar, de mayor a menor. */
export interface PlatformCod {
  generatedAt: string;
  window: VentanaDias;
  thresholds: { windowDays: number; staleDays: number; minBalance: number };
  totals: { inTransit: number; deliveredUnpaid: number; deliveredUnpaidOver14d: number; advances: number };
  companies: CodDeEmpresa[];
  couriers: CodDeCourier[];
}

export interface FraudThresholds {
  companyWindowDays: number;
  companyMinFinished: number;
  companyDeliveryGapPoints: number;
  /** Fracción (0,4 = 40 %). */
  companyMaxReturnRate: number;
  shopifyWindowDays: number;
  crossCompanyWindowDays: number;
  crossCompanyMinRejections: number;
  crossCompanyMinCompanies: number;
  openOrdersWindowDays: number;
}

/** F-2: empresa con rechazo fuera de lo normal. `reason` es el motivo en una línea, ya armado. */
export interface FraudeEmpresa {
  rule: string;
  companyId: string;
  finished: number;
  delivered: number;
  rejected: number;
  deliveryRate: number | null;
  returnRate: number | null;
  gapPoints: number | null;
  reason: string;
}

/** F-3: pedidos cancelados por Shopify como fraude, por empresa. */
export interface FraudeShopify {
  rule: string;
  companyId: string;
  orders: number;
  amount: number;
  lastAt: string | null;
  reason: string;
}

/** F-1: el mismo comprador (teléfono enmascarado) que rechaza en varias empresas. Nunca trae el teléfono entero. */
export interface FraudeComprador {
  rule: string;
  maskedPhone: string;
  companies: number;
  rejections: number;
  deliveries: number;
  lastRejectionAt: string | null;
  openOrdersCount: number;
  openOrders: { companyId: string; orderNumber: string | null; status: string; createdAt: string }[];
  reason: string;
}

/** Señales de riesgo de la red (10 min de caché). F-1 sale apagada por variable (`crossCompany.enabled` false). */
export interface PlatformFraud {
  generatedAt: string;
  thresholds: FraudThresholds;
  network: { medianDeliveryRate: number | null; companiesMeasured: number };
  companyRejections: { window: VentanaDias; rows: FraudeEmpresa[] };
  shopifyFraud: { window: VentanaDias; rows: FraudeShopify[] };
  crossCompany: { enabled: false } | { enabled: true; window: VentanaDias; rows: FraudeComprador[] };
}

// ---------------------------------------------------------------------------------------------------------------
// T5-3 · Activación: ms-subscription `GET|PATCH /subscriptions/admin/onboarding…` y ms-auth `GET /auth/admin/platform-admins`
// ---------------------------------------------------------------------------------------------------------------
// El backend deduce los cuatro pasos, el estado, los días y las alertas: el panel pinta lo que llega.

/**
 * PAYMENT → ACCOUNT → INTEGRATION → TRAINING → READY (la cola), ACTIVE, DISCARDED, LEGACY (activo antes del checklist) y
 * OLD_UNPAID (registrado sin pagar fuera de la ventana y sin responsable).
 */
export type EstadoActivacion =
  | "PAYMENT"
  | "ACCOUNT"
  | "INTEGRATION"
  | "TRAINING"
  | "READY"
  | "ACTIVE"
  | "DISCARDED"
  | "LEGACY"
  | "OLD_UNPAID";

/** Los cuatro pasos, en el orden del checklist. */
export type PasoChecklist = "PAYMENT" | "ACCOUNT" | "INTEGRATION" | "TRAINING";

/** `NO_DATA`: la fuente no respondió; no cuenta como hecho. */
export type EstadoPaso = "DONE" | "PENDING" | "NO_DATA";

/** Un paso: `text` es lo que se muestra («cortesía hasta 15-12», «link vencido el 05-12»); `date` es la fecha del texto. */
export interface PasoActivacion {
  status: EstadoPaso;
  code: string;
  text: string;
  date: LimaDay | null;
}

export interface AlertaActivacion {
  code: string;
  text: string;
}

export interface MarcaActivacion {
  /** Instante (…Z). */
  at: string;
  byName: string | null;
  /** Solo en el descarte. */
  reason: string | null;
}

export interface FilaActivacion {
  userId: string;
  /** Nombre y apellido del dueño; null si Auth no respondió. */
  name: string | null;
  email: string | null;
  phoneNumber: string | null;
  companyId: string | null;
  /** null si la empresa no llegó o no tiene: el panel lo busca en las filas de insights. */
  companyName: string | null;
  /** El estado comercial de Clientes; null = sin suscripción. */
  clientState: ClientState | null;
  plan: string | null;
  gateway: string | null;
  acquisitionChannel: string | null;
  entryDate: LimaDay;
  /** De la entrada a la activación o a hoy. */
  days: number;
  paidOn: LimaDay | null;
  state: EstadoActivacion;
  steps: { payment: PasoActivacion; account: PasoActivacion; integration: PasoActivacion; training: PasoActivacion };
  /** Los pasos que faltan para activar (también los «sin datos»), en orden. */
  missing: PasoChecklist[];
  /** Solo en la cola (PAYMENT a READY). */
  alerts: AlertaActivacion[];
  responsible: { userId: string; name: string | null; since: string | null } | null;
  training: { date: LimaDay; byName: string | null; note: string | null; recordedAt: string | null } | null;
  integrationWaiver: { at: string; byName: string | null; reason: string | null } | null;
  activated: MarcaActivacion | null;
  discarded: MarcaActivacion | null;
}

/** Las fuentes que junta la Activación; una en ERROR deja sus pasos «sin datos». */
export type FuenteActivacion = "subscriptions" | "companies" | "users" | "onboardingUsers" | "integrations" | "sunat";

export interface UmbralesActivacion {
  noPayment: number;
  noCompany: number;
  noIntegration: number;
  noTraining: number;
  tooLong: number;
  window: number;
  trainingMaxDaysBack: number;
}

/** `GET admin/onboarding?estado=&dias=`. `counts` cuenta todos los estados sin filtro; `outOfTime`, la cola con alertas. */
export interface AdminOnboarding {
  generatedAt: string;
  today: LimaDay;
  since: LimaDay;
  windowDays: number;
  sources: Partial<Record<FuenteActivacion, EstadoFuente>>;
  thresholds: UmbralesActivacion;
  counts: Partial<Record<EstadoActivacion, number>>;
  outOfTime: number;
  rows: FilaActivacion[];
}

/** `GET admin/onboarding/{userId}` y la respuesta de cada escritura. */
export interface AdminOnboardingDetail {
  generatedAt: string;
  today: LimaDay;
  since: LimaDay;
  sources: Partial<Record<FuenteActivacion, EstadoFuente>>;
  thresholds: UmbralesActivacion;
  row: FilaActivacion;
}

/** `PATCH admin/onboarding/{userId}`: al menos una de las tres partes; una parte ausente no se toca. */
export interface CambioActivacion {
  requestId: string;
  /** `userId` null = quitar; el propio = «Tomar»; otro = «Reasignar» (con `name`). */
  responsible?: { userId: string | null; name?: string | null };
  training?: { done: boolean; date?: LimaDay | null; note?: string | null };
  integrationWaiver?: { waived: boolean; reason?: string | null };
}

/** `GET /api/v1/auth/admin/platform-admins`: los superadmins activos, por nombre (nunca el correo). */
export interface PlatformAdmin {
  id: string;
  name: string | null;
}

// ---------------------------------------------------------------------------------------------------------------
// T5-5 · Facturas SaaS internas (ms-subscription, `admin/invoices`) y recordatorios de cobro (`admin/billing-reminders`)
// ---------------------------------------------------------------------------------------------------------------

/** Lo que se muestra de una factura, derivado al leer: VENCIDA = guardada PENDING con el vencimiento pasado (en Lima). */
export type EstadoFactura = "PENDING" | "OVERDUE" | "PAID" | "VOID";

export interface LineaFactura {
  /** PLAN, ADDON, PRORATION, EXTRA o RUC_EXTRA. */
  type: string;
  /** El código del add-on, o null. */
  code: string | null;
  name: string;
  amount: number;
}

/** Una factura SaaS interna (`AdminInvoiceDto`). Los montos incluyen IGV: `total = taxableBase + igv`. */
export interface FacturaSaas {
  id: string;
  /** Número interno `PW-000123`: no es el comprobante SUNAT. */
  number: string;
  subscriptionId: string | null;
  userId: string | null;
  companyId: string | null;
  /** MANUAL o FLOW. */
  gateway: string | null;
  /** PLAN, PRORATION o RUC_EXTRA. */
  kind: string;
  periodStart: LimaDay | null;
  periodEnd: LimaDay | null;
  issuedOn: LimaDay | null;
  dueOn: LimaDay | null;
  currency: string;
  expectedTotal: number | null;
  total: number;
  taxableBase: number;
  igv: number;
  igvRate: number | null;
  pricesIncludeIgv: boolean | null;
  lines: LineaFactura[];
  /** Lo guardado: PENDING, PAID o VOID. */
  status: string;
  /** Lo que se muestra (derivado): PENDING, OVERDUE, PAID o VOID. */
  state: EstadoFactura | string;
  stateText: string | null;
  /** Solo en OVERDUE. */
  daysOverdue: number | null;
  paidAt: string | null;
  paymentId: string | null;
  method: string | null;
  operation: string | null;
  voucherUrl: string | null;
  voidReason: string | null;
  voidedAt: string | null;
  /** Vacío o NOT_SENT = sin emitir. T5-5b suma DRY_RUN, MISSING_DATA, SENT, ACCEPTED y REJECTED. */
  sunatStatus: string | null;
  sunatSeries: string | null;
  sunatNumber: string | null;
  createdAt: string | null;
  // T5-5b (emisión SUNAT). Opcionales: un backend sin T5-5b no los manda.
  /** "01" factura o "03" boleta. */
  sunatDocumentType?: string | null;
  /** El comprobante en ms-sunat: con uno, la factura ya fue a SUNAT. */
  sunatDocumentId?: string | null;
  /** El último motivo, `CÓDIGO: texto` (en MISSING_DATA, qué falta; en REJECTED, por qué). */
  sunatError?: string | null;
  /** Solo en REJECTED: true = el job la vuelve a intentar solo. */
  sunatRetryable?: boolean | null;
  sunatAttempts?: number | null;
  sunatUpdatedAt?: string | null;
  /** El JSON que se mandó (o se armó en dry-run), para revisarlo. */
  sunatPayload?: unknown;
}

/** `SAAS_INVOICE_SUNAT_MODE` (T5-5b): off (no se emite), dry-run (se arma el JSON y no se manda) u on. */
export type ModoSunat = "off" | "dry-run" | "on";

/** «Por cobrar» (todas las PENDING, vencidas incluidas) y «Vencido» (las PENDING vencidas), en soles. */
export interface TotalesFacturas {
  currency: string;
  receivable: number;
  receivableCount: number;
  overdue: number;
  overdueCount: number;
}

/** `GET admin/invoices`: una página; los totales son de toda la red (no dependen de los filtros). */
export interface AdminFacturas {
  today: LimaDay;
  /** false = `SAAS_INVOICES_ENABLED=false`: sin filas y totales en 0. */
  enabled: boolean;
  totals: TotalesFacturas;
  data: FacturaSaas[];
  meta: { page: number; page_size: number; total: number };
  /** T5-5b. Sin el campo (backend sin T5-5b) = off. */
  sunatMode?: ModoSunat | string | null;
}

/** `GET admin/clients/{userId}/invoices`: las del cliente, sin paginar, con sus totales. */
export interface FacturasCliente {
  today: LimaDay;
  enabled: boolean;
  totals: TotalesFacturas;
  data: FacturaSaas[];
  /** T5-5b. Sin el campo (backend sin T5-5b) = off. */
  sunatMode?: ModoSunat | string | null;
}

export type FiltroFacturas = { status?: EstadoFactura | null; page?: number; pageSize?: number };

/** El estado de un recordatorio de cobro. */
export type EstadoAviso = "PENDING" | "SENT" | "FAILED" | "SKIPPED" | "MARKED";

/** `BILLING_REMINDERS_MODE`: OFF (no sale nada), DRY_RUN (solo se anota) u ON. */
export type ModoAvisos = "OFF" | "DRY_RUN" | "ON";

/** Cómo sale el aviso: por correo, en prueba (dry-run) o solo a mano (modo apagado o fuera del piloto). */
export type EnvioAviso = "EMAIL_AUTO" | "EMAIL_DRY_RUN" | "MANUAL_ONLY";

export type CanalAviso = "WHATSAPP" | "PHONE" | "OTHER";

/** Un recordatorio de cobro (`AdminBillingReminderDto`). Los textos (`kindText`, `statusText`, `endText`…) vienen hechos. */
export interface AvisoCobro {
  id: string;
  subscriptionId: string | null;
  userId: string | null;
  companyId: string | null;
  clientName: string | null;
  companyName: string | null;
  plan: string | null;
  gateway: string | null;
  /** D: el último día pagado. */
  cycleEnd: LimaDay | null;
  dueOn: LimaDay | null;
  daysFromEnd: number;
  /** «vence en 3 días», «vence hoy», «venció ayer»… */
  endText: string | null;
  amount: number | null;
  currency: string | null;
  kind: string;
  kindText: string | null;
  status: EstadoAviso | string;
  statusText: string | null;
  skipReason: string | null;
  skipText: string | null;
  attempts: number;
  lastError: string | null;
  sentAt: string | null;
  /** El correo enmascarado al que salió. */
  sentTo: string | null;
  dryRunAt: string | null;
  marked: { at: string; byUserId: string | null; channel: CanalAviso | string; note: string | null } | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  /** El teléfono de la cuenta del dueño (ms-auth); null si no tiene o ms-auth no contestó. */
  phone: string | null;
  whatsappDigits: string | null;
  /** El texto fijo del aviso, sin datos de pago (la conversación es el canal). */
  whatsappText: string | null;
  delivery: EnvioAviso | string;
}

/** `GET admin/billing-reminders/today`. */
export interface AvisosDeHoy {
  today: LimaDay;
  mode: ModoAvisos | string;
  pilot: { all: boolean; companies: number };
  /**
   * Quedó fuera del contrato en el «Arreglo del contacto» (el contacto es de ms-auth). Si algún backend lo manda en false,
   * se avisa igual que con un `lastError` BILLING_CONTACT_NOT_CONFIGURED.
   */
  contactConfigured?: boolean;
  sources: { companies: EstadoFuente; users: EstadoFuente };
  counts: Partial<Record<"total" | "pending" | "sent" | "failed" | "skipped" | "marked", number>>;
  data: AvisoCobro[];
}

/** `GET admin/clients/{userId}/billing-reminders`: los avisos del ciclo actual de cada suscripción. */
export interface AvisosCliente {
  today: LimaDay;
  mode: ModoAvisos | string;
  data: AvisoCobro[];
}

/**
 * «No cobrar el próximo mes» (`AdminChargeSkipDtos.Skip`). `status`: SCHEDULED (programado) | APPLIED (Flow no cobró y
 * el período avanzó) | UNDONE (deshecho) | CHARGED (Flow cobró igual) | FAILED (Flow no confirmó). `canUndo`: programado
 * y antes del día del cobro.
 */
export interface CobroSaltado {
  id: string;
  status: "SCHEDULED" | "APPLIED" | "UNDONE" | "CHARGED" | "FAILED";
  chargeDate: LimaDay;
  amount: number | null;
  reason: string | null;
  createdBy: string | null;
  createdAt: string;
  newEndDate: LimaDay | null;
  note: string | null;
  canUndo: boolean;
}

/** Una suscripción de Flow del dueño (`AdminChargeSkipDtos.FlowCharge`). `nextChargeDate` = fin + 1 (día del cobro). */
export interface CobroFlow {
  subscriptionId: string;
  flowSubscriptionId: string | null;
  planName: string | null;
  status: string;
  startDate: LimaDay | null;
  endDate: LimaDay | null;
  nextChargeDate: LimaDay | null;
  nextAmount: number;
  autoRenewal: boolean;
  canceling: boolean;
  canSkip: boolean;
  blockedCode: string | null;
  blockedReason: string | null;
  skip: CobroSaltado | null;
}

export interface CobrosFlow {
  userId: string;
  subscriptions: CobroFlow[];
}

/**
 * Vista previa leída de Flow (`AdminChargeSkipDtos.Preview`). `chargeDate`: el próximo cobro según Flow;
 * `localChargeDate`: el de la base. `flowDiscount`: Flow ya tiene un descuento (el botón da 409 salvo `ownCoupon`).
 */
export interface VistaPreviaNoCobrar {
  subscriptionId: string;
  flowSubscriptionId: string | null;
  planName: string | null;
  chargeDate: LimaDay;
  localChargeDate: LimaDay;
  dateMismatch: boolean;
  amount: number;
  currency: string;
  flowDiscount: boolean;
  ownCoupon: boolean;
  endDate: LimaDay | null;
}

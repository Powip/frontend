/**
 * Respuestas que lee el superadmin (FEAT-37). Espejo de los DTO de ms-subscription (`AdminOverviewDto`,
 * `AdminClientsDto`, `AdminPaymentDto`), ms-auth (`UserSummary`) y ms-ventas (`platform-usage.service.ts`).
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
}

export interface PlatformUsage {
  generatedAt: string;
  /** Primer y último día de la ventana de 30 días, en Lima. */
  from: LimaDay;
  to: LimaDay;
  rows: PlatformUsageRow[];
}

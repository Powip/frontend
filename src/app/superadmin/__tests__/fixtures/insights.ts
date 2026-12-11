/**
 * Fixtures de `GET /subscriptions/admin/insights` (FEAT-37 T5-1) para las pruebas del superadmin. Datos inventados,
 * con la forma del contrato: el panel solo pinta lo que llega, así que las pruebas arman la respuesta tal cual.
 */
import type {
  AdminClient,
  AdminInsights,
  ClaveAddOn,
  InsightsAddOn,
  InsightsCompany,
  InsightsFilterCounts,
  InsightsNetwork,
  InsightsRow,
  InsightsRule,
  InsightsSignals,
  InsightsThresholds,
  UserSummary,
} from "@/lib/superadmin/types";
import type { Company } from "@/services/companyService";

export function clienteAdmin(userId: string, over: Partial<AdminClient> = {}): AdminClient {
  return {
    userId,
    state: "PAYING",
    chargeInProgress: false,
    access: "OK",
    plan: "Basic",
    gateway: "FLOW",
    startDate: "2026-11-25",
    endDate: "2026-12-24",
    autoRenewal: true,
    mrr: 99,
    planMrr: 99,
    addOnsMrr: 0,
    nextChargeDate: "2026-12-25",
    nextAmount: 99,
    pendingPlan: null,
    scheduled: null,
    addOns: [],
    extraRucs: [],
    firstPaymentAt: null,
    lastPaymentAt: null,
    lastPaymentAmount: null,
    paymentsCount: 1,
    totalPaid: 99,
    lastFailedAt: null,
    checkoutAttempts: 0,
    subscriptionId: null,
    flowCharging: null,
    acquisitionChannel: null,
    acquisitionPartnerCode: null,
    cancelRequestedAt: null,
    cancelReason: null,
    canUndoCancel: false,
    ...over,
  };
}

export function usuario(id: string, over: Partial<UserSummary> = {}): UserSummary {
  return {
    id,
    name: `Nombre ${id}`,
    surname: "Prueba",
    email: `${id}@correo.test`,
    phoneNumber: "900000000",
    companyId: null,
    roleName: "ADMINISTRADOR",
    status: true,
    createdAt: null,
    lastSignInAt: "2026-12-02T10:00:00Z",
    ...over,
  };
}

export function empresa(id: string, over: Partial<InsightsCompany> = {}): InsightsCompany {
  return { id, name: `Empresa ${id}`, userId: null, cuit: null, createdAt: null, ...over };
}

export const SIN_SENALES: InsightsSignals = { risk: [], opportunities: [], rules: [], count: { risk: 0, opportunities: 0 } };

export function regla(id: string, over: Partial<InsightsRule> = {}): InsightsRule {
  return { id, type: "riesgo", rule: id, status: "no", source: null, scope: null, signals: [], ...over };
}

/**
 * Señales armadas desde las reglas: las que cumplen suman sus señales a `risk` u `opportunities`, y `count` cuenta
 * reglas, como el backend.
 */
export function senales(reglas: InsightsRule[]): InsightsSignals {
  const cumplen = (tipo: InsightsRule["type"]) => reglas.filter((r) => r.type === tipo && r.status === "cumple");
  return {
    risk: cumplen("riesgo").flatMap((r) => r.signals),
    opportunities: cumplen("oportunidad").flatMap((r) => r.signals),
    rules: reglas,
    count: { risk: cumplen("riesgo").length, opportunities: cumplen("oportunidad").length },
  };
}

/** Una regla de riesgo cumplida con sus datos. */
export const riesgo = (id: string, rule: string, ...datos: string[]): InsightsRule =>
  regla(id, { type: "riesgo", rule, status: "cumple", signals: datos.map((detail) => ({ rule, detail })) });

/** Una regla de oportunidad cumplida con sus datos. */
export const oportunidad = (id: string, rule: string, ...datos: string[]): InsightsRule =>
  regla(id, { type: "oportunidad", rule, status: "cumple", signals: datos.map((detail) => ({ rule, detail })) });

const CATALOGO: Record<ClaveAddOn, Pick<InsightsAddOn, "label" | "icon" | "code" | "monthlyPrice" | "active">> = {
  courier: { label: "Courier (Shalom/Olva)", icon: "🚚", code: "courier", monthlyPrice: 49, active: true },
  sunat: { label: "Facturación Electrónica", icon: "🧾", code: "sunat", monthlyPrice: 39, active: true },
  marketplace: { label: "Marketplace", icon: "🛒", code: "marketplace", monthlyPrice: 29, active: true },
  ia: { label: "Agentes IA", icon: "🤖", code: "crm_pau", monthlyPrice: null, active: false },
  crm: { label: "CRM chat", icon: "💬", code: "crm", monthlyPrice: 59, active: true },
  pay: { label: "POWIP Payment", icon: "⚡", code: null, monthlyPrice: null, active: false },
};

/** Un add-on de una fila; sin cambios es «No tiene», a la venta y ofrecible (o «Próximamente» si el catálogo lo apaga). */
export function addOn(key: ClaveAddOn, over: Partial<InsightsAddOn> = {}): InsightsAddOn {
  const base = CATALOGO[key];
  const proximamente = !base.active;
  return {
    key,
    ...base,
    status: proximamente ? "PROXIMAMENTE" : "NO_TIENE",
    usage: null,
    usageText: "—",
    monthlyIncome: null,
    notUsed: false,
    usageUnknown: false,
    owned: false,
    offerable: !proximamente && (base.monthlyPrice ?? 0) > 0,
    ...over,
  };
}

/** Las cinco filas del catálogo del jefe sin nada contratado (CRM apagado). */
export const addOnsBase = (): InsightsAddOn[] => (["courier", "sunat", "marketplace", "ia", "pay"] as ClaveAddOn[]).map((k) => addOn(k));

/**
 * Una fila de Clientes. Sin cambios: una empresa con su dueño (que paga Basic por Flow), activa, sin integraciones,
 * sin add-ons ni señales.
 */
export function fila(key: string, over: Partial<InsightsRow> = {}): InsightsRow {
  const sinEmpresa = key.startsWith("user:");
  const ownerId = over.ownerId !== undefined ? over.ownerId : over.owner ? over.owner.id : sinEmpresa ? key.slice(5) : `u-${key}`;
  const owner = over.owner !== undefined ? over.owner : ownerId ? usuario(ownerId, { companyId: sinEmpresa ? null : key }) : null;
  const client = over.client !== undefined ? over.client : ownerId ? clienteAdmin(ownerId) : null;
  return {
    key,
    companyId: sinEmpresa ? null : key,
    name: sinEmpresa ? (owner ? `${owner.name} ${owner.surname}` : key) : `Empresa ${key}`,
    company: sinEmpresa ? null : empresa(key, { userId: ownerId, createdAt: "2026-01-01T00:00:00Z" }),
    ownerId,
    owner,
    team: owner ? [owner] : [],
    client,
    acquisitionChannel: client?.acquisitionChannel ?? null,
    state: client?.state ?? "NEVER_PAID",
    exempt: false,
    suspended: false,
    cancelScheduled: false,
    overrides: [],
    access: null,
    integrations: sinEmpresa ? null : [],
    connectedWithoutAccess: false,
    paidWithoutCompany: false,
    renewalOff: false,
    usage: sinEmpresa
      ? null
      : {
          companyId: key,
          created: 0,
          leads: 0,
          worked: 0,
          workedPrev: 0,
          delivered: 0,
          deliveredAmount: 0,
          lastOrderAt: null,
          marketplaceOrders: 0,
          shalomOlvaGuides: 0,
        },
    usageKnown: !sinEmpresa,
    lastSignInAt: owner?.lastSignInAt ?? null,
    signInKnown: true,
    usageState: sinEmpresa ? null : "ACTIVA",
    receivesNobodyEnters: false,
    addOns: addOnsBase(),
    signals: SIN_SENALES,
    ...over,
  };
}

/**
 * Fila de una empresa armada con lo que trae `GET /company` y su dueño, sin suscripción: la usan las pruebas de la
 * ficha, que reciben además la empresa completa.
 */
export function filaDeEmpresa(
  company: Pick<Company, "id" | "name" | "userId" | "cuit" | "createdAt">,
  owner: UserSummary | null,
  over: Partial<InsightsRow> = {},
): InsightsRow {
  const ownerId = company.userId || null;
  return fila(company.id, {
    name: company.name,
    company: empresa(company.id, { name: company.name, userId: ownerId, cuit: company.cuit ?? null, createdAt: company.createdAt ?? null }),
    ownerId,
    owner,
    team: owner ? [owner] : [],
    client: null,
    state: "NEVER_PAID",
    lastSignInAt: owner?.lastSignInAt ?? null,
    ...over,
  });
}

export const UMBRALES: InsightsThresholds = {
  daysWithoutSignIn: 14,
  dropPct: 60,
  minPrevOrders: 20,
  minAccountDaysAddOn: 30,
  activeDays: 7,
  coldDays: 30,
  alertWindowDays: 7,
};

export const AYUDA_RIESGO = "Ayuda de prueba: nadie entró en 14 días, trabajados bajan 60 %, renovación apagada en Flow o Shopify.";

export const RED_VACIA: InsightsNetwork = {
  payingOwners: 0,
  payingRowKeys: [],
  withAddOns: 0,
  withAddOnsPct: null,
  totalAddOns: 0,
  rows: [],
  pairs: [],
  unbilled: [],
  notUsed: [],
  usageUnknown: false,
  usageUnknownAmongOwners: false,
  opportunities: [],
  potentialMrr: 0,
  proactive: { rowKeys: [], missingData: false },
};

export const conteos = (over: Partial<InsightsFilterCounts> = {}): InsightsFilterCounts => ({
  todos: 0,
  pagan: 0,
  mora: 0,
  "se-fueron": 0,
  "sin-plan": 0,
  cortesia: 0,
  "sin-empresa": 0,
  "sin-canal": 0,
  suspendidas: 0,
  "conectada-sin-acceso": 0,
  "en-riesgo": 0,
  "con-oportunidad": 0,
  "renovacion-apagada": 0,
  "baja-programada": 0,
  uso: { activa: 0, fria: 0, abandonada: 0, "recibe-sin-uso": 0 },
  exentas: 0,
  ...over,
});

/** Una respuesta entera con todas las fuentes OK. */
export function insights(over: Partial<AdminInsights> = {}): AdminInsights {
  return {
    generatedAt: "2026-12-02T15:00:00Z",
    today: "2026-12-02",
    sources: {
      subscriptions: "OK",
      companies: "OK",
      users: "OK",
      usage: "OK",
      sunat: "OK",
      sunatProblems: "OK",
      integrations: "OK",
    },
    thresholds: UMBRALES,
    riskHelp: AYUDA_RIESGO,
    rows: [],
    network: RED_VACIA,
    alerts: [],
    filterCounts: conteos(),
    ...over,
  };
}

/** Lo que devuelve un hook de React Query ya resuelto. */
export const consultaOk = <T,>(data: T) => ({
  data,
  isPending: false,
  isError: false,
  isFetching: false,
  error: null,
  refetch: jest.fn(),
});

export const consultaCargando = () => ({
  data: undefined,
  isPending: true,
  isError: false,
  isFetching: true,
  error: null,
  refetch: jest.fn(),
});

export const consultaCaida = (status = 500) => ({
  data: undefined,
  isPending: false,
  isError: true,
  isFetching: false,
  error: { response: { status } },
  refetch: jest.fn(),
});

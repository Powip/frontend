// FEAT-37 — modelo del superadmin: une empresas (ms-company), suscripciones (ms-subscription), usuarios (ms-auth)
// y uso (ms-ventas). Los números ya llegan calculados; acá solo se cruzan por userId/companyId (tanda-1-diseno §4).

import { formatSoles } from "@/features/panel-control/shared/utils/format";
import type { IntegracionConectada, IntegracionesDeEmpresa } from "@/lib/server/plataforma";
import type { Company } from "@/services/companyService";
import { addDays, diasDesde, diasEnteros, hoyLima, limaDay, limaMonth, monthName, previousMonth } from "./fechas";
import { type ContextoSenales, enRiesgo, senalesCargando } from "./senales";
import type {
  AccessOverride,
  AdminClient,
  AdminClients,
  AdminExpiring,
  AdminMonth,
  AdminOverview,
  ClientState,
  InsightsAlert,
  PlatformUsage,
  PlatformUsageRow,
  UserSummary,
} from "./types";

// Plan 13 R1: las señales de riesgo y de oportunidad viven en `senales.ts`; acá se re-exportan las que usa el resto.
export { enRiesgo, oportunidades, type Senal } from "./senales";

export type UsageState = "ACTIVA" | "FRIA" | "ABANDONADA";

export interface Fuentes {
  companies: Company[] | null;
  clients: AdminClients | null;
  users: UserSummary[] | null;
  usage: PlatformUsage | null;
  now: Date;
  /**
   * Plan 18 F2: lo conectado de cada empresa. Sin esta clave o en null (el bloque no llegó) las filas quedan con
   * `integraciones: null` = «sin dato», que no es lo mismo que «ninguna».
   */
  integraciones?: IntegracionesDeEmpresa[] | null;
  /**
   * Plan 18 F2: los comprobantes que cada empresa emitió en SUNAT en 30 días (`?parte=uso-addons`). Quien emitió suma
   * «SUNAT» a sus integraciones, como informativa. Sin esto (null, `ok: false` o sin filas) no se muestra y no es un error.
   */
  sunat?: { ok: boolean; rows?: { companyId: string; count: number }[] } | null;
}

/** Una integración de la fila: lo que manda ms-integrations, o «SUNAT» (que sale de ms-sunat y trae su `detalle`). */
export interface IntegracionDeFila extends IntegracionConectada {
  /** Texto que reemplaza a «sin dato» cuando no hay `ultimaActividad` (SUNAT: «12 comprobantes en 30 días»). */
  detalle?: string;
}

export interface ClientRow {
  /** companyId, o `user:<userId>` para quien tiene suscripción y ninguna empresa. */
  key: string;
  companyId: string | null;
  name: string;
  company: Company | null;
  ownerId: string | null;
  owner: UserSummary | null;
  team: UserSummary[];
  client: AdminClient | null;
  /** T4-1: código del canal por el que llegó el cliente; null = sin canal (o sin suscripción que lo traiga). */
  acquisitionChannel: string | null;
  /** null = no llegaron las suscripciones. */
  state: ClientState | null;
  exempt: boolean;
  /** Suspendida desde el panel (tanda 2): nadie de la empresa entra. */
  suspended: boolean;
  /**
   * E3: la suscripción tiene la baja programada (sigue con acceso hasta su fin). La ficha no ofrece cobrar, extender ni
   * cambiar el plan. Solo con el estado PAYING o COURTESY: el backend nunca informa una baja programada como en mora, y
   * una baja ya vigente o cortada (también `cancelRequestedAt` lleno) queda en «Se fue» o, si nunca pagó, en «Sin plan».
   */
  bajaProgramada: boolean;
  /** Exenciones y suspensiones del panel que rigen hoy para su empresa. */
  overrides: AccessOverride[];
  /** El acceso de la empresa con sus excepciones (`accessLabel`); null = sin fecha límite o sin empresa. */
  acceso: AccessLabel | null;
  /**
   * Plan 18 F2: lo que la empresa tiene conectado hoy. `null` = no se sabe (el bloque de integraciones no llegó, o la
   * fila no tiene empresa); `[]` = el servicio respondió y no tiene nada.
   */
  integraciones: IntegracionDeFila[] | null;
  paidWithoutCompany: boolean;
  renewalOff: boolean;
  usage: PlatformUsageRow | null;
  usageKnown: boolean;
  lastSignInAt: string | null;
  signInKnown: boolean;
  usageState: UsageState | null;
  receivesNobodyEnters: boolean;
}

const CUSTOM_PREFIX = "CUSTOM_";

export const isCustomRole = (roleName: string | null | undefined): boolean => !!roleName?.startsWith(CUSTOM_PREFIX);

export function roleLabel(roleName: string | null | undefined): string {
  if (!roleName) return "Sin rol";
  return isCustomRole(roleName) ? "Rol propio" : roleName;
}

export function fullName(user: UserSummary | null | undefined): string {
  if (!user) return "";
  const nombre = [user.name, user.surname].filter((p) => p?.trim()).join(" ").trim();
  return nombre || user.email;
}

const usoEnCero = (companyId: string): PlatformUsageRow => ({
  companyId,
  created: 0,
  leads: 0,
  worked: 0,
  workedPrev: 0,
  delivered: 0,
  deliveredAmount: 0,
  lastOrderAt: null,
  marketplaceOrders: 0,
  shalomOlvaGuides: 0,
});

/**
 * Activa: ingreso en 7 días o trabajados > 0 · Fría: 8 a 30 días sin trabajar · Abandonada: más de 30 o nunca.
 * Los días son enteros, hacia abajo, como el «hace N días» de la pantalla: 7 días y medio es «hace 7 días» y Activa.
 */
export function usageState(
  lastSignInAt: string | null,
  signInKnown: boolean,
  worked: number | null,
  now: Date,
): UsageState | null {
  if (worked !== null && worked > 0) return "ACTIVA";
  const dias = lastSignInAt ? diasEnteros(lastSignInAt, now) : Number.POSITIVE_INFINITY;
  if (signInKnown && dias <= 7) return "ACTIVA";
  if (worked === null || !signInKnown) return null;
  return dias <= 30 ? "FRIA" : "ABANDONADA";
}

function ultimoIngreso(team: UserSummary[]): string | null {
  let mayor: string | null = null;
  for (const u of team) {
    if (u.lastSignInAt && (!mayor || new Date(u.lastSignInAt) > new Date(mayor))) mayor = u.lastSignInAt;
  }
  return mayor;
}

/** Los ids de empresa de los servicios se unen sin mayúsculas ni espacios: un uuid en mayúsculas es el mismo uuid. */
const claveEmpresa = (id: string): string => id.trim().toLowerCase();

export function buildClientRows({ companies, clients, users, usage, now, integraciones, sunat }: Fuentes): ClientRow[] {
  const clientePorDueño = new Map((clients?.clients ?? []).map((c) => [c.userId, c]));
  const usuarioPorId = new Map((users ?? []).map((u) => [u.id, u]));
  const usoPorEmpresa = new Map((usage?.rows ?? []).map((r) => [r.companyId, r]));
  const exentas = new Set(clients?.exemptCompanyIds ?? []);
  const suspendidas = new Set(clients?.suspendedCompanyIds ?? []);
  const overridesPorEmpresa = new Map<string, AccessOverride[]>();
  for (const o of clients?.accessOverrides ?? []) {
    overridesPorEmpresa.set(o.companyId, [...(overridesPorEmpresa.get(o.companyId) ?? []), o]);
  }
  const dueños = new Set((companies ?? []).map((c) => c.userId));
  const signInKnown = users !== null;
  let integracionesPorEmpresa: Map<string, IntegracionConectada[]> | null = null;
  if (integraciones) {
    integracionesPorEmpresa = new Map();
    for (const i of integraciones) {
      const clave = claveEmpresa(i.companyId);
      integracionesPorEmpresa.set(clave, [...(integracionesPorEmpresa.get(clave) ?? []), ...i.conectadas]);
    }
  }
  const emitidosPorEmpresa = new Map<string, number>();
  if (sunat?.ok && sunat.rows) {
    for (const r of sunat.rows) {
      if (r && typeof r.companyId === "string" && typeof r.count === "number") {
        const clave = claveEmpresa(r.companyId);
        emitidosPorEmpresa.set(clave, (emitidosPorEmpresa.get(clave) ?? 0) + r.count);
      }
    }
  }
  const integracionesDe = (companyId: string): IntegracionDeFila[] | null => {
    if (!integracionesPorEmpresa) return null;
    const clave = claveEmpresa(companyId);
    const lista: IntegracionDeFila[] = [...(integracionesPorEmpresa.get(clave) ?? [])];
    const emitidos = emitidosPorEmpresa.get(clave) ?? 0;
    // SUNAT es solo informativa: nunca entra en el corte.
    if (emitidos > 0) {
      lista.push({
        codigo: "sunat",
        grupo: "INFO",
        ultimaActividad: null,
        detalle: `${emitidos} ${plural(emitidos, "comprobante", "comprobantes")} en 30 días`,
      });
    }
    return lista;
  };

  const fila = (company: Company | null, ownerId: string | null): ClientRow => {
    const client = ownerId ? (clientePorDueño.get(ownerId) ?? null) : null;
    const state: ClientState | null = clients ? (client?.state ?? "NEVER_PAID") : null;
    const owner = ownerId ? (usuarioPorId.get(ownerId) ?? null) : null;
    const team = company ? (users ?? []).filter((u) => u.companyId === company.id) : [];
    if (owner && !team.some((u) => u.id === owner.id)) team.push(owner);
    const lastSignInAt = ultimoIngreso(team);
    const usageRow = company && usage ? (usoPorEmpresa.get(company.id) ?? usoEnCero(company.id)) : null;
    const estadoUso = company ? usageState(lastSignInAt, signInKnown, usageRow ? usageRow.worked : null, now) : null;
    const exempt = !!company && exentas.has(company.id);
    const suspended = !!company && suspendidas.has(company.id);
    return {
      key: company ? company.id : `user:${ownerId}`,
      companyId: company?.id ?? null,
      name: company?.name ?? (owner ? fullName(owner) : `Usuario ${ownerId?.slice(0, 8) ?? ""}`),
      company,
      ownerId,
      owner,
      team,
      client,
      acquisitionChannel: client?.acquisitionChannel ?? null,
      state,
      exempt,
      suspended,
      bajaProgramada: client?.cancelRequestedAt != null && (state === "PAYING" || state === "COURTESY"),
      overrides: company ? (overridesPorEmpresa.get(company.id) ?? []) : [],
      acceso: accessLabel({ suspended, companyId: company?.id ?? null, exempt, client }, clients),
      // Una empresa que el servicio no lista no tiene nada conectado; sin el bloque no se sabe.
      integraciones: company ? integracionesDe(company.id) : null,
      paidWithoutCompany: !company && companies !== null && (state === "PAYING" || state === "OVERDUE"),
      // La baja de Flow también apaga la renovación (autoRenewal=false): esa es una decisión del panel, no un descuido.
      renewalOff: state === "PAYING" && cobraSola(client?.gateway) && client?.autoRenewal === false && client?.cancelRequestedAt == null,
      usage: usageRow,
      usageKnown: !!usageRow,
      lastSignInAt,
      signInKnown,
      usageState: estadoUso,
      receivesNobodyEnters: estadoUso === "ABANDONADA" && !!usageRow && usageRow.created + usageRow.leads > 0,
    };
  };

  const filas = (companies ?? []).map((c) => fila(c, c.userId));
  for (const c of clients?.clients ?? []) {
    if (c.state !== "NEVER_PAID" && !dueños.has(c.userId)) filas.push(fila(null, c.userId));
  }
  return filas;
}

export type AccessLabel = "Suspendida" | "Exenta" | "OK" | "Aviso" | "Bloqueado";

const ACCESO: Record<string, AccessLabel> = { OK: "OK", AVISO: "Aviso", BLOQUEADO: "Bloqueado" };

/**
 * Acceso de la empresa con las mismas excepciones de hoy: suspendida (gana a todo, aunque la regla esté apagada);
 * sin fecha límite no se muestra; exenta; fuera del piloto.
 */
export function accessLabel(
  row: Pick<ClientRow, "suspended" | "companyId" | "exempt" | "client">,
  clients: AdminClients | null,
): AccessLabel | null {
  if (row.suspended) return "Suspendida";
  if (!clients?.accessDeadline || !row.companyId) return null;
  if (row.exempt) return "Exenta";
  if (clients.pilotCompanyIds.length > 0 && !clients.pilotCompanyIds.includes(row.companyId)) return "OK";
  const estado = row.client?.access ?? clients.accessWithoutSubscription;
  return estado ? ACCESO[estado] : null;
}

/**
 * Respaldo del grupo de las integraciones que corta `INTEGRATIONS_ENFORCEMENT` cuando la empresa está BLOQUEADA. Es una
 * COPIA de `INTEGRATIONS_CUT_BY_ENFORCEMENT` de ms-integrations (`src/common/entitlements/company-entitlements.service.ts`),
 * la única lista de verdad. Solo decide cuando el servicio no manda `grupo` (o manda algo que no es `CORTE` ni `INFO`):
 * `esDelCorte` obedece primero al `grupo` de cada integración. La prueba de este archivo fija la lista para que un
 * cambio no pase sin querer. Olva, Shalom, Meta Ads, WhatsApp, Mercourier y SUNAT son solo informativas.
 */
export const INTEGRACIONES_DEL_CORTE: readonly string[] = ["shopify", "google", "yavendio", "aliclik", "eva"];

/** ¿La corta `INTEGRATIONS_ENFORCEMENT`? Manda el `grupo` del servicio; sin él, la copia de la lista del corte. */
export const esDelCorte = (i: Pick<IntegracionConectada, "codigo" | "grupo">): boolean =>
  i.grupo === "CORTE" ? true : i.grupo === "INFO" ? false : INTEGRACIONES_DEL_CORTE.includes(i.codigo);

/** Nombres cortos para la columna de Clientes y la ficha. Un código que no figura se muestra tal cual. */
const NOMBRE_INTEGRACION: Record<string, string> = {
  shopify: "Shopify",
  google: "Google Sheets",
  yavendio: "YaVendió",
  aliclik: "Aliclik",
  eva: "EVA",
  olva: "Olva",
  shalom: "Shalom",
  meta_ads: "Meta Ads",
  whatsapp: "WhatsApp",
  mercourier: "Mercourier",
  dinsides: "Dinsides",
  sunat: "SUNAT",
};

export const nombreIntegracion = (codigo: string): string => NOMBRE_INTEGRACION[codigo] ?? codigo;

/** Id del filtro de Clientes y de la consulta `?filtro=` del aviso de «Qué atender hoy»: el mismo en los dos lados. */
export const FILTRO_CONECTADA_SIN_ACCESO = "conectada-sin-acceso";

/**
 * «Conectada y sin acceso» (tanda-3-diseno §4.4): la empresa tiene conectada alguna integración del grupo del corte,
 * su acceso está bloqueado y no está exenta (ni por la variable ni por el panel). Es lo que cortaría
 * `INTEGRATIONS_ENFORCEMENT` si se prende, así que el acceso es el de `accessLabel`, con las mismas excepciones que
 * ms-subscription: sin fecha límite o fuera del piloto no se corta nada; sin plan vale lo que la regla le da a quien no
 * tiene suscripción; una suspendida desde el panel se corta aunque la regla esté apagada. Sin el bloque de
 * integraciones (null) no se puede afirmar nada: no cuenta.
 */
export function conectadaSinAcceso(row: ClientRow): boolean {
  if (!row.integraciones?.some(esDelCorte)) return false;
  if (row.acceso === "Suspendida") return true;
  return !row.exempt && row.acceso === "Bloqueado";
}

export interface RegistradoSinPagar {
  user: UserSummary;
  /** "yyyy-MM" de Lima en que se registró. */
  mes: string;
  intento: boolean;
}

/** Usuario sin empresa, con rol USUARIO y sin pagos de plan. «Intentó» si abrió un pago de Flow sin terminarlo. */
export function registradosSinPagar(
  users: UserSummary[],
  companies: Company[] | null,
  clients: AdminClients | null,
): RegistradoSinPagar[] {
  const dueños = new Set((companies ?? []).map((c) => c.userId));
  const clientePorUsuario = new Map((clients?.clients ?? []).map((c) => [c.userId, c]));
  return users
    .filter((u) => u.roleName === "USUARIO" && !u.companyId && !dueños.has(u.id))
    .filter((u) => (clientePorUsuario.get(u.id)?.paymentsCount ?? 0) === 0)
    .map((u) => ({
      user: u,
      mes: u.createdAt ? limaMonth(u.createdAt) : "",
      intento: (clientePorUsuario.get(u.id)?.checkoutAttempts ?? 0) > 0,
    }));
}

export interface PendientesDeAlta {
  /** Sin empresa y con plan: pagó, debe o está en cortesía. Falta crear la empresa. */
  conPlanSinEmpresa: ClientRow[];
  /** Sin empresa, sin plan y sin pagos: se registró solo, o su alta se cortó después de crear la cuenta. */
  sinPlan: RegistradoSinPagar[];
}

/** Los estados de un cliente con un plan vivo (paga, debe o está de cortesía). */
export const CON_PLAN: ClientState[] = ["PAYING", "OVERDUE", "COURTESY"];
const ROLES_SIN_ALTA = ["USUARIO", "ADMINISTRADOR"];

/**
 * Las altas que se pueden retomar desde la pestaña «Altas», sin que nadie salga en las dos listas. Es aparte de
 * `buildClientRows.paidWithoutCompany` y `registradosSinPagar`, que usan Resumen y los avisos y no cambian: acá la
 * primera suma la cortesía y la segunda suma al ADMINISTRADOR sin empresa (una cuenta creada por un alta cortada
 * tras el paso 1; el alta la promueve a ADMINISTRADOR).
 */
export function pendientesDeAlta({
  users,
  companies,
  clients,
  now,
}: {
  users: UserSummary[];
  companies: Company[];
  clients: AdminClients;
  now: Date;
}): PendientesDeAlta {
  const conPlanSinEmpresa = buildClientRows({ companies, clients, users, usage: null, now }).filter(
    (r) => r.companyId === null && r.state !== null && CON_PLAN.includes(r.state),
  );
  const enLaPrimera = new Set(conPlanSinEmpresa.map((r) => r.ownerId));
  const dueños = new Set(companies.map((c) => c.userId));
  const clientePorUsuario = new Map(clients.clients.map((c) => [c.userId, c]));
  const sinPlan = users
    .filter((u) => u.roleName !== null && ROLES_SIN_ALTA.includes(u.roleName) && !u.companyId && !dueños.has(u.id))
    .filter((u) => !enLaPrimera.has(u.id) && (clientePorUsuario.get(u.id)?.paymentsCount ?? 0) === 0)
    .map((u) => ({
      user: u,
      mes: u.createdAt ? limaMonth(u.createdAt) : "",
      intento: (clientePorUsuario.get(u.id)?.checkoutAttempts ?? 0) > 0,
    }));
  return { conPlanSinEmpresa, sinPlan };
}

export interface Aviso {
  id:
    | "servicios"
    | "sunat-rechazados"
    | "sin-empresa"
    | "mora"
    | "suspendidas"
    | "conectadas-sin-acceso"
    | "vencen"
    | "bajas-7-dias"
    | "exenciones"
    | "renovacion"
    | "en-riesgo"
    | "registrados"
    | "sin-uso";
  texto: string;
  href: string;
  tono: "warn" | "bad" | "info";
}

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

/**
 * Lo que `/api/superadmin/plataforma?parte=servicios` trae y le sirve a «Qué atender hoy» (plan 11): la salud de cada
 * servicio y el bloque de problemas de SUNAT. Solo la forma que se lee, para no atar el modelo a la ruta del servidor.
 */
export interface PlataformaParaAvisos {
  servicios: ReadonlyArray<{ estado: string }>;
  problemas: { sunat: { ok: boolean; data?: { rechazados: { count24h: number } } } };
}

const HREF_SERVICIOS = "/superadmin/integraciones#servicios";
/** El aviso «N vencen en 7 días» abre la tabla de Vencimientos ya limitada a 7 días. */
export const HREF_VENCEN_EN_7_DIAS = "/superadmin/ingresos?dias=7#vencimientos";

/** Los dueños con la baja programada: se van al vencer, no hay a quién cobrarle ni a quién renovar. */
export function usuariosConBaja(rows: ClientRow[]): Set<string> {
  return new Set(rows.flatMap((r) => (r.bajaProgramada && r.client ? [r.client.userId] : [])));
}

/**
 * Lo que vence desde hoy hasta dentro de `dias` días, sin quien tiene la baja programada. Es la cuenta de «N vencen en 7
 * días» y las filas de la tabla de Vencimientos a 7 días: las dos salen de acá para que el número del aviso y el de la
 * tabla a la que lleva sean el mismo.
 */
export function vencenEn(expiring: AdminExpiring[], hoy: string, dias: number, conBaja: ReadonlySet<string>): AdminExpiring[] {
  const limite = addDays(hoy, dias);
  return expiring.filter((e) => e.endDate <= limite && !conBaja.has(e.userId));
}

/**
 * El único aviso de «Qué atender hoy» que arma el navegador (T5-1, D5-4): los servicios de Powip que no responden, de
 * `/api/superadmin/plataforma?parte=servicios`. El resto llega calculado en `alerts` de `admin/insights`. «Lento» y «sin
 * configurar» no son una caída.
 */
export function avisoServicios(servicios: ReadonlyArray<{ estado: string }> | null | undefined): InsightsAlert | null {
  const caidos = (servicios ?? []).filter((s) => s.estado === "caido").length;
  if (caidos === 0) return null;
  return {
    id: "servicios",
    tone: "bad",
    text: `${caidos} ${plural(caidos, "servicio no responde", "servicios no responden")}`,
    href: HREF_SERVICIOS,
    count: caidos,
    amount: null,
  };
}

/** «Qué atender hoy». Un aviso sale solo si su número es mayor que 0 y sus fuentes llegaron. */
export function buildAvisos(f: {
  overview: AdminOverview | null;
  clients: AdminClients | null;
  rows: ClientRow[];
  users: UserSummary[] | null;
  companies: Company[] | null;
  now: Date;
  /** Plan 11: sin esta lectura (o con su bloque caído) esos dos avisos no salen. */
  plataforma?: PlataformaParaAvisos | null;
  /** Plan 13 R1: con el contexto de las señales (add-ons, uso, precios) sale «N clientes que pagan están en riesgo». Sin él no sale. */
  contextoSenales?: ContextoSenales | null;
}): Aviso[] {
  const avisos: Aviso[] = [];

  // Un servicio que no responde y los comprobantes que SUNAT rechazó van primero: son lo más urgente. «Lento» y «sin
  // configurar» no son una caída.
  if (f.plataforma) {
    const caidos = f.plataforma.servicios.filter((s) => s.estado === "caido").length;
    if (caidos > 0)
      avisos.push({
        id: "servicios",
        tono: "bad",
        texto: `${caidos} ${plural(caidos, "servicio no responde", "servicios no responden")}`,
        href: HREF_SERVICIOS,
      });
    const sunat = f.plataforma.problemas.sunat;
    const rechazados = sunat.ok ? (sunat.data?.rechazados.count24h ?? 0) : 0;
    if (rechazados > 0)
      avisos.push({
        id: "sunat-rechazados",
        tono: "bad",
        texto: `SUNAT: ${rechazados} ${plural(rechazados, "rechazado", "rechazados")} en 24 h`,
        href: HREF_SERVICIOS,
      });
  }

  if (f.clients && f.companies) {
    const n = f.rows.filter((r) => r.paidWithoutCompany).length;
    if (n > 0)
      avisos.push({
        id: "sin-empresa",
        tono: "bad",
        texto: `${n} ${plural(n, "cliente pagó y no tiene empresa", "clientes pagaron y no tienen empresa")}`,
        href: "/superadmin/clientes?filtro=sin-empresa",
      });
  }

  if (f.overview && f.overview.overdue.customers > 0) {
    const { customers, amount } = f.overview.overdue;
    const rechazados = (f.clients?.clients ?? []).filter(
      (c) => c.state === "OVERDUE" && c.lastFailedAt && c.endDate && limaDay(c.lastFailedAt) >= c.endDate,
    ).length;
    avisos.push({
      id: "mora",
      tono: "bad",
      texto:
        `${customers} en mora · ${formatSoles(amount)}` +
        (rechazados > 0 ? ` · ${rechazados} ${plural(rechazados, "cobro rechazado", "cobros rechazados")}` : ""),
      href: "/superadmin/clientes?filtro=mora",
    });
  }

  // Las filas salen de las empresas: sin ellas no hay a quién contar (y el filtro del enlace tampoco).
  if (f.clients && f.companies) {
    const n = f.rows.filter((r) => r.suspended).length;
    if (n > 0)
      avisos.push({
        id: "suspendidas",
        tono: "bad",
        texto: `${n} ${plural(n, "suspendida", "suspendidas")}`,
        href: "/superadmin/clientes?filtro=suspendidas",
      });
  }

  // Empresas que no pagan y siguen trayendo datos: lo que cortaría INTEGRATIONS_ENFORCEMENT (tanda-3-diseno §5.3). N es
  // el número del filtro al que lleva el enlace. La parte entre paréntesis se calcula (no se afirma de antemano): cuántas
  // de esas empresas sincronizaron Shopify en los últimos 7 días; con 0 no se escribe. Sin el bloque de integraciones
  // las filas no traen qué hay conectado y el aviso no sale.
  if (f.clients && f.companies) {
    const sinAcceso = f.rows.filter(conectadaSinAcceso);
    const n = sinAcceso.length;
    const sincronizaron = sinAcceso.filter((r) =>
      r.integraciones?.some((i) => i.codigo === "shopify" && i.ultimaActividad !== null && diasDesde(i.ultimaActividad, f.now) <= 7),
    ).length;
    if (n > 0)
      avisos.push({
        id: "conectadas-sin-acceso",
        tono: "warn",
        texto:
          `${n} ${plural(n, "empresa sin acceso sigue conectada", "empresas sin acceso siguen conectadas")}` +
          (sincronizaron > 0 ? ` (${sincronizaron} ${plural(sincronizaron, "sincronizó", "sincronizaron")} Shopify en 7 días)` : ""),
        href: `/superadmin/clientes?filtro=${FILTRO_CONECTADA_SIN_ACCESO}`,
      });
  }

  if (f.overview) {
    // Quien tiene una baja programada se va al vencer: no hay a quién cobrarle ni a quién renovar.
    const vencen = vencenEn(f.overview.expiring, f.overview.today, 7, usuariosConBaja(f.rows));
    const aMano = vencen.filter((e) => e.gateway === "MANUAL" && !e.scheduled).length;
    if (vencen.length > 0)
      avisos.push({
        id: "vencen",
        tono: "warn",
        texto:
          `${vencen.length} ${plural(vencen.length, "vence", "vencen")} en 7 días` +
          (aMano > 0 ? ` · ${aMano} ${plural(aMano, "se cobra", "se cobran")} a mano` : ""),
        href: HREF_VENCEN_EN_7_DIAS,
      });
  }

  // Bajas programadas que dejan de regir dentro de 7 días (Lima, los dos extremos cuentan). Con la baja ya vigente la fila es «Se fue».
  if (f.clients && f.companies) {
    const hoy = hoyLima(f.now);
    const limite = addDays(hoy, 7);
    // Una fila por empresa: dos empresas de un mismo dueño comparten la suscripción y cuentan una sola vez.
    const suscripciones = new Set<string>();
    for (const r of f.rows) {
      const c = r.client;
      if (r.bajaProgramada && c && c.endDate && c.endDate >= hoy && c.endDate <= limite) suscripciones.add(c.userId);
    }
    const n = suscripciones.size;
    if (n > 0)
      avisos.push({
        id: "bajas-7-dias",
        tono: "warn",
        texto: `${n} ${plural(n, "baja programada", "bajas programadas")} en los próximos 7 días`,
        href: "/superadmin/clientes?filtro=baja-programada",
      });
  }

  if (f.clients) {
    // Una exención sin fecha no vence nunca. Los días son de Lima y los dos extremos cuentan.
    const hoy = hoyLima(f.now);
    const limite = addDays(hoy, 7);
    const n = new Set(
      f.clients.accessOverrides
        .filter((o) => {
          if (o.kind !== "EXEMPT" || o.until === null) return false;
          const hasta = limaDay(o.until);
          return hasta >= hoy && hasta <= limite;
        })
        .map((o) => o.companyId),
    ).size;
    if (n > 0)
      avisos.push({
        id: "exenciones",
        tono: "warn",
        texto: `${n} ${plural(n, "exención vence", "exenciones vencen")} en 7 días`,
        href: "/superadmin/clientes?exentas=1",
      });
  }

  if (f.clients) {
    // Sin las bajas programadas: la baja de Flow también apaga la renovación (misma regla que `renewalOff`).
    const n = f.clients.clients.filter(
      (c) => c.state === "PAYING" && cobraSola(c.gateway) && c.autoRenewal === false && c.cancelRequestedAt == null,
    ).length;
    if (n > 0)
      avisos.push({
        id: "renovacion",
        tono: "warn",
        texto: `${n} ${plural(n, "paga y tiene", "pagan y tienen")} la renovación apagada`,
        href: "/superadmin/clientes?filtro=renovacion-apagada",
      });
  }

  // Clientes que pagan y cumplen al menos una regla de riesgo (§4.5). Una regla sin datos no cuenta, y mientras alguna fuente
  // carga no sale (el número crecería a cada respuesta). N cuenta empresas: son las filas que muestra el filtro al que lleva
  // el enlace. El MRR (el `mrr` por cliente que ya muestra Clientes) va sin repetir dueños: dos empresas del mismo dueño
  // comparten la suscripción.
  const contextoSenales = f.contextoSenales;
  if (contextoSenales && !senalesCargando(contextoSenales) && f.clients && f.companies) {
    const enRiesgoFilas = f.rows.filter((r) => enRiesgo(r, f.now, contextoSenales).length > 0);
    const mrrPorDueño = new Map<string, number>();
    for (const r of enRiesgoFilas) {
      if (r.client) mrrPorDueño.set(r.client.userId, typeof r.client.mrr === "number" ? r.client.mrr : 0);
    }
    const n = enRiesgoFilas.length;
    const mrr = [...mrrPorDueño.values()].reduce((suma, valor) => suma + valor, 0);
    if (n > 0)
      avisos.push({
        id: "en-riesgo",
        tono: "warn",
        texto: `${n} ${plural(n, "cliente que paga está", "clientes que pagan están")} en riesgo · ${formatSoles(mrr)} de MRR`,
        href: "/superadmin/clientes?filtro=en-riesgo",
      });
  }

  if (f.users && f.clients) {
    const mes = previousMonth(limaMonth(f.now.toISOString()));
    const delMes = registradosSinPagar(f.users, f.companies, f.clients).filter((r) => r.mes === mes);
    const intentaron = delMes.filter((r) => r.intento).length;
    if (delMes.length > 0)
      avisos.push({
        id: "registrados",
        tono: "info",
        texto:
          `${delMes.length} ${plural(delMes.length, "se registró", "se registraron")} en ${monthName(mes)} y ` +
          `${plural(delMes.length, "no pagó", "no pagaron")}` +
          (intentaron > 0 ? ` · ${intentaron} ${plural(intentaron, "lo intentó", "lo intentaron")}` : ""),
        href: `/superadmin/usuarios?filtro=sin-pagar&mes=${mes}`,
      });
  }

  const sinUso = f.rows.filter((r) => r.receivesNobodyEnters).length;
  if (sinUso > 0)
    avisos.push({
      id: "sin-uso",
      tono: "warn",
      texto: `${sinUso} ${plural(sinUso, "cuenta recibe", "cuentas reciben")} pedidos y nadie entra`,
      href: "/superadmin/clientes?uso=recibe-sin-uso",
    });

  return avisos;
}

/** Lo que cambió en el formulario de edición. null/undefined y "" son lo mismo: no se manda. */
export function changedUserFields(
  original: Record<string, string | null | undefined>,
  form: Record<string, string>,
): Partial<Record<string, string>> {
  const cambios: Partial<Record<string, string>> = {};
  for (const [clave, valor] of Object.entries(form)) {
    const antes = (original[clave] ?? "").trim();
    const despues = (valor ?? "").trim();
    if (antes !== despues) cambios[clave] = despues;
  }
  return cambios;
}

/** 401/403 → la cuenta no tiene permiso; cualquier otra falla (404 durante un despliegue, 5xx, red) → no disponible. */
export function blockProblem(error: unknown): "permiso" | "no-disponible" {
  const status = (error as { response?: { status?: number } } | null)?.response?.status;
  return status === 401 || status === 403 ? "permiso" : "no-disponible";
}

const PASARELA: Record<string, string> = { FLOW: "Flow", MANUAL: "Manual", MERCADOPAGO: "Mercado Pago", SHOPIFY: "Shopify" };

/** Flow y Shopify cobran solas: la renovación la hace la pasarela, no Powip a mano. */
function cobraSola(gateway: string | null | undefined): boolean {
  return gateway === "FLOW" || gateway === "SHOPIFY";
}

/** "FLOW" → "Flow". */
export function gatewayLabel(gateway: string | null | undefined): string {
  if (!gateway) return "—";
  return PASARELA[gateway.toUpperCase()] ?? gateway;
}

/** Meses desde el primero con algún movimiento (no se muestran meses anteriores al primer pago registrado). */
export function mesesConMovimiento(meses: AdminMonth[]): AdminMonth[] {
  const primero = meses.findIndex(
    (m) =>
      m.collectedPlan + m.collectedOther + m.newCustomers + m.renewed + m.returned + m.lost + m.failed + m.closingCustomers > 0,
  );
  return primero < 0 ? [] : meses.slice(primero);
}

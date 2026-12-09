/**
 * Tests: modelo del superadmin (FEAT-37) — unión de empresas, clientes, usuarios y uso; estado de uso; acceso;
 * avisos de «Qué atender hoy»; registrados sin pagar; edición sin pisar campos; rol propio; bloque caído.
 * Datos inventados.
 */
import type { IntegracionesDeEmpresa } from "@/lib/server/plataforma";
import { haceTexto } from "../fechas";
import type { Company } from "@/services/companyService";
import {
  accessLabel,
  blockProblem,
  buildAvisos,
  buildClientRows,
  changedUserFields,
  conectadaSinAcceso,
  enRiesgo,
  esDelCorte,
  FILTRO_CONECTADA_SIN_ACCESO,
  gatewayLabel,
  INTEGRACIONES_DEL_CORTE,
  isCustomRole,
  mesesConMovimiento,
  nombreIntegracion,
  oportunidades,
  pendientesDeAlta,
  registradosSinPagar,
  roleLabel,
  usageState,
  usuariosConBaja,
  vencenEn,
} from "../model";
import { filasAddOns } from "../addons";
import {
  type ContextoSenales,
  contarReglas,
  evaluarSenales,
  TEXTO_EN_RIESGO,
  UMBRAL_CAIDA_PORCENTAJE,
  UMBRAL_DIAS_CUENTA_ADDON,
  UMBRAL_DIAS_SIN_INGRESO,
  UMBRAL_PEDIDOS_PREVIOS,
} from "../senales";
import type { AdminClient, AdminClients, AdminOverview, PlatformUsage, UserSummary } from "../types";

const NOW = new Date("2026-12-02T15:00:00Z");
const diasAtras = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

const company = (id: string, userId: string, name = `Empresa ${id}`): Company => ({ id, name, userId });

const client = (userId: string, over: Partial<AdminClient> = {}): AdminClient => ({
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
  firstPaymentAt: "2026-10-25T10:00:00",
  lastPaymentAt: "2026-11-25T10:00:00",
  lastPaymentAmount: 99,
  paymentsCount: 2,
  totalPaid: 198,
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
});

const clients = (list: AdminClient[], over: Partial<AdminClients> = {}): AdminClients => ({
  generatedAt: NOW.toISOString(),
  today: "2026-12-02",
  accessDeadline: null,
  pilotCompanyIds: [],
  exemptCompanyIds: [],
  suspendedCompanyIds: [],
  accessOverrides: [],
  accessWithoutSubscription: "AVISO",
  clients: list,
  acquisitionChannels: [],
  ...over,
});

const user = (id: string, over: Partial<UserSummary> = {}): UserSummary => ({
  id,
  name: `Nombre ${id}`,
  surname: "Prueba",
  email: `${id}@example.test`,
  phoneNumber: null,
  companyId: null,
  roleName: "ADMINISTRADOR",
  status: true,
  createdAt: "2026-10-01T15:00:00Z",
  lastSignInAt: null,
  ...over,
});

const usage = (rows: Partial<PlatformUsage["rows"][number]>[]): PlatformUsage => ({
  generatedAt: NOW.toISOString(),
  from: "2026-11-03",
  to: "2026-12-02",
  rows: rows.map((r) => ({
    companyId: "",
    created: 0,
    leads: 0,
    worked: 0,
    workedPrev: 0,
    delivered: 0,
    deliveredAmount: 0,
    lastOrderAt: null,
    marketplaceOrders: 0,
    shalomOlvaGuides: 0,
    ...r,
  })),
});

const overview = (over: Partial<AdminOverview> = {}): AdminOverview => ({
  generatedAt: NOW.toISOString(),
  today: "2026-12-02",
  mrr: { total: 2917, plans: 2231, addOns: 656, extraRuc: 30 },
  payingCustomers: 19,
  payingByGateway: [],
  byPlan: [],
  overdue: { customers: 0, amount: 0 },
  comparable: { today: 2887, previousClose: 2887 },
  collected: { month: "2026-12", plan: 15, proration: 0, extraRuc: 0, total: 15 },
  projection: { collected: 15, automatic: 2315, manualToCollect: 413, renewalOff: 159, total: 2330 },
  expiring: [],
  months: [],
  goals: { mrr: 15000, customers: 100 },
  byAddOn: [],
  addOnCatalog: [],
  ...over,
});

const base = { companies: [] as Company[], clients: clients([]), users: [] as UserSummary[], usage: usage([]), now: NOW };

describe("buildClientRows", () => {
  it("une la empresa con la suscripción de su dueño", () => {
    const [row] = buildClientRows({ ...base, companies: [company("c1", "u1")], clients: clients([client("u1")]) });
    expect(row).toMatchObject({ key: "c1", companyId: "c1", ownerId: "u1", state: "PAYING", paidWithoutCompany: false });
    expect(row.client?.mrr).toBe(99);
  });

  it("quien paga sin empresa tiene fila propia y la marca", () => {
    const rows = buildClientRows({ ...base, clients: clients([client("u9")]), users: [user("u9")] });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ key: "user:u9", companyId: null, paidWithoutCompany: true, state: "PAYING" });
    expect(rows[0].name).toBe("Nombre u9 Prueba");
  });

  it("quien se fue sin empresa tiene fila sin la marca; quien nunca pagó no tiene fila", () => {
    const rows = buildClientRows({
      ...base,
      clients: clients([client("u8", { state: "LOST" }), client("u7", { state: "NEVER_PAID", paymentsCount: 0 })]),
    });
    expect(rows.map((r) => r.key)).toEqual(["user:u8"]);
    expect(rows[0].paidWithoutCompany).toBe(false);
  });

  it("una empresa sin renglón de suscripciones es «Sin plan»; si no llegaron, el estado queda sin dato", () => {
    expect(buildClientRows({ ...base, companies: [company("c1", "u1")] })[0].state).toBe("NEVER_PAID");
    expect(buildClientRows({ ...base, companies: [company("c1", "u1")], clients: null })[0].state).toBeNull();
  });

  it("copia el canal de adquisición del cliente; sin cliente queda en null", () => {
    const rows = buildClientRows({
      ...base,
      companies: [company("c1", "u1"), company("c2", "u2"), company("c3", "u3")],
      clients: clients([client("u1", { acquisitionChannel: "META_ADS" }), client("u2")]),
    });
    expect(rows.map((r) => r.acquisitionChannel)).toEqual(["META_ADS", null, null]);
  });

  it("marca exenta y renovación apagada (solo Flow y Shopify, no manual)", () => {
    const rows = buildClientRows({
      ...base,
      companies: [company("c1", "u1"), company("c2", "u2")],
      clients: clients([client("u1", { autoRenewal: false }), client("u2", { gateway: "MANUAL", autoRenewal: false })], {
        exemptCompanyIds: ["c2"],
        suspendedCompanyIds: [],
        accessOverrides: [],
      }),
    });
    expect(rows[0]).toMatchObject({ exempt: false, renewalOff: true });
    expect(rows[1]).toMatchObject({ exempt: true, renewalOff: false });
  });

  it("renewalOff true para SHOPIFY pagando con autoRenewal false", () => {
    const rows = buildClientRows({
      ...base,
      companies: [company("c1", "u1"), company("c2", "u2"), company("c3", "u3")],
      clients: clients([
        client("u1", { gateway: "SHOPIFY", autoRenewal: false }),
        client("u2", { gateway: "SHOPIFY", autoRenewal: true }),
        client("u3", { gateway: "SHOPIFY", autoRenewal: false, state: "OVERDUE" }),
      ]),
    });
    expect(rows.map((r) => r.renewalOff)).toEqual([true, false, false]);
  });

  it("empresa sin fila de uso con la respuesta en 200 = ceros; sin respuesta = sin datos", () => {
    const [conUso] = buildClientRows({ ...base, companies: [company("c1", "u1")] });
    expect(conUso.usageKnown).toBe(true);
    expect(conUso.usage).toMatchObject({ created: 0, worked: 0 });
    const [sinUso] = buildClientRows({ ...base, companies: [company("c1", "u1")], usage: null });
    expect(sinUso.usageKnown).toBe(false);
    expect(sinUso.usage).toBeNull();
  });

  it("el último ingreso es el mayor entre el dueño y su equipo", () => {
    const [row] = buildClientRows({
      ...base,
      companies: [company("c1", "u1")],
      users: [
        user("u1", { lastSignInAt: diasAtras(20) }),
        user("u2", { companyId: "c1", lastSignInAt: diasAtras(2) }),
        user("u3", { companyId: "c2", lastSignInAt: diasAtras(0) }),
      ],
    });
    expect(row.team.map((u) => u.id).sort()).toEqual(["u1", "u2"]);
    expect(row.lastSignInAt).toBe(diasAtras(2));
    expect(row.usageState).toBe("ACTIVA");
  });

  it("sin usuarios no se inventa el uso: solo es Activa si trabajó", () => {
    const rows = buildClientRows({
      ...base,
      companies: [company("c1", "u1"), company("c2", "u2")],
      users: null,
      usage: usage([{ companyId: "c1", worked: 3 }]),
    });
    expect(rows[0]).toMatchObject({ signInKnown: false, usageState: "ACTIVA" });
    expect(rows[1]).toMatchObject({ signInKnown: false, usageState: null });
  });

  it("abandonada que recibe pedidos o leads lleva la marca", () => {
    const [row] = buildClientRows({
      ...base,
      companies: [company("c1", "u1")],
      users: [user("u1", { lastSignInAt: diasAtras(90) })],
      usage: usage([{ companyId: "c1", created: 0, leads: 4 }]),
    });
    expect(row).toMatchObject({ usageState: "ABANDONADA", receivesNobodyEnters: true });
  });
});

describe("baja programada", () => {
  const fila = (over: Partial<AdminClient>) =>
    buildClientRows({ ...base, companies: [company("c1", "u1")], clients: clients([client("u1", over)]) })[0];

  it("filaConBajaProgramada: la fila lo sabe con el cancelRequestedAt de la suscripción", () => {
    expect(fila({ cancelRequestedAt: "2026-12-01T10:30:00", cancelReason: "Cierra el negocio", canUndoCancel: true }).bajaProgramada).toBe(true);
    expect(fila({ cancelRequestedAt: "2026-12-01T10:30:00", gateway: "FLOW" }).bajaProgramada).toBe(true);
    expect(fila({}).bajaProgramada).toBe(false);
  });

  it("filaConBajaProgramada: un ms-subscription viejo no manda el campo y no hay baja", () => {
    const viejo = { ...client("u1") } as Partial<AdminClient>;
    delete viejo.cancelRequestedAt;
    expect(fila(viejo).bajaProgramada).toBe(false);
  });

  it("filaConBajaProgramada: quien ya se fue o no tiene suscripción no tiene baja programada", () => {
    // La baja ya rigió (o se cortó): el estado es «Se fue» y la ficha no ofrece acciones sobre ella.
    expect(fila({ state: "LOST", cancelRequestedAt: "2026-12-01T10:30:00" }).bajaProgramada).toBe(false);
    const sinSuscripcion = buildClientRows({ ...base, companies: [company("c2", "u2")], clients: clients([]) })[0];
    expect(sinSuscripcion.bajaProgramada).toBe(false);
  });

  it("bajaTerminadaNoEsProgramada: cortada o terminada sin haber pagado (NEVER_PAID) tampoco es una baja programada", () => {
    // `cancelNowLocked` deja la suscripción en CANCELED con `cancelRequestedAt` lleno: sin pagos el estado es «Sin plan».
    expect(fila({ state: "NEVER_PAID", cancelRequestedAt: "2026-12-01T10:30:00" }).bajaProgramada).toBe(false);
    // El backend nunca informa una baja programada como en mora: ya no se le espera cobro.
    expect(fila({ state: "OVERDUE", cancelRequestedAt: "2026-12-01T10:30:00" }).bajaProgramada).toBe(false);
  });

  it("solo pagando o de cortesía hay una baja programada", () => {
    expect(fila({ state: "PAYING", cancelRequestedAt: "2026-12-01T10:30:00" }).bajaProgramada).toBe(true);
    expect(fila({ state: "COURTESY", cancelRequestedAt: "2026-12-01T10:30:00" }).bajaProgramada).toBe(true);
  });

  it("renovacionApagadaSinBajas: la baja de Flow apaga la renovación, pero no es una renovación apagada por error", () => {
    expect(fila({ autoRenewal: false }).renewalOff).toBe(true);
    expect(fila({ autoRenewal: false, cancelRequestedAt: "2026-12-01T10:30:00" })).toMatchObject({
      renewalOff: false,
      bajaProgramada: true,
    });
  });
});

describe("usageState", () => {
  it.each([
    [7, 0, "ACTIVA"],
    [8, 0, "FRIA"],
    [30, 0, "FRIA"],
    [31, 0, "ABANDONADA"],
    [90, 3, "ACTIVA"],
  ])("último ingreso hace %i días y %i trabajados → %s", (dias, trabajados, esperado) => {
    expect(usageState(diasAtras(dias), true, trabajados, NOW)).toBe(esperado);
  });

  it.each([
    [7.5, "hace 7 días", "ACTIVA"],
    [8.4, "hace 8 días", "FRIA"],
    [30.9, "hace 1 mes", "FRIA"],
    [31.1, "hace 1 mes", "ABANDONADA"],
  ])("8: con %f días la pantalla dice «%s» y el estado %s (los días se redondean igual hacia abajo)", (dias, texto, esperado) => {
    expect(haceTexto(diasAtras(dias), NOW)).toBe(texto);
    expect(usageState(diasAtras(dias), true, 0, NOW)).toBe(esperado);
  });

  it("nunca entró y no trabajó → Abandonada; sin uso conocido → sin dato", () => {
    expect(usageState(null, true, 0, NOW)).toBe("ABANDONADA");
    expect(usageState(diasAtras(40), true, null, NOW)).toBeNull();
  });
});

describe("accessLabel", () => {
  const [row] = buildClientRows({ ...base, companies: [company("c1", "u1")], clients: clients([client("u1")]) });
  const rowSinPlan = buildClientRows({ ...base, companies: [company("c3", "u3")] })[0];

  it("sin fecha límite no se muestra", () => {
    expect(accessLabel(row, clients([client("u1")]))).toBeNull();
  });

  it("exenta, fuera del piloto, según la suscripción o sin suscripción", () => {
    const conFecha = { accessDeadline: "2026-12-15" };
    expect(accessLabel({ ...row, exempt: true }, clients([], conFecha))).toBe("Exenta");
    expect(accessLabel(row, clients([], { ...conFecha, pilotCompanyIds: ["c2"] }))).toBe("OK");
    expect(accessLabel({ ...row, client: client("u1", { access: "BLOQUEADO" }) }, clients([], conFecha))).toBe("Bloqueado");
    expect(accessLabel(rowSinPlan, clients([], conFecha))).toBe("Aviso");
  });
});

describe("suspensión y exenciones del panel", () => {
  const override = (companyId: string, kind: "EXEMPT" | "SUSPEND") => ({
    companyId,
    kind,
    until: null,
    reason: "motivo",
    createdBy: null,
    createdAt: "2026-12-01T12:00:00Z",
  });

  it("suspendida gana a exenta y no necesita fecha límite", () => {
    const fuente = clients([client("u1")], { exemptCompanyIds: ["c1"], suspendedCompanyIds: ["c1"] });
    const [row] = buildClientRows({ ...base, companies: [company("c1", "u1")], clients: fuente });
    expect(row.suspended).toBe(true);
    expect(accessLabel(row, fuente)).toBe("Suspendida");
  });

  it("cada fila trae solo las exenciones y suspensiones de su empresa", () => {
    const fuente = clients([], { accessOverrides: [override("c1", "EXEMPT"), override("c2", "SUSPEND")] });
    const [c1, c2] = buildClientRows({ ...base, companies: [company("c1", "u1"), company("c2", "u2")], clients: fuente });
    expect(c1.overrides.map((o) => o.kind)).toEqual(["EXEMPT"]);
    expect(c2.overrides.map((o) => o.kind)).toEqual(["SUSPEND"]);
    expect(c1.suspended).toBe(false);
  });
});

describe("buildAvisos", () => {
  const todos = () => {
    const companies = [company("c1", "u1"), company("c2", "u2")];
    const cl = clients([
      client("u1", { state: "OVERDUE", endDate: "2026-11-27", lastFailedAt: "2026-11-28T09:00:00" }),
      client("u2", { autoRenewal: false }),
      client("u9"),
      client("u5", { state: "NEVER_PAID", paymentsCount: 0, checkoutAttempts: 1 }),
    ]);
    const users = [
      user("u1", { lastSignInAt: diasAtras(60) }),
      user("u2", { lastSignInAt: diasAtras(1) }),
      user("u9"),
      user("u5", { roleName: "USUARIO", createdAt: "2026-11-10T15:00:00Z" }),
      user("u6", { roleName: "USUARIO", createdAt: "2026-11-11T15:00:00Z" }),
    ];
    const uso = usage([{ companyId: "c1", created: 12 }]);
    const ov = overview({
      overdue: { customers: 2, amount: 257 },
      expiring: [
        { userId: "u2", subscriptionId: "s2", plan: "Basic", gateway: "FLOW", endDate: "2026-12-05", amount: 99, autoRenewal: true, scheduled: false },
        { userId: "u3", subscriptionId: "s3", plan: "Basic", gateway: "MANUAL", endDate: "2026-12-09", amount: 99, autoRenewal: false, scheduled: false },
        { userId: "u4", subscriptionId: "s4", plan: "Basic", gateway: "MANUAL", endDate: "2026-12-20", amount: 99, autoRenewal: false, scheduled: false },
      ],
    });
    const rows = buildClientRows({ companies, clients: cl, users, usage: uso, now: NOW });
    return { overview: ov, clients: cl, rows, users, companies, now: NOW };
  };

  it("arma cada aviso con su texto y su enlace, en orden", () => {
    expect(buildAvisos(todos())).toEqual([
      { id: "sin-empresa", tono: "bad", texto: "1 cliente pagó y no tiene empresa", href: "/superadmin/clientes?filtro=sin-empresa" },
      { id: "mora", tono: "bad", texto: "2 en mora · S/ 257 · 1 cobro rechazado", href: "/superadmin/clientes?filtro=mora" },
      { id: "vencen", tono: "warn", texto: "2 vencen en 7 días · 1 se cobra a mano", href: "/superadmin/ingresos?dias=7#vencimientos" },
      { id: "renovacion", tono: "warn", texto: "1 paga y tiene la renovación apagada", href: "/superadmin/clientes?filtro=renovacion-apagada" },
      {
        id: "registrados",
        tono: "info",
        texto: "2 se registraron en noviembre y no pagaron · 1 lo intentó",
        href: "/superadmin/usuarios?filtro=sin-pagar&mes=2026-11",
      },
      { id: "sin-uso", tono: "warn", texto: "1 cuenta recibe pedidos y nadie entra", href: "/superadmin/clientes?uso=recibe-sin-uso" },
    ]);
  });

  it("el aviso de renovación apagada cuenta también a quien paga por Shopify", () => {
    const cl = clients([
      client("u2", { autoRenewal: false }),
      client("u3", { gateway: "SHOPIFY", autoRenewal: false }),
      client("u4", { gateway: "SHOPIFY", autoRenewal: true }),
      client("u5", { gateway: "MANUAL", autoRenewal: false }),
    ]);
    const avisos = buildAvisos({ overview: overview(), clients: cl, rows: [], users: [], companies: [], now: NOW });
    expect(avisos.find((a) => a.id === "renovacion")?.texto).toBe("2 pagan y tienen la renovación apagada");
  });

  it("sin suscripciones no salen los avisos que dependen de ellas", () => {
    const ids = buildAvisos({ ...todos(), overview: null }).map((a) => a.id);
    expect(ids).not.toContain("mora");
    expect(ids).not.toContain("vencen");
    expect(ids).toContain("sin-empresa");
  });

  it("con todo en cero no hay avisos", () => {
    expect(buildAvisos({ overview: overview(), clients: clients([]), rows: [], users: [], companies: [], now: NOW })).toEqual([]);
  });

  describe("bajas programadas en los próximos 7 días", () => {
    const armar = (lista: { id: string; over: Partial<AdminClient> }[], ahora: Date = NOW) => {
      const companies = lista.map((x) => company(x.id, `u-${x.id}`));
      const cl = clients(lista.map((x) => client(`u-${x.id}`, x.over)));
      const rows = buildClientRows({ companies, clients: cl, users: [], usage: null, now: ahora });
      return { overview: overview(), clients: cl, rows, users: [], companies, now: ahora };
    };
    const aviso = (f: ReturnType<typeof armar>) => buildAvisos(f).find((a) => a.id === "bajas-7-dias");
    const conBaja = (endDate: string | null, over: Partial<AdminClient> = {}): Partial<AdminClient> => ({
      endDate,
      cancelRequestedAt: "2026-11-30T10:00:00",
      cancelReason: "motivo",
      canUndoCancel: true,
      ...over,
    });

    it("avisosSumanBajasDeLos7Dias", () => {
      const f = armar([
        { id: "c1", over: conBaja("2026-12-02") }, // hoy: cuenta
        { id: "c2", over: conBaja("2026-12-09") }, // hoy + 7: cuenta
        { id: "c3", over: conBaja("2026-12-10") }, // hoy + 8: no
        { id: "c4", over: conBaja("2026-12-01") }, // ya pasó: no
        { id: "c5", over: { endDate: "2026-12-05", cancelRequestedAt: null } }, // sin baja programada: no
        { id: "c6", over: conBaja("2026-12-05", { state: "LOST" }) }, // ya se fue: no
        { id: "c7", over: conBaja(null) }, // sin fecha de fin: no
        { id: "c8", over: conBaja("2026-12-05", { state: "NEVER_PAID" }) }, // cortada sin haber pagado: no
        { id: "c9", over: conBaja("2026-12-05", { state: "OVERDUE" }) }, // el backend no la informa en mora: no
      ]);
      expect(aviso(f)).toEqual({
        id: "bajas-7-dias",
        tono: "warn",
        texto: "2 bajas programadas en los próximos 7 días",
        href: "/superadmin/clientes?filtro=baja-programada",
      });
    });

    it("en singular", () => {
      const f = armar([{ id: "c1", over: conBaja("2026-12-05") }]);
      expect(aviso(f)?.texto).toBe("1 baja programada en los próximos 7 días");
    });

    it("sin bajas que caigan en la semana no sale el aviso", () => {
      expect(aviso(armar([{ id: "c1", over: conBaja("2026-12-20") }]))).toBeUndefined();
    });

    it("el día de Lima manda: a las 02:00 UTC todavía es el 2 en Lima, no el 3", () => {
      // 3-dic 02:00 UTC = 2-dic 21:00 en Lima: hoy es el 2 y la del 2 cuenta. Con el día de UTC (3), la del 2 ya habría
      // pasado y solo contaría la del 9.
      const f = armar(
        [
          { id: "c1", over: conBaja("2026-12-02") },
          { id: "c2", over: conBaja("2026-12-09") },
        ],
        new Date("2026-12-03T02:00:00Z"),
      );
      expect(aviso(f)?.texto).toBe("2 bajas programadas en los próximos 7 días");
    });

    it("una suscripción con dos empresas cuenta una sola vez", () => {
      const companies = [company("c1", "u1"), company("c2", "u1")];
      const cl = clients([client("u1", conBaja("2026-12-05"))]);
      const rows = buildClientRows({ companies, clients: cl, users: [], usage: null, now: NOW });
      expect(rows.filter((r) => r.bajaProgramada)).toHaveLength(2);
      const f = { overview: overview(), clients: cl, rows, users: [], companies, now: NOW };
      expect(aviso(f)?.texto).toBe("1 baja programada en los próximos 7 días");
    });
  });

  describe("las bajas no cuentan como renovación apagada ni como vencimientos", () => {
    const BAJA = { cancelRequestedAt: "2026-11-30T10:00:00", cancelReason: "motivo", canUndoCancel: false };
    const armar = (lista: { id: string; over: Partial<AdminClient> }[], expiring: AdminOverview["expiring"] = []) => {
      const companies = lista.map((x) => company(x.id, `u-${x.id}`));
      const cl = clients(lista.map((x) => client(`u-${x.id}`, x.over)));
      const rows = buildClientRows({ companies, clients: cl, users: [], usage: null, now: NOW });
      return { overview: overview({ expiring }), clients: cl, rows, users: [], companies, now: NOW };
    };
    const vence = (userId: string, gateway: string, endDate = "2026-12-05"): AdminOverview["expiring"][number] => ({
      userId,
      subscriptionId: `s-${userId}`,
      plan: "Basic",
      gateway,
      endDate,
      amount: 99,
      autoRenewal: gateway === "FLOW",
      scheduled: false,
    });

    it("renovacionApagadaSinBajas: la baja de Flow (autoRenewal=false) no suma al aviso de renovación apagada", () => {
      const f = armar([
        { id: "c1", over: { autoRenewal: false } }, // apagada por otra vía: cuenta
        { id: "c2", over: { autoRenewal: false, ...BAJA } }, // la baja del panel: no
      ]);
      const aviso = buildAvisos(f).find((a) => a.id === "renovacion");
      expect(aviso?.texto).toBe("1 paga y tiene la renovación apagada");
      expect(f.rows.filter((r) => r.renewalOff).map((r) => r.companyId)).toEqual(["c1"]);
    });

    it("renovacionApagadaSinBajas: si todas las apagadas son bajas, no sale el aviso", () => {
      const f = armar([{ id: "c1", over: { autoRenewal: false, ...BAJA } }]);
      expect(buildAvisos(f).map((a) => a.id)).not.toContain("renovacion");
    });

    it("vencenSinBajas: quienes tienen una baja programada se restan de «vencen» y de «se cobran a mano»", () => {
      const f = armar(
        [
          { id: "c1", over: { gateway: "MANUAL", autoRenewal: false } }, // vence y se cobra a mano
          { id: "c2", over: { gateway: "MANUAL", autoRenewal: false, ...BAJA } }, // vence pero se va: no
          { id: "c3", over: { gateway: "FLOW", ...BAJA } }, // vence pero se va: no
          { id: "c4", over: { gateway: "FLOW" } }, // vence y renueva solo
        ],
        [vence("u-c1", "MANUAL"), vence("u-c2", "MANUAL"), vence("u-c3", "FLOW"), vence("u-c4", "FLOW")],
      );
      expect(buildAvisos(f).find((a) => a.id === "vencen")?.texto).toBe("2 vencen en 7 días · 1 se cobra a mano");
    });

    it("vencenSinBajas: si todas las que vencen tienen baja, no sale el aviso", () => {
      const f = armar([{ id: "c1", over: { gateway: "MANUAL", autoRenewal: false, ...BAJA } }], [vence("u-c1", "MANUAL")]);
      expect(buildAvisos(f).map((a) => a.id)).not.toContain("vencen");
    });

    it("vencenSinBajas: una baja ya terminada (NEVER_PAID) no resta: no era una baja programada", () => {
      const f = armar([{ id: "c1", over: { gateway: "MANUAL", state: "NEVER_PAID", ...BAJA } }], [vence("u-c1", "MANUAL")]);
      expect(buildAvisos(f).find((a) => a.id === "vencen")?.texto).toBe("1 vence en 7 días · 1 se cobra a mano");
    });
  });

  describe("«N vencen en 7 días» lleva a la tabla de 7 días (plan 13 M1, menor 4)", () => {
    const venceEl = (userId: string, endDate: string) => ({
      userId,
      subscriptionId: `s-${userId}`,
      plan: "Basic",
      gateway: "FLOW" as const,
      endDate,
      amount: 99,
      autoRenewal: true,
      scheduled: false,
    });

    it("4: la tabla y el aviso cuentan lo mismo: hasta hoy + 7 días, sin quien tiene la baja programada", () => {
      const expiring = [venceEl("u1", "2026-12-02"), venceEl("u2", "2026-12-09"), venceEl("u3", "2026-12-10"), venceEl("u4", "2026-12-05")];
      const sinBaja = new Set<string>();
      expect(vencenEn(expiring, "2026-12-02", 7, sinBaja).map((e) => e.userId)).toEqual(["u1", "u2", "u4"]);
      expect(vencenEn(expiring, "2026-12-02", 30, sinBaja)).toHaveLength(4);
      expect(vencenEn(expiring, "2026-12-02", 7, new Set(["u4"])).map((e) => e.userId)).toEqual(["u1", "u2"]);
    });

    it("4: usuariosConBaja toma el dueño de cada fila con baja programada", () => {
      const filas = buildClientRows({
        companies: [company("c1", "u1"), company("c2", "u2")],
        clients: clients([client("u1", { cancelRequestedAt: "2026-12-01T10:00:00" }), client("u2")]),
        users: null,
        usage: null,
        now: NOW,
      });
      expect([...usuariosConBaja(filas)]).toEqual(["u1"]);
    });
  });

  describe("suspendidas y exenciones por vencer", () => {
    const exencion = (companyId: string, until: string | null, kind: "EXEMPT" | "SUSPEND" = "EXEMPT") => ({
      companyId,
      kind,
      until,
      reason: "motivo",
      createdBy: null,
      createdAt: "2026-11-20T12:00:00Z",
    });
    const armar = (over: Partial<AdminClients>, ahora: Date = NOW) => {
      const companies = [company("c1", "u1"), company("c2", "u2"), company("c3", "u3")];
      const cl = clients([], over);
      const rows = buildClientRows({ companies, clients: cl, users: [], usage: null, now: ahora });
      return { overview: overview(), clients: cl, rows, users: [], companies, now: ahora };
    };

    it("avisosSumanSuspendidasYExencionesPorVencer", () => {
      const f = armar({
        suspendedCompanyIds: ["c1", "c2"],
        accessOverrides: [exencion("c1", null, "SUSPEND"), exencion("c2", null, "SUSPEND"), exencion("c3", "2026-12-05")],
      });
      expect(buildAvisos(f)).toEqual([
        { id: "suspendidas", tono: "bad", texto: "2 suspendidas", href: "/superadmin/clientes?filtro=suspendidas" },
        { id: "exenciones", tono: "warn", texto: "1 exención vence en 7 días", href: "/superadmin/clientes?exentas=1" },
      ]);
    });

    it("en singular y plural", () => {
      const una = buildAvisos(armar({ suspendedCompanyIds: ["c1"] }));
      expect(una.map((a) => a.texto)).toEqual(["1 suspendida"]);
      const dos = buildAvisos(armar({ accessOverrides: [exencion("c1", "2026-12-03"), exencion("c2", "2026-12-04")] }));
      expect(dos.map((a) => a.texto)).toEqual(["2 exenciones vencen en 7 días"]);
    });

    it("cuenta las exenciones desde hoy hasta hoy + 7, ambos incluidos", () => {
      const f = armar({
        accessOverrides: [
          exencion("c1", "2026-12-01"), // venció ayer
          exencion("c2", "2026-12-02"), // vence hoy
          exencion("c3", "2026-12-09"), // hoy + 7
          exencion("c4", "2026-12-10"), // hoy + 8
        ],
      });
      expect(buildAvisos(f).find((a) => a.id === "exenciones")?.texto).toBe("2 exenciones vencen en 7 días");
    });

    it("la exención sin fecha nunca vence y la suspensión no cuenta como exención", () => {
      const f = armar({
        accessOverrides: [exencion("c1", null), exencion("c2", "2026-12-05", "SUSPEND")],
      });
      expect(buildAvisos(f).map((a) => a.id)).not.toContain("exenciones");
    });

    // 10-dic 03:00 UTC = 9-dic 22:00 en Lima: hoy en Lima es el 9, en UTC sería el 10. Cada caso da otra cosa según el reloj.
    const NOCHE_LIMA = new Date("2026-12-10T03:00:00Z");

    it("el día de hoy es el de Lima, no el de UTC: la que vence el 9 todavía cuenta", () => {
      const f = armar({ accessOverrides: [exencion("c1", "2026-12-09")] }, NOCHE_LIMA);
      expect(buildAvisos(f).find((a) => a.id === "exenciones")?.texto).toBe("1 exención vence en 7 días");
    });

    it("el día de hoy es el de Lima, no el de UTC: la que vence el 17 queda fuera de los 7 días", () => {
      const f = armar({ accessOverrides: [exencion("c1", "2026-12-17")] }, NOCHE_LIMA);
      expect(buildAvisos(f).map((a) => a.id)).not.toContain("exenciones");
    });

    it("una fecha límite con hora se pasa al día de Lima antes de comparar: el borde de arriba", () => {
      const f = armar({
        accessOverrides: [
          exencion("c1", "2026-12-10T03:00:00Z"), // 9-dic 22:00 en Lima: hoy + 7, cuenta
          exencion("c2", "2026-12-10T05:00:00Z"), // 10-dic 00:00 en Lima: hoy + 8, no cuenta
        ],
      });
      expect(buildAvisos(f).find((a) => a.id === "exenciones")?.texto).toBe("1 exención vence en 7 días");
    });

    it("una fecha límite con hora se pasa al día de Lima antes de comparar: el borde de abajo", () => {
      // 2-dic 04:00 UTC = 1-dic 23:00 en Lima: venció ayer. Comparada como texto crudo parecería de hoy.
      const f = armar({ accessOverrides: [exencion("c1", "2026-12-02T04:00:00Z")] });
      expect(buildAvisos(f).map((a) => a.id)).not.toContain("exenciones");
    });

    it("sin las suscripciones no salen; sin las empresas no sale la de suspendidas", () => {
      const conTodo = armar({ suspendedCompanyIds: ["c1"], accessOverrides: [exencion("c2", "2026-12-05")] });
      const sinSubs = buildAvisos({ ...conTodo, clients: null }).map((a) => a.id);
      expect(sinSubs).not.toContain("suspendidas");
      expect(sinSubs).not.toContain("exenciones");
      const sinEmpresas = buildAvisos({ ...conTodo, companies: null, rows: [] }).map((a) => a.id);
      expect(sinEmpresas).not.toContain("suspendidas");
      expect(sinEmpresas).toContain("exenciones");
    });
  });
});

describe("buildAvisos: servicios y SUNAT (plan 11)", () => {
  const base = () => ({ overview: overview(), clients: clients([]), rows: [], users: [], companies: [], now: NOW });
  const servicios = (...estados: string[]) => estados.map((estado, i) => ({ id: `s${i}`, estado }));
  const sunat = (count24h: number) => ({ ok: true, data: { rechazados: { count24h } } });
  const HREF = "/superadmin/integraciones#servicios";

  it("avisosSumanServiciosCaidosYRechazos: «N servicios no responden» y «SUNAT: N rechazados en 24 h» salen con su enlace", () => {
    const plataforma = { servicios: servicios("ok", "caido", "caido", "lento"), problemas: { sunat: sunat(3) } };
    expect(buildAvisos({ ...base(), plataforma })).toEqual([
      { id: "servicios", tono: "bad", texto: "2 servicios no responden", href: HREF },
      { id: "sunat-rechazados", tono: "bad", texto: "SUNAT: 3 rechazados en 24 h", href: HREF },
    ]);
  });

  it("en singular", () => {
    const plataforma = { servicios: servicios("caido"), problemas: { sunat: sunat(1) } };
    expect(buildAvisos({ ...base(), plataforma }).map((a) => a.texto)).toEqual(["1 servicio no responde", "SUNAT: 1 rechazado en 24 h"]);
  });

  it("solo cuando no son cero: un servicio lento o sin configurar no es un servicio caído", () => {
    const plataforma = { servicios: servicios("ok", "lento", "sin-configurar"), problemas: { sunat: sunat(0) } };
    expect(buildAvisos({ ...base(), plataforma })).toEqual([]);
  });

  it("sin la lectura de la plataforma, o con el bloque de SUNAT caído, no salen y los demás avisos siguen igual", () => {
    expect(buildAvisos({ ...base(), plataforma: null })).toEqual([]);
    const soloServicios = { servicios: servicios("caido"), problemas: { sunat: { ok: false } } };
    expect(buildAvisos({ ...base(), plataforma: soloServicios }).map((a) => a.id)).toEqual(["servicios"]);
  });

  it("no toca los avisos que ya había: salen los mismos, en el mismo orden, detrás de los dos nuevos", () => {
    const f = {
      ...base(),
      overview: overview({ overdue: { customers: 2, amount: 257 } }),
    };
    const antes = buildAvisos(f);
    expect(antes.length).toBeGreaterThan(0);
    const plataforma = { servicios: servicios("caido"), problemas: { sunat: sunat(2) } };
    const despues = buildAvisos({ ...f, plataforma });
    expect(despues.slice(2)).toEqual(antes);
    expect(despues.slice(0, 2).map((a) => a.id)).toEqual(["servicios", "sunat-rechazados"]);
  });
});

describe("registradosSinPagar", () => {
  it("solo usuarios sin empresa, sin pagos de plan, con rol USUARIO", () => {
    const users = [
      user("a", { roleName: "USUARIO", createdAt: "2026-12-01T03:00:00Z" }),
      user("b", { roleName: "ADMINISTRADOR" }),
      user("c", { roleName: "USUARIO", companyId: "c1" }),
      user("d", { roleName: "USUARIO" }),
      user("e", { roleName: "USUARIO" }),
      user("f", { roleName: "USUARIO" }),
    ];
    const result = registradosSinPagar(users, [company("c9", "d")], clients([
      client("e", { paymentsCount: 1 }),
      client("f", { state: "NEVER_PAID", paymentsCount: 0, checkoutAttempts: 2 }),
    ]));
    expect(result.map((r) => [r.user.id, r.mes, r.intento])).toEqual([
      ["a", "2026-11", false],
      ["f", "2026-10", true],
    ]);
  });
});

describe("pendientesDeAlta (pestaña Altas)", () => {
  const pendientes = (users: UserSummary[], companies: Company[], list: AdminClient[]) =>
    pendientesDeAlta({ users, companies, clients: clients(list), now: NOW });
  const ids = (r: ReturnType<typeof pendientesDeAlta>) => ({
    primera: r.conPlanSinEmpresa.map((f) => f.ownerId),
    segunda: r.sinPlan.map((f) => f.user.id),
  });

  it("con plan y sin empresa: paga, en mora o en cortesía; una cortesía cae en la primera lista", () => {
    const users = [
      user("paga", { roleName: "ADMINISTRADOR" }),
      user("mora", { roleName: "ADMINISTRADOR" }),
      user("cortesia", { roleName: "ADMINISTRADOR" }),
      user("seFue", { roleName: "ADMINISTRADOR" }),
      user("conEmpresa", { roleName: "ADMINISTRADOR" }),
    ];
    const r = pendientes(users, [company("c1", "conEmpresa")], [
      client("paga", { state: "PAYING" }),
      client("mora", { state: "OVERDUE" }),
      client("cortesia", { state: "COURTESY", gateway: "MANUAL", paymentsCount: 0 }),
      client("seFue", { state: "LOST" }),
      client("conEmpresa", { state: "PAYING" }),
    ]);
    expect(ids(r).primera.sort()).toEqual(["cortesia", "mora", "paga"]);
    // Ninguna sale en la segunda: la cortesía tiene 0 pagos, pero ya está en la primera; el que se fue pagó.
    expect(ids(r).segunda).toEqual([]);
  });

  it("sin plan: USUARIO o ADMINISTRADOR sin empresa y sin pagos; un alta cortada tras el paso 1 cae en la segunda", () => {
    const users = [
      user("solo", { roleName: "USUARIO", createdAt: "2026-12-01T03:00:00Z" }),
      user("cortada", { roleName: "ADMINISTRADOR", createdAt: "2026-12-02T03:00:00Z" }),
      user("intento", { roleName: "USUARIO" }),
      user("paga", { roleName: "USUARIO" }),
      user("equipo", { roleName: "ADMINISTRADOR", companyId: "c1" }),
      user("dueña", { roleName: "ADMINISTRADOR" }),
      user("vendedor", { roleName: "VENTAS" }),
    ];
    const r = pendientes(users, [company("c1", "dueña")], [
      client("cortada", { state: "NEVER_PAID", plan: null, paymentsCount: 0 }),
      client("intento", { state: "NEVER_PAID", plan: null, paymentsCount: 0, checkoutAttempts: 1 }),
      client("paga", { state: "PAYING", paymentsCount: 1 }),
    ]);
    expect(ids(r).segunda.sort()).toEqual(["cortada", "intento", "solo"]);
    expect(r.sinPlan.find((f) => f.user.id === "intento")?.intento).toBe(true);
    expect(r.sinPlan.find((f) => f.user.id === "cortada")?.intento).toBe(false);
    expect(r.sinPlan.find((f) => f.user.id === "solo")?.mes).toBe("2026-11");
    // «paga» (USUARIO con pagos y sin empresa) está en la primera.
    expect(ids(r).primera).toEqual(["paga"]);
  });

  it("nadie aparece en las dos listas", () => {
    const users = [
      user("a", { roleName: "ADMINISTRADOR" }),
      user("b", { roleName: "ADMINISTRADOR" }),
      user("c", { roleName: "USUARIO" }),
      user("d", { roleName: "ADMINISTRADOR" }),
    ];
    const r = pendientes(users, [], [
      client("a", { state: "COURTESY", paymentsCount: 0 }),
      client("b", { state: "NEVER_PAID", paymentsCount: 0 }),
      client("d", { state: "OVERDUE", paymentsCount: 0 }),
    ]);
    const { primera, segunda } = ids(r);
    expect(primera.sort()).toEqual(["a", "d"]);
    expect(segunda.sort()).toEqual(["b", "c"]);
    expect(primera.filter((id) => segunda.includes(id as string))).toEqual([]);
  });

  it("deja igual a lo que usan Resumen y los avisos", () => {
    const users = [user("cortesia", { roleName: "ADMINISTRADOR" }), user("cortada", { roleName: "ADMINISTRADOR" })];
    const lista = [client("cortesia", { state: "COURTESY", paymentsCount: 0 })];
    const filas = buildClientRows({ companies: [], clients: clients(lista), users, usage: null, now: NOW });
    expect(filas.filter((f) => f.paidWithoutCompany)).toEqual([]);
    expect(registradosSinPagar(users, [], clients(lista))).toEqual([]);
  });
});

describe("edición, roles y bloques", () => {
  it("solo manda lo que cambió; null y vacío son lo mismo", () => {
    expect(changedUserFields({ address: null, name: "Ana" }, { address: "", name: "Ana " })).toEqual({});
    expect(changedUserFields({ phoneNumber: "999", name: "Ana" }, { phoneNumber: "988", name: "Ana" })).toEqual({
      phoneNumber: "988",
    });
  });

  it("la pasarela se muestra en castellano", () => {
    expect(gatewayLabel("FLOW")).toBe("Flow");
    expect(gatewayLabel("MANUAL")).toBe("Manual");
    expect(gatewayLabel("MERCADOPAGO")).toBe("Mercado Pago");
    expect(gatewayLabel("SHOPIFY")).toBe("Shopify");
    expect(gatewayLabel(null)).toBe("—");
  });

  it("un rol propio se muestra como tal", () => {
    expect(roleLabel("CUSTOM_abc")).toBe("Rol propio");
    expect(isCustomRole("CUSTOM_abc")).toBe(true);
    expect(roleLabel("VENTAS")).toBe("VENTAS");
    expect(roleLabel(null)).toBe("Sin rol");
  });

  it("401/403 es falta de permiso; el resto, bloque no disponible", () => {
    expect(blockProblem({ response: { status: 403 } })).toBe("permiso");
    expect(blockProblem({ response: { status: 401 } })).toBe("permiso");
    expect(blockProblem({ response: { status: 404 } })).toBe("no-disponible");
    expect(blockProblem(new Error("Network Error"))).toBe("no-disponible");
  });
});

describe("mesesConMovimiento", () => {
  const vacio = { collectedPlan: 0, collectedOther: 0, customers: 0, newCustomers: 0, newAmount: 0, renewed: 0, renewedAmount: 0, returned: 0, returnedAmount: 0, lost: 0, lostAmount: 0, failed: 0, failedAmount: 0, closingMrr: 0, closingCustomers: 0 };
  it("descarta los meses anteriores al primer movimiento", () => {
    const meses = [
      { ...vacio, month: "2026-08" },
      { ...vacio, month: "2026-09", failed: 1 },
      { ...vacio, month: "2026-10" },
    ];
    expect(mesesConMovimiento(meses).map((m) => m.month)).toEqual(["2026-09", "2026-10"]);
    expect(mesesConMovimiento([{ ...vacio, month: "2026-08" }])).toEqual([]);
  });
});


describe("integraciones por empresa (plan 18 F2)", () => {
  it("dinsidesTieneNombre: el código dinsides se muestra «Dinsides»; uno que no conocemos, tal cual", () => {
    expect(nombreIntegracion("dinsides")).toBe("Dinsides");
    expect(nombreIntegracion("tiktok")).toBe("tiktok");
  });

  // La regla de acceso encendida; sin plan = lo que diga `accessWithoutSubscription`.
  const REGLA = { accessDeadline: "2026-12-15", accessWithoutSubscription: "BLOQUEADO" as const };
  const conectadas = (companyId: string, codigos: string[], ultimaActividad: string | null = null): IntegracionesDeEmpresa => ({
    companyId,
    conectadas: codigos.map((codigo) => ({ codigo, ultimaActividad })),
  });
  /** Una empresa con integraciones a las que el servicio les puso su `grupo`. */
  const conGrupo = (companyId: string, lista: Array<[string, string | undefined]>): IntegracionesDeEmpresa => ({
    companyId,
    conectadas: lista.map(([codigo, grupo]) => ({ codigo, grupo, ultimaActividad: null })),
  });
  /** La fila de c1 con su integración y el acceso que le toque a su suscripción. */
  const filaDeC1 = (
    codigos: string[],
    opciones: { access?: AdminClient["access"] | "SIN_PLAN"; over?: Partial<AdminClients> } = {},
  ) => {
    const { access = "BLOQUEADO", over = {} } = opciones;
    const lista = access === "SIN_PLAN" ? [] : [client("u1", { access })];
    const [fila] = buildClientRows({
      ...base,
      companies: [company("c1", "u1")],
      clients: clients(lista, { ...REGLA, ...over }),
      integraciones: [conectadas("c1", codigos)],
    });
    return fila;
  };

  const CORTE = ["shopify", "google", "yavendio", "aliclik", "eva"];
  const INFO = ["olva", "shalom", "meta_ads", "whatsapp", "mercourier"];

  it("el grupo del corte es el de ms-integrations (INTEGRATIONS_CUT_BY_ENFORCEMENT)", () => {
    expect([...INTEGRACIONES_DEL_CORTE]).toEqual(CORTE);
  });

  it("conectadaSinAccesoSoloConElGrupoDelCorte: una integración del corte basta; las informativas solas no cuentan", () => {
    for (const codigo of CORTE) expect(conectadaSinAcceso(filaDeC1([codigo]))).toBe(true);
    for (const codigo of INFO) expect(conectadaSinAcceso(filaDeC1([codigo]))).toBe(false);
    expect(conectadaSinAcceso(filaDeC1(INFO))).toBe(false);
    // Una informativa junto a una del corte: cuenta por la del corte.
    expect(conectadaSinAcceso(filaDeC1(["olva", "eva"]))).toBe(true);
    // Un código que no conocemos no es del corte (no se adivina).
    expect(conectadaSinAcceso(filaDeC1(["tiktok"]))).toBe(false);
  });

  it("solo cuenta quien no tiene acceso: Bloqueado sí; OK y Aviso no", () => {
    expect(conectadaSinAcceso(filaDeC1(["shopify"], { access: "BLOQUEADO" }))).toBe(true);
    expect(conectadaSinAcceso(filaDeC1(["shopify"], { access: "AVISO" }))).toBe(false);
    expect(conectadaSinAcceso(filaDeC1(["shopify"], { access: "OK" }))).toBe(false);
  });

  it("sin plan: según el acceso que la regla le da a quien no tiene suscripción", () => {
    expect(conectadaSinAcceso(filaDeC1(["shopify"], { access: "SIN_PLAN" }))).toBe(true);
    expect(conectadaSinAcceso(filaDeC1(["shopify"], { access: "SIN_PLAN", over: { accessWithoutSubscription: "AVISO" } }))).toBe(false);
  });

  it("con la regla de acceso apagada no hay nada que cortar: no cuenta", () => {
    expect(conectadaSinAcceso(filaDeC1(["shopify"], { over: { accessDeadline: null } }))).toBe(false);
    expect(conectadaSinAcceso(filaDeC1(["shopify"], { access: "SIN_PLAN", over: { accessDeadline: null } }))).toBe(false);
  });

  it("fuera del piloto el corte no la toca: no cuenta", () => {
    expect(conectadaSinAcceso(filaDeC1(["shopify"], { over: { pilotCompanyIds: ["c9"] } }))).toBe(false);
    expect(conectadaSinAcceso(filaDeC1(["shopify"], { over: { pilotCompanyIds: ["c1"] } }))).toBe(true);
  });

  it("suspendida desde el panel sí cuenta: ms-subscription la corta como BLOQUEADA aunque la regla esté apagada", () => {
    expect(conectadaSinAcceso(filaDeC1(["shopify"], { access: "OK", over: { suspendedCompanyIds: ["c1"], accessDeadline: null } }))).toBe(true);
  });

  it("sin nada conectado, con el bloque caído (null) o sin empresa no hay empresa conectada", () => {
    expect(conectadaSinAcceso(filaDeC1([]))).toBe(false);
    const [caido] = buildClientRows({
      ...base,
      companies: [company("c1", "u1")],
      clients: clients([client("u1", { access: "BLOQUEADO" })], REGLA),
      integraciones: null,
    });
    expect(caido.integraciones).toBeNull();
    expect(conectadaSinAcceso(caido)).toBe(false);
    const [sinEmpresa] = buildClientRows({
      ...base,
      clients: clients([client("u9", { access: "BLOQUEADO" })], REGLA),
      users: [user("u9")],
      integraciones: [conectadas("c1", ["shopify"])],
    });
    expect(sinEmpresa).toMatchObject({ companyId: null, integraciones: null });
    expect(conectadaSinAcceso(sinEmpresa)).toBe(false);
  });

  it("cada fila trae solo lo conectado de su empresa; una empresa que el servicio no lista tiene la lista vacía", () => {
    const rows = buildClientRows({
      ...base,
      companies: [company("c1", "u1"), company("c2", "u2")],
      clients: clients([client("u1"), client("u2")], REGLA),
      integraciones: [conectadas("c1", ["shopify", "olva"], "2026-12-01T10:00:00.000Z"), conectadas("c9", ["eva"])],
    });
    expect(rows[0].integraciones).toEqual([
      { codigo: "shopify", ultimaActividad: "2026-12-01T10:00:00.000Z" },
      { codigo: "olva", ultimaActividad: "2026-12-01T10:00:00.000Z" },
    ]);
    expect(rows[1].integraciones).toEqual([]);
  });

  it("exentaNoCuenta: exenta por la variable o por el panel no es «conectada y sin acceso», tenga plan o no", () => {
    // Por la variable: solo está en `exemptCompanyIds`.
    expect(conectadaSinAcceso(filaDeC1(["shopify"], { over: { exemptCompanyIds: ["c1"] } }))).toBe(false);
    // Sin plan pero exenta (el caso de la revisión).
    expect(conectadaSinAcceso(filaDeC1(["shopify"], { access: "SIN_PLAN", over: { exemptCompanyIds: ["c1"] } }))).toBe(false);
    // Por el panel: figura en `accessOverrides` y también en `exemptCompanyIds` (que junta las dos fuentes).
    const porPanel = {
      exemptCompanyIds: ["c1"],
      accessOverrides: [{ companyId: "c1", kind: "EXEMPT" as const, until: null, reason: "motivo", createdBy: null, createdAt: "2026-12-01T12:00:00Z" }],
    };
    const fila = filaDeC1(["shopify"], { over: porPanel });
    expect(fila.exempt).toBe(true);
    expect(conectadaSinAcceso(fila)).toBe(false);
    // La misma fila sin la exención sí cuenta: la exención es lo único que cambia.
    expect(conectadaSinAcceso(filaDeC1(["shopify"]))).toBe(true);
    // Y la regla no depende del texto del acceso ya calculado: una fila exenta nunca cuenta.
    expect(conectadaSinAcceso({ ...filaDeC1(["shopify"]), exempt: true })).toBe(false);
  });

  it("suspendidaYExentaCuenta: la suspensión se evalúa antes que la exención", () => {
    // ms-subscription (`SubscriptionAccessServiceImpl.entitlements`) mira la suspensión ANTES que la exención y la
    // corta como BLOQUEADA aunque la empresa esté en la lista de exentas: lo que cortaría el corte es lo que se cuenta.
    const fila = filaDeC1(["shopify"], { access: "OK", over: { exemptCompanyIds: ["c1"], suspendedCompanyIds: ["c1"] } });
    expect(fila).toMatchObject({ exempt: true, suspended: true, acceso: "Suspendida" });
    expect(conectadaSinAcceso(fila)).toBe(true);
  });

  describe("el grupo lo manda el servicio; la copia de la lista del corte es el respaldo", () => {
    const fila = (lista: Array<[string, string | undefined]>) => {
      const [f] = buildClientRows({
        ...base,
        companies: [company("c1", "u1")],
        clients: clients([client("u1", { access: "BLOQUEADO" })], REGLA),
        integraciones: [conGrupo("c1", lista)],
      });
      return f;
    };

    it("esDelCorte: CORTE e INFO mandan; sin grupo o con otro valor decide la lista del corte", () => {
      expect(esDelCorte({ codigo: "integracion-nueva", grupo: "CORTE" })).toBe(true);
      expect(esDelCorte({ codigo: "shopify", grupo: "INFO" })).toBe(false);
      for (const grupo of [undefined, "", "corte", "OTRO"]) {
        expect(esDelCorte({ codigo: "eva", grupo })).toBe(true);
        expect(esDelCorte({ codigo: "olva", grupo })).toBe(false);
      }
    });

    it("grupo CORTE cuenta aunque el front no conozca el código (una integración nueva en el corte)", () => {
      expect(conectadaSinAcceso(fila([["integracion-nueva", "CORTE"]]))).toBe(true);
    });

    it("grupo INFO deja afuera un código que está en la copia de la lista del corte", () => {
      expect(conectadaSinAcceso(fila([["shopify", "INFO"]]))).toBe(false);
      // Y una del corte junto a esa sí cuenta.
      expect(conectadaSinAcceso(fila([["shopify", "INFO"], ["eva", "CORTE"]]))).toBe(true);
    });

    it("sin grupo o con un grupo desconocido, la copia de la lista decide", () => {
      expect(conectadaSinAcceso(fila([["shopify", undefined]]))).toBe(true);
      expect(conectadaSinAcceso(fila([["olva", undefined]]))).toBe(false);
      expect(conectadaSinAcceso(fila([["shopify", "OTRO"]]))).toBe(true);
    });
  });

  describe("el id de la empresa se compara sin mayúsculas ni espacios", () => {
    const filas = (integracionesId: string, companyId: string) =>
      buildClientRows({
        ...base,
        companies: [company(companyId, "u1")],
        clients: clients([client("u1", { access: "BLOQUEADO" })], REGLA),
        integraciones: [conectadas(integracionesId, ["shopify"])],
        sunat: { ok: true, rows: [{ companyId: integracionesId, count: 3 }] },
      });

    it("un id en mayúsculas o con espacios en el servicio se une con la empresa", () => {
      for (const id of ["C1", " c1 ", "C1\n"]) {
        const [fila] = filas(id, "c1");
        expect(fila.integraciones?.map((i) => i.codigo)).toEqual(["shopify", "sunat"]);
        expect(conectadaSinAcceso(fila)).toBe(true);
      }
    });

    it("también al revés: el id de la empresa en mayúsculas", () => {
      const [fila] = filas("c1", "C1");
      expect(fila.integraciones?.map((i) => i.codigo)).toEqual(["shopify", "sunat"]);
    });

    it("ids distintos no se mezclan", () => {
      const [fila] = filas("c10", "c1");
      expect(fila.integraciones).toEqual([]);
    });
  });

  describe("SUNAT como integración informativa", () => {
    const con = (sunat: { ok: boolean; rows?: { companyId: string; count: number }[] } | null | undefined, integraciones: IntegracionesDeEmpresa[] | null = [conectadas("c1", ["olva"])]) =>
      buildClientRows({
        ...base,
        companies: [company("c1", "u1"), company("c2", "u2")],
        clients: clients([client("u1", { access: "BLOQUEADO" }), client("u2", { access: "BLOQUEADO" })], REGLA),
        integraciones,
        sunat,
      });

    it("quien emitió comprobantes en 30 días suma «SUNAT», informativa y con el detalle; quien no emitió, no", () => {
      const [c1, c2] = con({ ok: true, rows: [{ companyId: "c1", count: 12 }, { companyId: "c2", count: 0 }] });
      expect(c1.integraciones).toEqual([
        { codigo: "olva", ultimaActividad: null },
        { codigo: "sunat", grupo: "INFO", ultimaActividad: null, detalle: "12 comprobantes en 30 días" },
      ]);
      expect(c2.integraciones).toEqual([]);
      expect(con({ ok: true, rows: [{ companyId: "c1", count: 1 }] })[0].integraciones?.at(-1)?.detalle).toBe("1 comprobante en 30 días");
    });

    it("SUNAT nunca cuenta como «conectada y sin acceso», ni sola ni junto a las informativas", () => {
      const filas = con({ ok: true, rows: [{ companyId: "c1", count: 50 }, { companyId: "c2", count: 50 }] }, [conectadas("c1", ["olva"])]);
      expect(filas.map(conectadaSinAcceso)).toEqual([false, false]);
      expect(esDelCorte({ codigo: "sunat" })).toBe(false);
    });

    it("sin los datos de SUNAT (null, ok:false o sin filas) simplemente no se muestra, sin error", () => {
      for (const sunat of [null, undefined, { ok: false }, { ok: true }]) {
        const [c1] = con(sunat);
        expect(c1.integraciones).toEqual([{ codigo: "olva", ultimaActividad: null }]);
      }
    });

    it("con el bloque de integraciones caído la fila sigue en «sin dato» aunque SUNAT haya llegado", () => {
      const [c1] = con({ ok: true, rows: [{ companyId: "c1", count: 5 }] }, null);
      expect(c1.integraciones).toBeNull();
    });

    it("una fila de SUNAT mal formada (sin id de texto) no tumba nada", () => {
      const sunat = { ok: true, rows: [null, { companyId: 7, count: 3 }, { companyId: "c1", count: 4 }] } as unknown as Parameters<typeof con>[0];
      const [c1] = con(sunat);
      expect(c1.integraciones?.map((i) => i.codigo)).toEqual(["olva", "sunat"]);
    });
  });

  describe("aviso de «Qué atender hoy»", () => {
    type Caso = { id: string; userId: string; codigos: string[]; access?: AdminClient["access"]; actividad?: string | null };
    const armar = (casos: Caso[], over: Partial<AdminClients> = {}) => {
      const companies = casos.map((c) => company(c.id, c.userId));
      const cl = clients(casos.map((c) => client(c.userId, { access: c.access ?? "BLOQUEADO" })), { ...REGLA, ...over });
      const rows = buildClientRows({ ...base, companies, clients: cl, integraciones: casos.map((c) => conectadas(c.id, c.codigos, c.actividad ?? null)) });
      return { overview: overview(), clients: cl, rows, users: [], companies, now: NOW };
    };
    const solo = (f: ReturnType<typeof armar>) => buildAvisos(f).filter((a) => a.id === "conectadas-sin-acceso");

    it("avisoLlevaAlFiltro: el texto del diseño y el enlace al filtro «Conectada y sin acceso»", () => {
      const f = armar([
        { id: "c1", userId: "u1", codigos: ["shopify"], actividad: diasAtras(2) },
        { id: "c2", userId: "u2", codigos: ["eva", "olva"] },
        { id: "c3", userId: "u3", codigos: ["olva"] }, // solo informativa
        { id: "c4", userId: "u4", codigos: ["shopify"], access: "OK", actividad: diasAtras(1) }, // con acceso
      ]);
      expect(solo(f)).toEqual([
        {
          id: "conectadas-sin-acceso",
          tono: "warn",
          texto: "2 empresas sin acceso siguen conectadas (1 sincronizó Shopify en 7 días)",
          href: `/superadmin/clientes?filtro=${FILTRO_CONECTADA_SIN_ACCESO}`,
        },
      ]);
      expect(FILTRO_CONECTADA_SIN_ACCESO).toBe("conectada-sin-acceso");
    });

    it("avisoDiceCuantasSincronizaronShopify: N es la del filtro y M las que sincronizaron Shopify en 7 días", () => {
      const f = armar([
        { id: "c1", userId: "u1", codigos: ["shopify"], actividad: diasAtras(3) }, // sí
        { id: "c2", userId: "u2", codigos: ["shopify", "olva"], actividad: diasAtras(7) }, // justo 7 días: sí
        { id: "c3", userId: "u3", codigos: ["shopify"], actividad: diasAtras(7.01) }, // un poco más: no
        { id: "c4", userId: "u4", codigos: ["shopify"], actividad: null }, // sin dato: no
        { id: "c5", userId: "u5", codigos: ["google"], actividad: diasAtras(1) }, // actividad reciente, pero no es Shopify
      ]);
      expect(solo(f).map((a) => a.texto)).toEqual(["5 empresas sin acceso siguen conectadas (2 sincronizaron Shopify en 7 días)"]);
      // N sigue siendo lo que cuenta el filtro.
      expect(f.rows.filter(conectadaSinAcceso)).toHaveLength(5);
    });

    it("M no cuenta a quien tiene acceso ni a una exenta, aunque haya sincronizado Shopify", () => {
      const f = armar(
        [
          { id: "c1", userId: "u1", codigos: ["shopify"], actividad: diasAtras(1) },
          { id: "c2", userId: "u2", codigos: ["shopify"], actividad: diasAtras(1) }, // exenta
          { id: "c3", userId: "u3", codigos: ["shopify"], actividad: diasAtras(1), access: "OK" },
        ],
        { exemptCompanyIds: ["c2"] },
      );
      expect(solo(f).map((a) => a.texto)).toEqual(["1 empresa sin acceso sigue conectada (1 sincronizó Shopify en 7 días)"]);
    });

    it("sinNingunaSincronizacionNoHayParentesis: con M = 0 el aviso no afirma nada de Shopify", () => {
      const f = armar([
        { id: "c1", userId: "u1", codigos: ["shopify"], actividad: diasAtras(30) },
        { id: "c2", userId: "u2", codigos: ["eva"] },
      ]);
      expect(solo(f).map((a) => a.texto)).toEqual(["2 empresas sin acceso siguen conectadas"]);
    });

    it("cuenta cada empresa, no cada integración, y deja afuera a las exentas", () => {
      const f = armar(
        [
          { id: "c1", userId: "u1", codigos: ["shopify", "google", "eva"] },
          { id: "c2", userId: "u2", codigos: ["shopify"] },
        ],
        { exemptCompanyIds: ["c2"] },
      );
      expect(solo(f).map((a) => a.texto)).toEqual(["1 empresa sin acceso sigue conectada"]);
    });

    it("sin ninguna, o sin el bloque de integraciones, el aviso no sale", () => {
      expect(solo(armar([{ id: "c1", userId: "u1", codigos: ["olva"] }]))).toEqual([]);
      const f = armar([{ id: "c1", userId: "u1", codigos: ["shopify"] }]);
      const sinBloque = buildClientRows({ ...base, companies: f.companies, clients: f.clients, integraciones: null });
      expect(solo({ ...f, rows: sinBloque })).toEqual([]);
    });

    it("va después de las suspendidas y antes de lo que vence", () => {
      const f = armar([{ id: "c1", userId: "u1", codigos: ["shopify"] }], { suspendedCompanyIds: ["c1"] });
      const vence = { userId: "u7", subscriptionId: "s7", plan: "Basic", gateway: "FLOW", endDate: "2026-12-05", amount: 99, autoRenewal: true, scheduled: false };
      const ids = buildAvisos({ ...f, overview: overview({ overdue: { customers: 1, amount: 10 }, expiring: [vence] }) }).map((a) => a.id);
      expect(ids).toEqual(["mora", "suspendidas", "conectadas-sin-acceso", "vencen"]);
    });
  });
});


// Plan 13, R1: señales de riesgo y oportunidades (tanda-3-diseno §4.5 y §4.6; tanda-4-diseno §9). Datos inventados.
describe("señales de riesgo y oportunidades", () => {
  const CATALOGO: AdminOverview["addOnCatalog"] = [
    { code: "courier", name: "Courier", monthlyAmount: 49, active: true },
    { code: "sunat", name: "Facturación electrónica", monthlyAmount: 39, active: true },
    { code: "marketplace", name: "Marketplace", monthlyAmount: 29, active: true },
  ];
  const PLANES = [
    { name: "Basic", price: 99, durationInDays: 30 },
    { name: "Lite", price: 49, durationInDays: 30 },
    { name: "Pro", price: 199, durationInDays: 30 },
    { name: "Basic Anual", price: 990, durationInDays: 365 },
    { name: "Lite Anual", price: 490, durationInDays: 365 },
  ];
  const pagado = (code: string, amount = 49): AdminClient["addOns"][number] => ({ code, name: code, amount, endDate: null, manual: false });
  const regalado = (code: string): AdminClient["addOns"][number] => ({ code, name: code, amount: 0, endDate: null, manual: true });

  interface Caso {
    cliente?: Partial<AdminClient>;
    /** Días desde el último ingreso del dueño; null = nunca entró. */
    ingresoHace?: number | null;
    /** Días desde que se creó la cuenta del dueño; null = sin fecha de alta. Sin esto, la del fixture (62 días). */
    creadoHace?: number | null;
    /** null = el bloque de uso no llegó. */
    uso?: Partial<PlatformUsage["rows"][number]> | null;
    /** false = el bloque de usuarios no llegó. */
    usuarios?: boolean;
    exenta?: boolean;
    sunat?: { companyId: string; count: number }[];
    ctx?: Partial<ContextoSenales>;
  }

  /** Un cliente que paga y no cumple ninguna regla de riesgo, con lo que cada caso le cambia. */
  const caso = (o: Caso = {}) => {
    const { cliente = {}, ingresoHace = 1, creadoHace, uso = { worked: 30, workedPrev: 30 }, usuarios = true, exenta = false, sunat = [], ctx = {} } = o;
    const datosDeUso = uso === null ? null : usage([{ companyId: "c1", ...uso }]);
    const [row] = buildClientRows({
      companies: [company("c1", "u1")],
      clients: clients([client("u1", cliente)], exenta ? { exemptCompanyIds: ["c1"] } : {}),
      users: usuarios
        ? [
            user("u1", {
              lastSignInAt: ingresoHace === null ? null : diasAtras(ingresoHace),
              ...(creadoHace === undefined ? {} : { createdAt: creadoHace === null ? null : diasAtras(creadoHace) }),
            }),
          ]
        : null,
      usage: datosDeUso,
      now: NOW,
    });
    const contexto: ContextoSenales = {
      filasAddOns: filasAddOns(CATALOGO),
      usage: datosDeUso,
      sunat: { ok: true, rows: sunat },
      planes: PLANES,
      ...ctx,
    };
    return { row, ctx: contexto };
  };
  const riesgoDe = (o: Caso = {}) => {
    const { row, ctx } = caso(o);
    return enRiesgo(row, NOW, ctx).map((s) => s.dato);
  };
  const oportunidadesDe = (o: Caso = {}) => {
    const { row, ctx } = caso(o);
    return oportunidades(row, ctx).map((s) => s.dato);
  };
  const regla = (o: Caso, id: string) => {
    const { row, ctx } = caso(o);
    return evaluarSenales(row, NOW, ctx).reglas.find((r) => r.id === id);
  };

  it("un cliente que paga y no cumple ninguna regla no está en riesgo", () => {
    expect(riesgoDe()).toEqual([]);
  });

  it("umbrales: 14 días, 60 % y 20 pedidos son constantes y el InfoTip las repite", () => {
    expect([UMBRAL_DIAS_SIN_INGRESO, UMBRAL_CAIDA_PORCENTAJE, UMBRAL_PEDIDOS_PREVIOS]).toEqual([14, 60, 20]);
    expect(TEXTO_EN_RIESGO).toContain(`${UMBRAL_DIAS_SIN_INGRESO} días`);
    expect(TEXTO_EN_RIESGO).toContain(`${UMBRAL_CAIDA_PORCENTAJE} %`);
    expect(TEXTO_EN_RIESGO).toContain(`${UMBRAL_PEDIDOS_PREVIOS} pedidos`);
  });

  it("umbral de add-ons: 30 días de cuenta, y el InfoTip dice la limitación (el add-on no trae fecha de alta)", () => {
    expect(UMBRAL_DIAS_CUENTA_ADDON).toBe(30);
    expect(TEXTO_EN_RIESGO).toContain(`cuentas de ${UMBRAL_DIAS_CUENTA_ADDON} días o más`);
    expect(TEXTO_EN_RIESGO).toContain("no trae fecha de alta");
  });

  describe("bordesDeDiasPorcentajeYPedidos", () => {
    it("nadie entró en 14 días: con 13 no, con 14 sí; el dato dice cuántos", () => {
      expect(riesgoDe({ ingresoHace: 13 })).toEqual([]);
      expect(riesgoDe({ ingresoHace: 13.9 })).toEqual([]);
      expect(riesgoDe({ ingresoHace: 14 })).toEqual(["sin ingresos hace 14 días"]);
      expect(riesgoDe({ ingresoHace: 21 })).toEqual(["sin ingresos hace 21 días"]);
    });

    it("unSoloDia: el dato de «sin ingresos» y el «hace N días» de la tabla salen de la misma cuenta de días enteros", () => {
      for (const dias of [14, 14.5, 20.9, 29.9]) {
        expect(riesgoDe({ ingresoHace: dias })).toEqual([`sin ingresos hace ${Math.floor(dias)} días`]);
        expect(haceTexto(diasAtras(dias), NOW)).toBe(`hace ${Math.floor(dias)} días`);
      }
    });

    it("el último ingreso es el más nuevo de todo el equipo, no solo el del dueño", () => {
      const [row] = buildClientRows({
        ...base,
        companies: [company("c1", "u1")],
        clients: clients([client("u1")]),
        users: [user("u1", { lastSignInAt: diasAtras(40) }), user("u2", { companyId: "c1", lastSignInAt: diasAtras(3) })],
        usage: usage([{ companyId: "c1", worked: 30, workedPrev: 30 }]),
      });
      expect(enRiesgo(row, NOW)).toEqual([]);
    });

    describe("nadie entró nunca: se cuenta desde que se creó la cuenta", () => {
      it("bordesDeAltaReciente: con 13 días desde el alta no, con 14 sí; el dato dice cuántos", () => {
        expect(riesgoDe({ ingresoHace: null, creadoHace: 0 })).toEqual([]);
        expect(riesgoDe({ ingresoHace: null, creadoHace: 13 })).toEqual([]);
        expect(riesgoDe({ ingresoHace: null, creadoHace: 13.9 })).toEqual([]);
        expect(riesgoDe({ ingresoHace: null, creadoHace: 14 })).toEqual(["nadie entró en 14 días"]);
        expect(riesgoDe({ ingresoHace: null, creadoHace: 30 })).toEqual(["nadie entró en 30 días"]);
      });

      it("una cuenta vieja donde nadie entró nunca sí está sin ingresos (el alta del fixture es de hace 62 días)", () => {
        expect(riesgoDe({ ingresoHace: null })).toEqual(["nadie entró en 62 días"]);
      });

      it("mide desde la creación más antigua del equipo", () => {
        const [row] = buildClientRows({
          ...base,
          companies: [company("c1", "u1")],
          clients: clients([client("u1")]),
          users: [
            user("u1", { createdAt: diasAtras(5) }),
            user("u2", { companyId: "c1", createdAt: diasAtras(20) }),
            user("u3", { companyId: "c1", createdAt: null }),
          ],
          usage: usage([{ companyId: "c1", worked: 30, workedPrev: 30 }]),
        });
        expect(enRiesgo(row, NOW).map((s) => s.dato)).toEqual(["nadie entró en 20 días"]);
      });

      it("sin fecha de alta del usuario mide desde el inicio de la suscripción (día de Lima): 13 no, 14 sí", () => {
        // NOW es el 2026-12-02 en Lima.
        expect(riesgoDe({ ingresoHace: null, creadoHace: null, cliente: { startDate: "2026-11-19" } })).toEqual([]);
        expect(riesgoDe({ ingresoHace: null, creadoHace: null, cliente: { startDate: "2026-11-18" } })).toEqual(["nadie entró en 14 días"]);
      });

      it("sin ninguna fecha (ni alta ni inicio) no se sabe: queda «sin datos» de la fila, no de la fuente", () => {
        const o: Caso = { ingresoHace: null, creadoHace: null, cliente: { startDate: null } };
        expect(riesgoDe(o)).toEqual([]);
        expect(regla(o, "sin-ingresos")).toMatchObject({ estado: "sin-datos", fuente: "usuarios", alcance: "fila" });
      });

      it("si alguien del equipo entró alguna vez, manda ese ingreso y no la fecha de alta", () => {
        expect(riesgoDe({ ingresoHace: 3, creadoHace: 100 })).toEqual([]);
      });
    });

    it("una baja del 60 % o más sí; del 59 % no; el dato dice «trabajados 12 contra 48»", () => {
      expect(riesgoDe({ uso: { worked: 41, workedPrev: 100 } })).toEqual([]); // 59 %
      expect(riesgoDe({ uso: { worked: 40, workedPrev: 100 } })).toEqual(["trabajados 40 contra 100"]); // 60 %
      expect(riesgoDe({ uso: { worked: 12, workedPrev: 48 } })).toEqual(["trabajados 12 contra 48"]); // 75 %
      expect(riesgoDe({ uso: { worked: 0, workedPrev: 100 } })).toEqual(["trabajados 0 contra 100"]);
    });

    it("pide al menos 20 pedidos antes: con 20 cuenta, con 19 no, aunque la baja sea total", () => {
      expect(riesgoDe({ uso: { worked: 8, workedPrev: 20 } })).toEqual(["trabajados 8 contra 20"]); // 60 % justo
      expect(riesgoDe({ uso: { worked: 9, workedPrev: 20 } })).toEqual([]); // 55 %
      expect(riesgoDe({ uso: { worked: 0, workedPrev: 19 } })).toEqual([]);
      expect(riesgoDe({ uso: { worked: 0, workedPrev: 0 } })).toEqual([]);
    });

    it("subir los pedidos no es una baja", () => {
      expect(riesgoDe({ uso: { worked: 90, workedPrev: 30 } })).toEqual([]);
    });
  });

  it("moraNoEsRiesgo: quien está en mora no aparece, aunque cumpla varias reglas", () => {
    const o: Caso = {
      cliente: {
        state: "OVERDUE",
        autoRenewal: false,
        lastFailedAt: "2026-11-28T09:00:00",
        lastPaymentAt: "2026-10-28T09:00:00",
        cancelRequestedAt: "2026-11-30T10:00:00",
        pendingPlan: "Lite",
      },
      ingresoHace: 40,
      uso: { worked: 0, workedPrev: 100 },
    };
    expect(riesgoDe(o)).toEqual([]);
    const { row, ctx } = caso(o);
    expect(evaluarSenales(row, NOW, ctx).reglas.filter((r) => r.tipo === "riesgo")).toEqual([]);
  });

  it("solo quien paga entra en riesgo: cortesía, se fue y sin plan no", () => {
    for (const state of ["COURTESY", "LOST", "NEVER_PAID"] as const) {
      expect(riesgoDe({ cliente: { state, autoRenewal: false }, ingresoHace: 40 })).toEqual([]);
    }
  });

  describe("renovación apagada", () => {
    it("renovación apagada en Flow cuenta", () => {
      expect(riesgoDe({ cliente: { gateway: "FLOW", autoRenewal: false } })).toEqual(["renovación apagada en Flow"]);
    });

    it("manualConRenovacionApagadaNoCuenta: una suscripción manual sin renovación automática no es «renovación apagada»", () => {
      expect(riesgoDe({ cliente: { gateway: "MANUAL", autoRenewal: false } })).toEqual([]);
      expect(riesgoDe({ cliente: { gateway: "FLOW", autoRenewal: true } })).toEqual([]);
      expect(riesgoDe({ cliente: { gateway: "FLOW", autoRenewal: null } })).toEqual([]);
    });

    it("con la baja programada la renovación está apagada por la baja: cuenta solo la baja", () => {
      expect(riesgoDe({ cliente: { gateway: "FLOW", autoRenewal: false, cancelRequestedAt: "2026-12-01T10:00:00" } })).toEqual([
        "baja programada para el 24-12",
      ]);
    });
  });

  describe("último cobro rechazado", () => {
    it("un rechazo posterior al último pago cuenta, con su día", () => {
      expect(riesgoDe({ cliente: { lastPaymentAt: "2026-11-25T10:00:00", lastFailedAt: "2026-11-28T09:00:00" } })).toEqual([
        "último cobro rechazado el 28-11",
      ]);
    });

    it("un rechazo anterior al último pago ya se pagó: no cuenta", () => {
      expect(riesgoDe({ cliente: { lastPaymentAt: "2026-11-30T10:00:00", lastFailedAt: "2026-11-28T09:00:00" } })).toEqual([]);
      expect(riesgoDe({ cliente: { lastFailedAt: null } })).toEqual([]);
    });

    it("un rechazo sin ningún pago registrado cuenta", () => {
      expect(riesgoDe({ cliente: { lastPaymentAt: null, lastFailedAt: "2026-11-28T09:00:00" } })).toEqual([
        "último cobro rechazado el 28-11",
      ]);
    });
  });

  it("bajaProgramadaEsRiesgo: la baja programada cuenta con su fecha; sin fecha de fin lo dice sin día", () => {
    expect(riesgoDe({ cliente: { cancelRequestedAt: "2026-12-01T10:00:00", endDate: "2026-12-24" } })).toEqual([
      "baja programada para el 24-12",
    ]);
    expect(riesgoDe({ cliente: { cancelRequestedAt: "2026-12-01T10:00:00", endDate: null } })).toEqual(["baja programada"]);
  });

  describe("bajada de plan programada: solo cuenta si el plan nuevo es más barato", () => {
    const bajando = (pendingPlan: string, cliente: Partial<AdminClient> = {}): Caso => ({
      cliente: { plan: "Basic", pendingPlan, nextChargeDate: "2026-12-25", ...cliente },
    });

    it("un plan más barato por mes cuenta: «baja a Lite el 25-12»", () => {
      expect(riesgoDe(bajando("Lite"))).toEqual(["baja a Lite el 25-12"]);
    });

    it("uno más caro o igual no cuenta", () => {
      expect(riesgoDe(bajando("Pro"))).toEqual([]);
      expect(riesgoDe({ ...bajando("Lite"), ctx: { planes: [{ name: "Basic", price: 49, durationInDays: 30 }, { name: "Lite", price: 49, durationInDays: 30 }] } })).toEqual([]);
    });

    it("compara por mes: un plan anual se divide en 12", () => {
      const anual = (pendingPlan: string) => bajando(pendingPlan, { plan: "Basic Anual", durationDays: 365 });
      expect(riesgoDe(anual("Lite Anual"))).toEqual(["baja a Lite Anual el 25-12"]);
    });

    it("sin la fecha del cobro dice «en la próxima renovación»", () => {
      expect(riesgoDe(bajando("Lite", { nextChargeDate: null }))).toEqual(["baja a Lite en la próxima renovación"]);
    });

    it("sin precios (catálogo caído, o un plan que no figura) no se marca: queda «sin datos»", () => {
      expect(riesgoDe({ ...bajando("Lite"), ctx: { planes: null } })).toEqual([]);
      expect(regla({ ...bajando("Lite"), ctx: { planes: null } }, "bajada-de-plan")).toMatchObject({ estado: "sin-datos", fuente: "precios" });
      expect(regla(bajando("Plan que no figura"), "bajada-de-plan")).toMatchObject({ estado: "sin-datos", fuente: "precios" });
      expect(regla(bajando("Lite", { plan: "Plan que no figura" }), "bajada-de-plan")).toMatchObject({ estado: "sin-datos" });
    });

    it("sin ninguna bajada pendiente no hay nada que comparar ni datos que pedir", () => {
      expect(regla({ ctx: { planes: null } }, "bajada-de-plan")).toMatchObject({ estado: "no" });
    });
  });

  describe("paga un add-on que no usa", () => {
    it("un add-on cobrado con uso 0 en 30 días cuenta: «paga {add-on} y no lo usó en 30 días»", () => {
      const o: Caso = { cliente: { addOns: [pagado("courier")] }, uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: 0 } };
      expect(riesgoDe(o)).toEqual(["paga Courier (Shalom/Olva) y no lo usó en 30 días"]);
    });

    it("uno por cada add-on que paga y no usa", () => {
      const o: Caso = {
        cliente: { addOns: [pagado("courier"), pagado("sunat", 39)] },
        uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: 0 },
      };
      expect(riesgoDe(o)).toEqual([
        "paga Courier (Shalom/Olva) y no lo usó en 30 días",
        "paga Facturación Electrónica y no lo usó en 30 días",
      ]);
    });

    it("si lo usa, o es de regalo, o no lo tiene, no cuenta", () => {
      expect(riesgoDe({ cliente: { addOns: [pagado("courier")] }, uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: 4 } })).toEqual([]);
      expect(riesgoDe({ cliente: { addOns: [regalado("courier")] }, uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: 0 } })).toEqual([]);
      expect(riesgoDe({})).toEqual([]);
    });

    it("el uso que no se puede medir (guías ilegibles, o el bloque de uso caído) queda «sin datos» y no se marca", () => {
      const conGuiasIlegibles: Caso = { cliente: { addOns: [pagado("courier")] }, uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: null } };
      expect(riesgoDe(conGuiasIlegibles)).toEqual([]);
      expect(regla(conGuiasIlegibles, "addon-sin-uso")).toMatchObject({ estado: "sin-datos", fuente: "uso" });
      const sinUso: Caso = { cliente: { addOns: [pagado("courier")] }, uso: null, ctx: { usage: null } };
      expect(regla(sinUso, "addon-sin-uso")).toMatchObject({ estado: "sin-datos", fuente: "uso" });
    });

    describe("edadDeLaCuenta: un add-on recién contratado todavía no tuvo tiempo de usarse", () => {
      const pagaCourierSinUsarlo = (cliente: Partial<AdminClient>, creadoHace?: number | null): Caso => ({
        cliente: { addOns: [pagado("courier")], ...cliente },
        uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: 0 },
        creadoHace,
      });
      const DATO = ["paga Courier (Shalom/Olva) y no lo usó en 30 días"];

      it("con el primer pago de hace 29 días no cuenta; con 30 sí (días de Lima, hoy es 2026-12-02)", () => {
        const veintinueve = pagaCourierSinUsarlo({ firstPaymentAt: "2026-11-03T10:00:00" });
        expect(riesgoDe(veintinueve)).toEqual([]);
        expect(regla(veintinueve, "addon-sin-uso")).toMatchObject({ estado: "no" });
        expect(riesgoDe(pagaCourierSinUsarlo({ firstPaymentAt: "2026-11-02T10:00:00" }))).toEqual(DATO);
        // Un cliente de un día tampoco.
        expect(riesgoDe(pagaCourierSinUsarlo({ firstPaymentAt: "2026-12-01T10:00:00" }))).toEqual([]);
      });

      it("sin primer pago mide desde la creación más antigua del equipo: 29 días no, 30 sí", () => {
        expect(riesgoDe(pagaCourierSinUsarlo({ firstPaymentAt: null }, 29))).toEqual([]);
        expect(riesgoDe(pagaCourierSinUsarlo({ firstPaymentAt: null }, 30))).toEqual(DATO);
      });

      it("sin primer pago ni creación mide desde el inicio de la suscripción: 29 días no, 30 sí", () => {
        expect(riesgoDe(pagaCourierSinUsarlo({ firstPaymentAt: null, startDate: "2026-11-03" }, null))).toEqual([]);
        expect(riesgoDe(pagaCourierSinUsarlo({ firstPaymentAt: null, startDate: "2026-11-02" }, null))).toEqual(DATO);
      });

      it("sin ninguna fecha no se sabe: «sin datos» de la fila (no de una fuente) y no se marca", () => {
        const sinFechas = pagaCourierSinUsarlo({ firstPaymentAt: null, startDate: null }, null);
        expect(riesgoDe(sinFechas)).toEqual([]);
        expect(regla(sinFechas, "addon-sin-uso")).toMatchObject({ estado: "sin-datos", alcance: "fila", senales: [] });
        // Una fuente cargando no la vuelve «cargando»: esperar no trae una fecha.
        const cargandoTodo: Caso = { ...sinFechas, ctx: { cargando: { usuarios: true, uso: true, sunat: true, addons: true } } };
        expect(regla(cargandoTodo, "addon-sin-uso")).toMatchObject({ estado: "sin-datos", alcance: "fila" });
      });

      it("el primer pago manda sobre la creación: un cliente nuevo con una cuenta vieja de usuario no cuenta", () => {
        expect(riesgoDe(pagaCourierSinUsarlo({ firstPaymentAt: "2026-11-20T10:00:00" }, 90))).toEqual([]);
      });

      it("un cliente sin add-ons no pide fecha ni datos: «no» aunque no haya ninguna", () => {
        expect(regla({ cliente: { firstPaymentAt: null, startDate: null }, creadoHace: null }, "addon-sin-uso")).toMatchObject({ estado: "no" });
      });
    });

    describe("fuenteDelUso: cada add-on mira la fuente de la que depende", () => {
      const o = (addOns: AdminClient["addOns"], over: Partial<Caso> = {}): Caso => ({
        cliente: { addOns },
        uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: 0 },
        ...over,
      });

      it("guías y pedidos dependen del uso de la red; comprobantes, de SUNAT", () => {
        const courierIlegible = o([pagado("courier")], { uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: null } });
        expect(regla(courierIlegible, "addon-sin-uso")).toMatchObject({ estado: "sin-datos", fuente: "uso" });
        const sunatCaido = o([pagado("sunat", 39)], { ctx: { sunat: { ok: false } } });
        expect(regla(sunatCaido, "addon-sin-uso")).toMatchObject({ estado: "sin-datos", fuente: "sunat" });
        const marketplaceIlegible = o([pagado("marketplace", 29)], { uso: { worked: 30, workedPrev: 30, marketplaceOrders: undefined as never } });
        expect(regla(marketplaceIlegible, "addon-sin-uso")).toMatchObject({ estado: "sin-datos", fuente: "uso" });
      });

      it("el uso cargando no pinta «cargando» al add-on de SUNAT, ni SUNAT cargando al de Courier", () => {
        const sunatCaido = o([pagado("sunat", 39)], { ctx: { sunat: null, cargando: { uso: true } } });
        expect(regla(sunatCaido, "addon-sin-uso")).toMatchObject({ estado: "sin-datos", fuente: "sunat" });
        const courierIlegible = o([pagado("courier")], {
          uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: null },
          ctx: { cargando: { sunat: true } },
        });
        expect(regla(courierIlegible, "addon-sin-uso")).toMatchObject({ estado: "sin-datos", fuente: "uso" });
      });

      it("con SUNAT cargando, el add-on de SUNAT dice «cargando»; con el uso cargando, el de Courier", () => {
        const sunatPendiente = o([pagado("sunat", 39)], { ctx: { sunat: null, cargando: { sunat: true } } });
        expect(regla(sunatPendiente, "addon-sin-uso")).toMatchObject({ estado: "cargando", fuente: "sunat" });
        const usoPendiente = o([pagado("courier")], { uso: null, ctx: { usage: null, cargando: { uso: true } } });
        expect(regla(usoPendiente, "addon-sin-uso")).toMatchObject({ estado: "cargando", fuente: "uso" });
      });

      it("con dos add-ons sin medir, la fuente que todavía carga manda (esperarla puede dar el dato)", () => {
        // Courier ilegible (uso, ya cargado) y SUNAT sin llegar (cargando).
        const dos = o([pagado("courier"), pagado("sunat", 39)], {
          uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: null },
          ctx: { sunat: null, cargando: { sunat: true } },
        });
        expect(regla(dos, "addon-sin-uso")).toMatchObject({ estado: "cargando", fuente: "sunat" });
        // Sin nada cargando queda la primera.
        const sinCargar = { ...dos, ctx: { sunat: null } };
        expect(regla(sinCargar, "addon-sin-uso")).toMatchObject({ estado: "sin-datos", fuente: "uso" });
      });

      it("«Add-on sin cobrar» también: el uso de SUNAT que falta es de la fuente SUNAT", () => {
        const sinCobrar = o([], { ctx: { sunat: { ok: false } } });
        // SUNAT está a la venta y el cliente no la tiene: si no se mide su uso no se sabe si la usa sin pagarla.
        expect(regla(sinCobrar, "addon-sin-cobrar")).toMatchObject({ estado: "sin-datos", fuente: "sunat" });
        const pendiente = o([], { ctx: { sunat: null, cargando: { sunat: true } } });
        expect(regla(pendiente, "addon-sin-cobrar")).toMatchObject({ estado: "cargando", fuente: "sunat" });
      });
    });

    it("sin el catálogo de add-ons (overview caído) la regla queda «sin datos»; sin add-ons no hay nada que pedir", () => {
      const sinCatalogo: Caso = { cliente: { addOns: [pagado("courier")] }, ctx: { filasAddOns: null } };
      expect(regla(sinCatalogo, "addon-sin-uso")).toMatchObject({ estado: "sin-datos", fuente: "addons" });
      expect(regla({ ctx: { filasAddOns: null } }, "addon-sin-uso")).toMatchObject({ estado: "no" });
    });

    it("lo que ya es uso conocido de otro add-on no tapa al que no se pudo medir, y uno que cumple gana a uno sin datos", () => {
      const o: Caso = {
        cliente: { addOns: [pagado("sunat", 39), pagado("courier")] },
        uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: null },
        sunat: [],
      };
      // SUNAT: 0 comprobantes (cumple). Courier: guías ilegibles (sin datos).
      expect(riesgoDe(o)).toEqual(["paga Facturación Electrónica y no lo usó en 30 días"]);
    });
  });

  describe("sinDatoNoSeMarca", () => {
    it("sin el bloque de usuarios, «sin ingresos» no se marca ni como cumplida ni como no cumplida", () => {
      const o: Caso = { usuarios: false, ingresoHace: 99 };
      expect(riesgoDe(o)).toEqual([]);
      expect(regla(o, "sin-ingresos")).toMatchObject({ estado: "sin-datos", fuente: "usuarios", senales: [] });
    });

    it("una empresa sin ningún usuario en la lista tampoco tiene dato de ingresos", () => {
      const [row] = buildClientRows({
        ...base,
        companies: [company("c1", "u1")],
        clients: clients([client("u1")]),
        users: [],
        usage: usage([{ companyId: "c1", worked: 30, workedPrev: 30 }]),
      });
      expect(evaluarSenales(row, NOW).reglas.find((r) => r.id === "sin-ingresos")).toMatchObject({ estado: "sin-datos" });
    });

    it("alcance: un bloque caído es de la fuente; lo que le falta a un cliente con el bloque cargado es de la fila", () => {
      expect(regla({ usuarios: false }, "sin-ingresos")).toMatchObject({ alcance: "fuente" });
      expect(regla({ uso: null, ctx: { usage: null } }, "trabajados-caen")).toMatchObject({ alcance: "fuente" });
      expect(regla({ cliente: { pendingPlan: "Lite" }, ctx: { planes: null } }, "bajada-de-plan")).toMatchObject({ alcance: "fuente" });
      expect(regla({ cliente: { pendingPlan: "Plan que no figura" } }, "bajada-de-plan")).toMatchObject({ estado: "sin-datos", alcance: "fila" });
      // Un cliente que cumple o no cumple no tiene alcance.
      expect(regla({}, "sin-ingresos")).toMatchObject({ estado: "no", alcance: null });
    });

    it("lo que falta de la fila no pasa a «cargando» aunque la fuente esté cargando; lo de la fuente sí", () => {
      const sinDatosDeLaFila: Caso = { cliente: { pendingPlan: "Plan que no figura" }, ctx: { cargando: { precios: true } } };
      expect(regla(sinDatosDeLaFila, "bajada-de-plan")).toMatchObject({ estado: "sin-datos", alcance: "fila" });
      expect(regla({ usuarios: false, ctx: { cargando: { usuarios: true } } }, "sin-ingresos")).toMatchObject({ estado: "cargando", alcance: "fuente" });
    });

    it("sinEmpresa: un cliente que paga sin empresa no tiene pedidos que medir (no es «sin datos» para siempre)", () => {
      const [row] = buildClientRows({
        ...base,
        companies: [],
        clients: clients([client("u1")]),
        users: [user("u1", { lastSignInAt: diasAtras(1) })],
        usage: usage([]),
      });
      expect(row.companyId).toBeNull();
      const evaluada = evaluarSenales(row, NOW, { filasAddOns: filasAddOns(CATALOGO), usage: usage([]), sunat: { ok: true, rows: [] }, planes: PLANES });
      expect(evaluada.reglas.find((r) => r.id === "trabajados-caen")).toMatchObject({ estado: "no" });
      // Ninguna regla de este cliente quedó pidiendo una fuente.
      expect(evaluada.reglas.filter((r) => r.estado === "sin-datos" || r.estado === "cargando")).toEqual([]);
    });

    it("sinUsuariosDeLaEmpresa: una empresa sin ningún usuario en la lista queda «sin datos» solo en «sin ingresos»", () => {
      const [row] = buildClientRows({
        ...base,
        companies: [company("c1", "u1")],
        clients: clients([client("u1")]),
        users: [],
        usage: usage([{ companyId: "c1", worked: 30, workedPrev: 30 }]),
      });
      const evaluada = evaluarSenales(row, NOW, { filasAddOns: filasAddOns(CATALOGO), usage: usage([{ companyId: "c1" }]), sunat: { ok: true, rows: [] }, planes: PLANES });
      expect(evaluada.reglas.filter((r) => r.estado === "sin-datos").map((r) => [r.id, r.alcance])).toEqual([["sin-ingresos", "fila"]]);
    });

    it("sin el bloque de uso, «trabajados bajaron» no se marca", () => {
      const o: Caso = { uso: null, ctx: { usage: null } };
      expect(riesgoDe(o)).toEqual([]);
      expect(regla(o, "trabajados-caen")).toMatchObject({ estado: "sin-datos", fuente: "uso" });
    });

    it("mientras la fuente carga dice «cargando» y no «sin datos»", () => {
      expect(regla({ usuarios: false, ctx: { cargando: { usuarios: true } } }, "sin-ingresos")).toMatchObject({ estado: "cargando" });
      expect(regla({ uso: null, ctx: { usage: null, cargando: { uso: true } } }, "trabajados-caen")).toMatchObject({ estado: "cargando" });
      expect(regla({ cliente: { pendingPlan: "Lite" }, ctx: { planes: null, cargando: { precios: true } } }, "bajada-de-plan")).toMatchObject({
        estado: "cargando",
      });
      // Una fuente que cargó bien no pinta «cargando» aunque otra siga cargando.
      expect(regla({ usuarios: false, ctx: { cargando: { uso: true } } }, "sin-ingresos")).toMatchObject({ estado: "sin-datos" });
    });

    it("una regla sin datos no tapa a las que sí se pueden calcular", () => {
      const o: Caso = { usuarios: false, cliente: { gateway: "FLOW", autoRenewal: false } };
      expect(riesgoDe(o)).toEqual(["renovación apagada en Flow"]);
    });

    it("sin contexto (solo la fila) se calculan las reglas de la fila y las que piden precios o add-ons quedan sin datos", () => {
      const { row } = caso({ cliente: { cancelRequestedAt: "2026-12-01T10:00:00", pendingPlan: "Lite", addOns: [pagado("courier")] } });
      const r = evaluarSenales(row, NOW);
      expect(r.riesgo.map((s) => s.dato)).toEqual(["baja programada para el 24-12"]);
      expect(r.reglas.find((x) => x.id === "bajada-de-plan")?.estado).toBe("sin-datos");
      expect(r.reglas.find((x) => x.id === "addon-sin-uso")?.estado).toBe("sin-datos");
    });
  });

  it("varias reglas a la vez: salen todas las que se cumplen, con regla y dato", () => {
    const { row, ctx } = caso({
      ingresoHace: 21,
      uso: { worked: 12, workedPrev: 48 },
      cliente: { autoRenewal: false },
    });
    expect(enRiesgo(row, NOW, ctx)).toEqual([
      { regla: expect.stringContaining("14 días"), dato: "sin ingresos hace 21 días" },
      { regla: expect.stringContaining("60 %"), dato: "trabajados 12 contra 48" },
      { regla: "Renovación apagada en Flow", dato: "renovación apagada en Flow" },
    ]);
  });

  describe("oportunidades", () => {
    it("cadaOportunidadConSuDato: cortesía y Activa es candidata a pagar", () => {
      expect(oportunidadesDe({ cliente: { state: "COURTESY" } })).toEqual(["en cortesía y Activa · candidata a pagar"]);
    });

    it("exenta y Activa también; exenta o en cortesía pero Fría o Abandonada no", () => {
      expect(oportunidadesDe({ cliente: { state: "LOST" }, exenta: true })).toEqual(["exenta y Activa · candidata a pagar"]);
      expect(oportunidadesDe({ cliente: { state: "COURTESY" }, exenta: true })).toEqual(["en cortesía y Activa · candidata a pagar"]);
      const fria = { ingresoHace: 20, uso: { worked: 0, workedPrev: 0 } };
      expect(oportunidadesDe({ cliente: { state: "COURTESY" }, ...fria })).toEqual([]);
      expect(oportunidadesDe({ cliente: { state: "LOST" }, exenta: true, ...fria })).toEqual([]);
    });

    it("quien ya paga o debe no es «candidato a empezar a pagar», aunque esté exento", () => {
      expect(oportunidadesDe({ exenta: true })).toEqual([]);
      expect(oportunidadesDe({ cliente: { state: "OVERDUE" }, exenta: true })).toEqual([]);
    });

    it("«Activa» sin dato (usuarios o uso caídos) queda «sin datos»", () => {
      const sinUsuarios: Caso = { cliente: { state: "COURTESY" }, usuarios: false, uso: { worked: 0, workedPrev: 0 } };
      expect(oportunidadesDe(sinUsuarios)).toEqual([]);
      expect(regla(sinUsuarios, "cortesia-activa")).toMatchObject({ estado: "sin-datos", fuente: "usuarios" });
      const sinUso: Caso = { cliente: { state: "COURTESY" }, uso: null, ingresoHace: 20, ctx: { usage: null } };
      expect(regla(sinUso, "cortesia-activa")).toMatchObject({ estado: "sin-datos", fuente: "uso" });
    });

    it("un add-on que usa sin tenerlo (Sin cobrar) es una oportunidad: «usa {add-on} sin pagarlo · ofrecer {add-on}»", () => {
      const o: Caso = { uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: 7 } };
      expect(oportunidadesDe(o)).toEqual(["usa Courier (Shalom/Olva) sin pagarlo · ofrecer Courier (Shalom/Olva)"]);
    });

    it("un add-on regalado también es Sin cobrar: uno por add-on, con su dato", () => {
      const o: Caso = {
        cliente: { addOns: [regalado("courier"), regalado("sunat")] },
        uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: 7 },
      };
      expect(oportunidadesDe(o)).toEqual([
        "usa Courier (Shalom/Olva) sin pagarlo · ofrecer Courier (Shalom/Olva)",
        "tiene Facturación Electrónica sin cobrar · ofrecer Facturación Electrónica",
      ]);
    });

    it("ya no hay oportunidades por «hizo N guías» ni «emitió N comprobantes»: sin add-on y sin uso no sale nada", () => {
      expect(oportunidadesDe({ uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: 0 } })).toEqual([]);
    });

    it("lo que cobra y usa no es una oportunidad; un add-on apagado en el catálogo no se ofrece", () => {
      const cobrado: Caso = { cliente: { addOns: [pagado("courier")] }, uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: 7 } };
      expect(oportunidadesDe(cobrado)).toEqual([]);
      const apagado: Caso = {
        uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: 7 },
        ctx: { filasAddOns: filasAddOns([{ code: "courier", name: "Courier", monthlyAmount: 49, active: false }]) },
      };
      expect(oportunidadesDe(apagado)).toEqual([]);
    });

    it("solo quien paga tiene oportunidades de add-ons; una cortesía con uso del courier no", () => {
      expect(oportunidadesDe({ cliente: { state: "COURTESY" }, uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: 7 } })).toEqual([
        "en cortesía y Activa · candidata a pagar",
      ]);
    });

    it("sin el catálogo o con el uso ilegible queda «sin datos» y no se marca", () => {
      const sinCatalogo: Caso = { ctx: { filasAddOns: null } };
      expect(oportunidadesDe(sinCatalogo)).toEqual([]);
      expect(regla(sinCatalogo, "addon-sin-cobrar")).toMatchObject({ estado: "sin-datos", fuente: "addons" });
      const ilegible: Caso = { uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: null } };
      expect(regla(ilegible, "addon-sin-cobrar")).toMatchObject({ estado: "sin-datos", fuente: "uso" });
      expect(regla({ ...sinCatalogo, ctx: { filasAddOns: null, cargando: { addons: true } } }, "addon-sin-cobrar")).toMatchObject({ estado: "cargando" });
    });
  });

  describe("columna «Señales»: cuenta reglas, no señales", () => {
    it("dos add-ons sin uso son una regla (y dos señales)", () => {
      const { row, ctx } = caso({
        cliente: { addOns: [pagado("courier"), pagado("sunat", 39)] },
        uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: 0 },
      });
      const senales = evaluarSenales(row, NOW, ctx);
      expect(senales.riesgo).toHaveLength(2);
      expect(contarReglas(senales)).toEqual({ riesgo: 1, oportunidades: 0 });
    });

    it("cuenta cada regla de riesgo que se cumple y cada regla de oportunidad, y no las que no tienen datos", () => {
      const { row, ctx } = caso({
        ingresoHace: 21,
        cliente: { autoRenewal: false, addOns: [regalado("courier"), regalado("sunat")] },
        uso: { worked: 30, workedPrev: 30, shalomOlvaGuides: 7 },
        ctx: { planes: null },
      });
      const senales = evaluarSenales(row, NOW, ctx);
      // Riesgo: sin ingresos y renovación apagada (la bajada de plan no aplica porque no hay bajada pendiente).
      // Oportunidad: una regla con dos señales (los dos add-ons regalados).
      expect(senales.oportunidades).toHaveLength(2);
      expect(contarReglas(senales)).toEqual({ riesgo: 2, oportunidades: 1 });
    });

    it("sin señales, cero", () => {
      const { row, ctx } = caso();
      expect(contarReglas(evaluarSenales(row, NOW, ctx))).toEqual({ riesgo: 0, oportunidades: 0 });
    });
  });

  describe("avisoConMrr", () => {
    const armarAviso = (casos: Caso[]) => {
      const companies = casos.map((_, i) => company(`c${i + 1}`, `u${i + 1}`));
      const lista = casos.map((o, i) => client(`u${i + 1}`, o.cliente));
      const users = casos.map((o, i) =>
        user(`u${i + 1}`, { lastSignInAt: o.ingresoHace === null ? null : diasAtras(o.ingresoHace ?? 1) }),
      );
      const uso = usage(casos.map((o, i) => ({ companyId: `c${i + 1}`, worked: 30, workedPrev: 30, ...o.uso })));
      const cl = clients(lista);
      const rows = buildClientRows({ companies, clients: cl, users, usage: uso, now: NOW });
      const ctx: ContextoSenales = { filasAddOns: filasAddOns(CATALOGO), usage: uso, sunat: { ok: true, rows: [] }, planes: PLANES };
      return { overview: overview(), clients: cl, rows, users, companies, now: NOW, contextoSenales: ctx };
    };
    const delAviso = (f: Parameters<typeof buildAvisos>[0]) => buildAvisos(f).filter((a) => a.id === "en-riesgo");

    it("«N clientes que pagan están en riesgo · S/ X de MRR», con el enlace al filtro", () => {
      const f = armarAviso([
        { cliente: { mrr: 99 }, ingresoHace: 30 },
        { cliente: { mrr: 129 }, uso: { worked: 5, workedPrev: 50 } },
        { cliente: { mrr: 500 } },
      ]);
      expect(delAviso(f)).toEqual([
        { id: "en-riesgo", tono: "warn", texto: "2 clientes que pagan están en riesgo · S/ 228 de MRR", href: "/superadmin/clientes?filtro=en-riesgo" },
      ]);
    });

    it("en singular", () => {
      expect(delAviso(armarAviso([{ cliente: { mrr: 99 }, ingresoHace: 30 }])).map((a) => a.texto)).toEqual([
        "1 cliente que paga está en riesgo · S/ 99 de MRR",
      ]);
    });

    it("la mora y quien no paga no suman, ni en el número ni en el MRR", () => {
      const f = armarAviso([
        { cliente: { mrr: 99 }, ingresoHace: 30 },
        { cliente: { state: "OVERDUE", mrr: 900 }, ingresoHace: 30 },
        { cliente: { state: "COURTESY", mrr: 0 }, ingresoHace: 30 },
      ]);
      expect(delAviso(f).map((a) => a.texto)).toEqual(["1 cliente que paga está en riesgo · S/ 99 de MRR"]);
    });

    it("N cuenta empresas (las filas del filtro «En riesgo»); el MRR no repite dueños", () => {
      const companies = [company("c1", "u1"), company("c2", "u1", "Empresa c2")];
      const cl = clients([client("u1", { mrr: 99 })]);
      const users = [user("u1", { lastSignInAt: diasAtras(30) })];
      const uso = usage([{ companyId: "c1", worked: 30, workedPrev: 30 }, { companyId: "c2", worked: 30, workedPrev: 30 }]);
      const rows = buildClientRows({ companies, clients: cl, users, usage: uso, now: NOW });
      const f = { overview: overview(), clients: cl, rows, users, companies, now: NOW, contextoSenales: {} };
      expect(delAviso(f).map((a) => a.texto)).toEqual(["2 clientes que pagan están en riesgo · S/ 99 de MRR"]);
      // Lo mismo que cuenta el filtro: dos filas.
      expect(f.rows.filter((r) => enRiesgo(r, NOW, f.contextoSenales).length > 0)).toHaveLength(2);
    });

    it("mientras alguna fuente carga no sale: el número crecería a cada respuesta", () => {
      const f = armarAviso([{ cliente: { mrr: 99 }, ingresoHace: 30 }]);
      expect(delAviso(f)).toHaveLength(1);
      for (const fuente of ["usuarios", "uso", "sunat", "addons", "precios"] as const) {
        expect(delAviso({ ...f, contextoSenales: { ...f.contextoSenales, cargando: { [fuente]: true } } })).toEqual([]);
      }
      // Con todas las banderas apagadas vuelve a salir.
      expect(delAviso({ ...f, contextoSenales: { ...f.contextoSenales, cargando: { usuarios: false, uso: false } } })).toHaveLength(1);
    });

    it("una regla sin datos no cuenta: sin usuarios no hay aviso por «sin ingresos»", () => {
      const f = armarAviso([{ cliente: { mrr: 99 }, ingresoHace: 30 }]);
      const sinUsuarios = buildClientRows({ companies: f.companies, clients: f.clients, users: null, usage: f.contextoSenales.usage ?? null, now: NOW });
      expect(delAviso({ ...f, rows: sinUsuarios })).toEqual([]);
    });

    it("sin ninguno en riesgo, o sin el contexto de señales, no sale", () => {
      expect(delAviso(armarAviso([{ cliente: { mrr: 99 } }]))).toEqual([]);
      const f = armarAviso([{ cliente: { mrr: 99 }, ingresoHace: 30 }]);
      expect(delAviso({ ...f, contextoSenales: undefined })).toEqual([]);
      expect(delAviso({ ...f, contextoSenales: null })).toEqual([]);
    });

    it("sin suscripciones o sin empresas no se cuenta nada", () => {
      const f = armarAviso([{ cliente: { mrr: 99 }, ingresoHace: 30 }]);
      expect(delAviso({ ...f, clients: null })).toEqual([]);
      expect(delAviso({ ...f, companies: null })).toEqual([]);
    });

    it("va después de la renovación apagada y antes de los registrados", () => {
      const f = armarAviso([{ cliente: { mrr: 99, autoRenewal: false }, ingresoHace: 30 }]);
      const ids = buildAvisos({ ...f, users: [...f.users, user("u5", { roleName: "USUARIO", createdAt: "2026-11-10T15:00:00Z" })] }).map((a) => a.id);
      expect(ids).toEqual(["renovacion", "en-riesgo", "registrados"]);
    });
  });
});

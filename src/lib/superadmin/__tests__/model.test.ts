/**
 * Tests: lo que queda del modelo del superadmin en el navegador (FEAT-37, T5-1) — registrados sin pagar, altas
 * pendientes, bajas programadas y vencimientos de Ingresos, el aviso de servicios caídos, edición sin pisar campos, rol
 * propio, bloque caído y meses con movimiento. Las filas de Clientes, las señales y los avisos se calculan en
 * ms-subscription (`admin/insights`). Datos inventados.
 */
import type { Company } from "@/services/companyService";
import {
  avisoServicios,
  blockProblem,
  changedUserFields,
  gatewayLabel,
  isCustomRole,
  mesesConMovimiento,
  pendientesDeAlta,
  registradosSinPagar,
  roleLabel,
  usuariosConBaja,
  vencenEn,
} from "../model";
import type { AdminClient, AdminClients, UserSummary } from "../types";

const NOW = new Date("2026-12-02T15:00:00Z");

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
    pendientesDeAlta({ users, companies, clients: clients(list) });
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

  it("la fila de la primera lista lleva la clave de su ficha, el nombre del dueño y su suscripción", () => {
    const r = pendientes([user("paga", { roleName: "ADMINISTRADOR" })], [], [client("paga"), client("sinCuenta", { state: "OVERDUE" })]);
    expect(r.conPlanSinEmpresa[0]).toMatchObject({ key: "user:paga", name: "Nombre paga Prueba", ownerId: "paga", state: "PAYING" });
    expect(r.conPlanSinEmpresa[0].client.userId).toBe("paga");
    // Sin la cuenta en la lista de usuarios, el nombre es el corto del id.
    expect(r.conPlanSinEmpresa[1]).toMatchObject({ key: "user:sinCuenta", name: "Usuario sinCuent", owner: null });
  });

  it("una cortesía sin empresa no es «registrado sin pagar»", () => {
    const users = [user("cortesia", { roleName: "ADMINISTRADOR" })];
    expect(registradosSinPagar(users, [], clients([client("cortesia", { state: "COURTESY", paymentsCount: 0 })]))).toEqual([]);
  });
});

describe("bajas programadas y vencimientos (Ingresos)", () => {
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

  it("la tabla de 7 días cuenta hasta hoy + 7 días, sin quien tiene la baja programada", () => {
    const expiring = [venceEl("u1", "2026-12-02"), venceEl("u2", "2026-12-09"), venceEl("u3", "2026-12-10"), venceEl("u4", "2026-12-05")];
    const sinBaja = new Set<string>();
    expect(vencenEn(expiring, "2026-12-02", 7, sinBaja).map((e) => e.userId)).toEqual(["u1", "u2", "u4"]);
    expect(vencenEn(expiring, "2026-12-02", 30, sinBaja)).toHaveLength(4);
    expect(vencenEn(expiring, "2026-12-02", 7, new Set(["u4"])).map((e) => e.userId)).toEqual(["u1", "u2"]);
  });

  it("usuariosConBaja: solo pagando o de cortesía, con cancelRequestedAt (como `cancelScheduled` de insights)", () => {
    const BAJA = { cancelRequestedAt: "2026-12-01T10:00:00" };
    const lista = [
      client("paga", BAJA),
      client("cortesia", { state: "COURTESY", ...BAJA }),
      client("sinBaja"),
      // Una baja que ya rigió o se cortó también trae la fecha: no es programada.
      client("seFue", { state: "LOST", ...BAJA }),
      client("nuncaPago", { state: "NEVER_PAID", ...BAJA }),
      client("mora", { state: "OVERDUE", ...BAJA }),
    ];
    expect([...usuariosConBaja(lista)]).toEqual(["paga", "cortesia"]);
    // Un ms-subscription viejo no manda el campo: no hay baja.
    const viejo = { ...client("viejo") } as Partial<AdminClient>;
    delete viejo.cancelRequestedAt;
    expect(usuariosConBaja([viejo as AdminClient]).size).toBe(0);
  });
});

describe("avisoServicios (D5-4)", () => {
  it("cuenta solo los caídos, en singular o plural, con su enlace", () => {
    expect(avisoServicios([{ estado: "caido" }, { estado: "ok" }, { estado: "lento" }, { estado: "sin-configurar" }])).toEqual({
      id: "servicios",
      tone: "bad",
      text: "1 servicio no responde",
      href: "/superadmin/integraciones#servicios",
      count: 1,
      amount: null,
    });
    expect(avisoServicios([{ estado: "caido" }, { estado: "caido" }])?.text).toBe("2 servicios no responden");
  });

  it("sin caídos, o sin la lectura, no hay aviso", () => {
    expect(avisoServicios([{ estado: "ok" }])).toBeNull();
    expect(avisoServicios([])).toBeNull();
    expect(avisoServicios(null)).toBeNull();
    expect(avisoServicios(undefined)).toBeNull();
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

/**
 * Tests: Resumen del superadmin — tarjetas con los valores de control, «Qué atender hoy», bloque caído y 403 de usuarios.
 * Datos inventados con los totales de control de tanda-1-diseno §4.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { AdminOverview, PlatformUsage } from "@/lib/superadmin/types";
import { ResumenView } from "../_components/ResumenView";

const ok = <T,>(data: T) => ({ data, isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn() });
const falla = (status: number) => ({
  data: undefined,
  isPending: false,
  isError: true,
  isFetching: false,
  error: { response: { status } },
  refetch: jest.fn(),
});

const mes = (month: string, over: Partial<AdminOverview["months"][number]> = {}) => ({
  month,
  collectedPlan: 0,
  collectedOther: 0,
  customers: 0,
  newCustomers: 0,
  newAmount: 0,
  renewed: 0,
  renewedAmount: 0,
  returned: 0,
  returnedAmount: 0,
  lost: 0,
  lostAmount: 0,
  failed: 0,
  failedAmount: 0,
  closingMrr: 0,
  closingCustomers: 0,
  ...over,
});

const overview: AdminOverview = {
  generatedAt: "2026-12-02T15:00:00Z",
  today: "2026-12-02",
  mrr: { total: 2917, plans: 2231, addOns: 656, extraRuc: 30 },
  payingCustomers: 19,
  payingByGateway: [],
  byPlan: [],
  overdue: { customers: 2, amount: 257 },
  comparable: { today: 2887, previousClose: 2887 },
  collected: { month: "2026-12", plan: 15, proration: 0, extraRuc: 0, total: 15 },
  projection: { collected: 15, automatic: 2315, manualToCollect: 413, renewalOff: 159, total: 2330 },
  expiring: [],
  months: [
    mes("2026-09"),
    mes("2026-10", { newCustomers: 17, closingMrr: 2680, closingCustomers: 17, lost: 1 }),
    mes("2026-11", { newCustomers: 9, renewed: 10, lost: 5, lostAmount: 934, closingMrr: 2887, closingCustomers: 19 }),
    mes("2026-12", { closingMrr: 2887, closingCustomers: 19 }),
  ],
  goals: { mrr: 15000, customers: 100 },
  byAddOn: [],
  addOnCatalog: [],
};

const usoVacio: PlatformUsage = { generatedAt: "", from: "2026-11-03", to: "2026-12-02", rows: [] };

const mockHooks = {
  overview: ok(overview) as unknown,
  clients: ok({
    generatedAt: "",
    today: "2026-12-02",
    accessDeadline: null,
    pilotCompanyIds: [],
    exemptCompanyIds: [],
    suspendedCompanyIds: [],
    accessOverrides: [],
    accessWithoutSubscription: null,
    clients: [],
  }) as unknown,
  usage: ok(usoVacio) as unknown,
  users: ok([]) as unknown,
  companies: ok([]) as unknown,
  servicios: { data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() } as unknown,
  integraciones: { data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() } as unknown,
  sunat: ok({ sunat: { ok: true, rows: [] } }) as unknown,
  planes: ok([
    { id: "p1", name: "Basic", price: 99, durationInDays: 30 },
    { id: "p2", name: "Lite", price: 49, durationInDays: 30 },
  ]) as unknown,
};

jest.mock("@/hooks/useSuperadminData", () => ({
  useAdminOverview: () => mockHooks.overview,
  useAdminClients: () => mockHooks.clients,
  usePlatformUsage: () => mockHooks.usage,
  useUsersSummary: () => mockHooks.users,
  useSuperadminCompanies: () => mockHooks.companies,
  useServicios: () => mockHooks.servicios,
  useIntegraciones: () => mockHooks.integraciones,
  // Plan 13 R1: las señales de riesgo piden los comprobantes de SUNAT y los precios de los planes.
  useSunatUsage: () => mockHooks.sunat,
  usePlanes: () => mockHooks.planes,
}));

const pintar = () =>
  render(
    <TooltipProvider>
      <ResumenView now={new Date("2026-12-02T15:00:00Z")} />
    </TooltipProvider>,
  );

beforeEach(() => {
  mockHooks.overview = ok(overview);
  mockHooks.users = ok([]);
  mockHooks.usage = ok(usoVacio);
  mockHooks.companies = ok([]);
  mockHooks.servicios = { data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() };
  mockHooks.integraciones = { data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() };
});

it("las tarjetas muestran los valores de control", () => {
  pintar();
  const mrr = screen.getByRole("region", { name: "MRR" });
  expect(within(mrr).getByText("S/ 2,917")).toBeInTheDocument();
  expect(within(mrr).getByText(/= cierre nov/)).toBeInTheDocument();
  expect(within(mrr).getByText("19%")).toBeInTheDocument();
  expect(within(screen.getByRole("region", { name: "Clientes que pagan" })).getByText("19")).toBeInTheDocument();
  const mora = screen.getByRole("region", { name: "En mora" });
  expect(within(mora).getByText("2")).toBeInTheDocument();
  expect(within(mora).getByText("S/ 257")).toBeInTheDocument();
  const bajas = screen.getByRole("region", { name: "Bajas de noviembre" });
  expect(within(bajas).getByText("5")).toBeInTheDocument();
  expect(within(screen.getByRole("region", { name: "Cobrado en diciembre" })).getByText(/proyección S\/ 2,330/)).toBeInTheDocument();
});

it.each([
  ["Cobrado en diciembre", "cobros automáticos (Flow y Shopify) que vencen en lo que queda del mes"],
  ["Clientes que pagan", "Clientes con una suscripción de Flow, Shopify o manual pagada y vigente, o con el cobro automático en curso"],
])("la definición de «%s» incluye a Shopify", async (tarjeta, texto) => {
  pintar();
  const boton = within(screen.getByRole("region", { name: tarjeta })).getByRole("button", { name: `Qué significa ${tarjeta}` });
  fireEvent.focus(boton);

  const definicion = (await screen.findAllByText(new RegExp(texto.replace(/[()]/g, "\\$&"))))[0];
  expect(definicion).toBeInTheDocument();
  expect(definicion.textContent).not.toMatch(/cobros automáticos de Flow|cobro de Flow en curso|suscripción de Flow o manual/);
});

it("arma «Qué atender hoy» y cada aviso lleva a su lista", () => {
  pintar();
  const lista = screen.getByRole("region", { name: "Qué atender hoy" });
  expect(within(lista).getByText("2 en mora · S/ 257")).toBeInTheDocument();
  expect(within(lista).getByRole("link", { name: /Ver/ })).toHaveAttribute("href", "/superadmin/clientes?filtro=mora");
});

it("suma «N servicios no responden» y «SUNAT: N rechazados en 24 h» cuando llega la lectura de la plataforma, con su enlace", () => {
  mockHooks.servicios = ok({
    generadoEn: "2026-12-02T15:00:00.000Z",
    servicios: [
      { id: "ventas", nombre: "ventas", estado: "caido", ms: null },
      { id: "sunat", nombre: "sunat", estado: "ok", ms: 120 },
    ],
    problemas: { sunat: { ok: true, data: { rechazados: { count24h: 2 } } } },
  });
  pintar();
  const lista = screen.getByRole("region", { name: "Qué atender hoy" });
  expect(within(lista).getByText("1 servicio no responde")).toBeInTheDocument();
  expect(within(lista).getByText("SUNAT: 2 rechazados en 24 h")).toBeInTheDocument();
  expect(within(lista).getByRole("link", { name: "Ver: 1 servicio no responde" })).toHaveAttribute("href", "/superadmin/integraciones#servicios");
  // Los de siempre siguen.
  expect(within(lista).getByText("2 en mora · S/ 257")).toBeInTheDocument();
});

it("si la lectura de la plataforma falla, los avisos de siempre salen igual y no se inventa un aviso de servicios caídos", () => {
  mockHooks.servicios = falla(503);
  pintar();
  const lista = screen.getByRole("region", { name: "Qué atender hoy" });
  expect(within(lista).getByText("2 en mora · S/ 257")).toBeInTheDocument();
  expect(within(lista).queryByText(/no responde/)).not.toBeInTheDocument();
});

it("serviciosCaidoNoDiceNadaPendiente: si falla la lectura de servicios, «Nada pendiente» no sale y se dice qué faltó", () => {
  const refetch = jest.fn();
  mockHooks.overview = ok({ ...overview, overdue: { customers: 0, amount: 0 } });
  mockHooks.servicios = { ...falla(503), refetch };
  pintar();
  const lista = screen.getByRole("region", { name: "Qué atender hoy" });
  expect(within(lista).queryByText("Nada pendiente")).not.toBeInTheDocument();
  expect(within(lista).getByText("Sin avisos con los datos que llegaron")).toBeInTheDocument();
  expect(within(lista).getByText("No se pudo leer servicios de Powip: los avisos que dependen de eso no se muestran.")).toBeInTheDocument();
  fireEvent.click(within(lista).getByRole("button", { name: "Reintentar" }));
  expect(refetch).toHaveBeenCalledTimes(1);
});

it("sin permiso para leer los servicios tampoco dice «Nada pendiente»", () => {
  mockHooks.overview = ok({ ...overview, overdue: { customers: 0, amount: 0 } });
  mockHooks.servicios = falla(403);
  pintar();
  const lista = screen.getByRole("region", { name: "Qué atender hoy" });
  expect(within(lista).queryByText("Nada pendiente")).not.toBeInTheDocument();
  expect(within(lista).getByText(/Tu cuenta no tiene permiso para ver servicios de Powip/)).toBeInTheDocument();
});

it("mientras servicios e integraciones cargan no frenan los avisos ni se anuncian caídos", () => {
  mockHooks.overview = ok({ ...overview, overdue: { customers: 0, amount: 0 } });
  pintar();
  const lista = screen.getByRole("region", { name: "Qué atender hoy" });
  expect(within(lista).getByText("Nada pendiente")).toBeInTheDocument();
  expect(within(lista).queryByText(/No se pudo leer/)).not.toBeInTheDocument();
  expect(screen.queryByRole("status", { name: "Cargando avisos" })).not.toBeInTheDocument();
});

it("sin nada pendiente lo dice", () => {
  mockHooks.overview = ok({ ...overview, overdue: { customers: 0, amount: 0 } });
  pintar();
  expect(within(screen.getByRole("region", { name: "Qué atender hoy" })).getByText("Nada pendiente")).toBeInTheDocument();
});

it("si suscripciones no responde, solo cae su bloque", () => {
  mockHooks.overview = falla(404);
  mockHooks.companies = ok([{ id: "c1", name: "Empresa 1", userId: "u1" }]);
  mockHooks.users = ok([
    { id: "u1", name: "A", surname: "B", email: "a@example.test", phoneNumber: null, companyId: "c1", roleName: "ADMINISTRADOR", status: true, createdAt: null, lastSignInAt: null },
  ]);
  mockHooks.usage = ok({ ...usoVacio, rows: [{ companyId: "c1", created: 8, leads: 0, worked: 0, workedPrev: 0, delivered: 0, deliveredAmount: 0, lastOrderAt: null, marketplaceOrders: 0, shalomOlvaGuides: 0 }] });
  pintar();
  expect(screen.getByText("No se pudo leer suscripciones")).toBeInTheDocument();
  expect(screen.getByText("1 cuenta recibe pedidos y nadie entra")).toBeInTheDocument();
});

it("un 403 de usuarios no rompe la página", () => {
  mockHooks.users = falla(403);
  pintar();
  expect(screen.getByRole("region", { name: "MRR" })).toBeInTheDocument();
  expect(screen.getByText(/Tu cuenta no tiene permiso para ver usuarios/)).toBeInTheDocument();
});

it("con suscripciones caídas no dice «Nada pendiente»: avisa qué bloque falta", () => {
  mockHooks.overview = falla(500);
  pintar();
  const lista = screen.getByRole("region", { name: "Qué atender hoy" });
  expect(within(lista).queryByText("Nada pendiente")).not.toBeInTheDocument();
  expect(within(lista).getByText(/No se pudo leer suscripciones: los avisos/)).toBeInTheDocument();
});

describe("empresas sin acceso que siguen conectadas (plan 18 F2)", () => {
  const AVISO = "1 empresa sin acceso sigue conectada (1 sincronizó Shopify en 7 días)";
  // Una empresa sin suscripción, con la regla de acceso encendida: queda BLOQUEADA y conserva su Shopify.
  const conEmpresaSinAcceso = () => {
    mockHooks.companies = ok([{ id: "c1", name: "Empresa 1", userId: "u1" }]);
    mockHooks.clients = ok({
      generatedAt: "",
      today: "2026-12-02",
      accessDeadline: "2026-12-15",
      pilotCompanyIds: [],
      exemptCompanyIds: [],
      suspendedCompanyIds: [],
      accessOverrides: [],
      accessWithoutSubscription: "BLOQUEADO",
      clients: [],
    });
  };

  afterEach(() => {
    mockHooks.clients = ok({
      generatedAt: "",
      today: "2026-12-02",
      accessDeadline: null,
      pilotCompanyIds: [],
      exemptCompanyIds: [],
      suspendedCompanyIds: [],
      accessOverrides: [],
      accessWithoutSubscription: null,
      clients: [],
    });
  });

  it("el aviso sale con su texto y lleva al filtro «Conectada y sin acceso»", () => {
    conEmpresaSinAcceso();
    // Shopify sincronizó hace un día (el reloj de la vista es 2026-12-02 15:00Z).
    mockHooks.integraciones = ok({
      ok: true,
      data: [{ companyId: "c1", conectadas: [{ codigo: "shopify", ultimaActividad: "2026-12-01T15:00:00.000Z" }] }],
    });
    pintar();
    const lista = screen.getByRole("region", { name: "Qué atender hoy" });
    expect(within(lista).getByText(AVISO)).toBeInTheDocument();
    expect(within(lista).getByRole("link", { name: `Ver: ${AVISO}` })).toHaveAttribute("href", "/superadmin/clientes?filtro=conectada-sin-acceso");
  });

  it("si ninguna sincronizó Shopify en 7 días, el aviso no afirma nada de Shopify", () => {
    conEmpresaSinAcceso();
    mockHooks.integraciones = ok({ ok: true, data: [{ companyId: "c1", conectadas: [{ codigo: "shopify", ultimaActividad: null }] }] });
    pintar();
    const lista = screen.getByRole("region", { name: "Qué atender hoy" });
    expect(within(lista).getByText("1 empresa sin acceso sigue conectada")).toBeInTheDocument();
  });

  it("si el bloque de integraciones falla, los avisos de siempre salen igual y este no", () => {
    conEmpresaSinAcceso();
    mockHooks.integraciones = falla(503);
    pintar();
    const lista = screen.getByRole("region", { name: "Qué atender hoy" });
    expect(within(lista).getByText("2 en mora · S/ 257")).toBeInTheDocument();
    expect(within(lista).queryByText(/siguen conectadas|sigue conectada/)).not.toBeInTheDocument();
    // No frena los avisos de siempre, pero sí se dice que no se pudo leer (así «Nada pendiente» no afirma de más).
    expect(within(lista).getByText("No se pudo leer integraciones: los avisos que dependen de eso no se muestran.")).toBeInTheDocument();
  });

  it("si el servidor responde ok:false, tampoco sale y se dice que no se pudo leer", () => {
    conEmpresaSinAcceso();
    mockHooks.integraciones = ok({ ok: false });
    pintar();
    const lista = screen.getByRole("region", { name: "Qué atender hoy" });
    expect(within(lista).queryByText(/conectada/)).not.toBeInTheDocument();
    expect(within(lista).getByText(/No se pudo leer integraciones/)).toBeInTheDocument();
  });

  it("integracionesCaidasNoDiceNadaPendiente: sin otros avisos, con la consulta caída o con ok:false no sale «Nada pendiente»", () => {
    for (const caida of [falla(503), ok({ ok: false })]) {
      mockHooks.overview = ok({ ...overview, overdue: { customers: 0, amount: 0 } });
      mockHooks.integraciones = caida;
      const { unmount } = pintar();
      const lista = screen.getByRole("region", { name: "Qué atender hoy" });
      expect(within(lista).queryByText("Nada pendiente")).not.toBeInTheDocument();
      expect(within(lista).getByText(/No se pudo leer integraciones/)).toBeInTheDocument();
      unmount();
    }
  });

  it("con las integraciones bien leídas no se anuncia nada caído", () => {
    mockHooks.integraciones = ok({ ok: true, data: [] });
    pintar();
    expect(screen.queryByText(/No se pudo leer integraciones/)).not.toBeInTheDocument();
  });
});

describe("clientes en riesgo (plan 13 R1)", () => {
  const SIN_RIESGO = ok({
    generatedAt: "",
    today: "2026-12-02",
    accessDeadline: null,
    pilotCompanyIds: [],
    exemptCompanyIds: [],
    suspendedCompanyIds: [],
    accessOverrides: [],
    accessWithoutSubscription: null,
    clients: [],
  });
  const cliente = (userId: string, over: Record<string, unknown> = {}) => ({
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
  });
  const usuario = (id: string, companyId: string, lastSignInAt: string | null) => ({
    id,
    name: "A",
    surname: "B",
    email: `${id}@example.test`,
    phoneNumber: null,
    companyId,
    roleName: "ADMINISTRADOR",
    status: true,
    createdAt: null,
    lastSignInAt,
  });
  const fila = (companyId: string) => ({ companyId, created: 5, leads: 0, worked: 30, workedPrev: 30, delivered: 0, deliveredAmount: 0, lastOrderAt: null, marketplaceOrders: 0, shalomOlvaGuides: 0 });

  const conClientes = (clientes: unknown[], usuarios: unknown[]) => {
    mockHooks.overview = ok({ ...overview, overdue: { customers: 0, amount: 0 } });
    mockHooks.companies = ok(clientes.map((c, i) => ({ id: `c${i + 1}`, name: `Empresa c${i + 1}`, userId: (c as { userId: string }).userId, stores: [] })));
    mockHooks.clients = ok({ ...(SIN_RIESGO.data as object), clients: clientes });
    mockHooks.users = ok(usuarios);
    mockHooks.usage = ok({ ...usoVacio, rows: clientes.map((_, i) => fila(`c${i + 1}`)) });
  };

  afterEach(() => {
    mockHooks.clients = SIN_RIESGO;
    mockHooks.sunat = ok({ sunat: { ok: true, rows: [] } });
    mockHooks.planes = ok([
      { id: "p1", name: "Basic", price: 99, durationInDays: 30 },
      { id: "p2", name: "Lite", price: 49, durationInDays: 30 },
    ]);
  });

  it("avisoConMrr: «N clientes que pagan están en riesgo · S/ X de MRR» y lleva al filtro", () => {
    conClientes(
      [cliente("u1", { mrr: 99 }), cliente("u2", { mrr: 129 }), cliente("u3", { mrr: 500 })],
      [usuario("u1", "c1", "2026-11-01T10:00:00Z"), usuario("u2", "c2", "2026-12-01T10:00:00Z"), usuario("u3", "c3", "2026-12-01T10:00:00Z")],
    );
    // u1: 31 días sin ingresos. u2: renovación apagada (abajo). u3: sin señales.
    mockHooks.clients = ok({ ...(SIN_RIESGO.data as object), clients: [cliente("u1", { mrr: 99 }), cliente("u2", { mrr: 129, autoRenewal: false }), cliente("u3", { mrr: 500 })] });
    pintar();
    const lista = screen.getByRole("region", { name: "Qué atender hoy" });
    const texto = "2 clientes que pagan están en riesgo · S/ 228 de MRR";
    expect(within(lista).getByText(texto)).toBeInTheDocument();
    expect(within(lista).getByRole("link", { name: `Ver: ${texto}` })).toHaveAttribute("href", "/superadmin/clientes?filtro=en-riesgo");
  });

  it("mientras una fuente de las señales carga no sale (el número crecería a cada respuesta); al llegar, sale", () => {
    const pendiente = { data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() };
    const texto = "1 cliente que paga está en riesgo · S/ 99 de MRR";
    for (const fuente of ["sunat", "planes"] as const) {
      conClientes([cliente("u1")], [usuario("u1", "c1", "2026-11-01T10:00:00Z")]);
      mockHooks[fuente] = pendiente;
      const vista = pintar();
      expect(screen.queryByText(texto)).not.toBeInTheDocument();
      vista.unmount();
    }
    mockHooks.sunat = ok({ sunat: { ok: true, rows: [] } });
    mockHooks.planes = ok([]);
    pintar();
    expect(screen.getByText(texto)).toBeInTheDocument();
  });

  it("mientras las señales cargan «Nada pendiente» no sale (cargando avisos); al llegar, el aviso aparece una sola vez", () => {
    const pendiente = { data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() };
    const texto = "1 cliente que paga está en riesgo · S/ 99 de MRR";
    for (const fuente of ["sunat", "planes", "usage"] as const) {
      conClientes([cliente("u1")], [usuario("u1", "c1", "2026-11-01T10:00:00Z")]);
      mockHooks[fuente] = pendiente;
      const vista = pintar();
      const lista = screen.getByRole("region", { name: "Qué atender hoy" });
      expect(within(lista).getByRole("status", { name: "Cargando avisos" })).toBeInTheDocument();
      expect(within(lista).queryByText("Nada pendiente")).not.toBeInTheDocument();
      expect(within(lista).queryByText(texto)).not.toBeInTheDocument();
      vista.unmount();
      mockHooks.sunat = ok({ sunat: { ok: true, rows: [] } });
      mockHooks.planes = ok([]);
    }
    // Al llegar todo, sale el aviso y ya no hay indicador de carga.
    conClientes([cliente("u1")], [usuario("u1", "c1", "2026-11-01T10:00:00Z")]);
    pintar();
    expect(screen.getAllByText(texto)).toHaveLength(1);
    expect(screen.queryByRole("status", { name: "Cargando avisos" })).not.toBeInTheDocument();
  });

  it("sin nadie en riesgo, «Nada pendiente» espera a que terminen de cargar las señales y entonces sale", () => {
    const pendiente = { data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() };
    conClientes([cliente("u1")], [usuario("u1", "c1", "2026-12-01T10:00:00Z")]);
    mockHooks.planes = pendiente;
    const vista = pintar();
    expect(screen.queryByText("Nada pendiente")).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Cargando avisos" })).toBeInTheDocument();
    mockHooks.planes = ok([]);
    vista.rerender(
      <TooltipProvider>
        <ResumenView now={new Date("2026-12-02T15:00:00Z")} />
      </TooltipProvider>,
    );
    expect(screen.getByText("Nada pendiente")).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Cargando avisos" })).not.toBeInTheDocument();
  });

  it("si ya hay otros avisos, salen aunque las señales carguen; el de riesgo llega después y no antes de tiempo", () => {
    const pendiente = { data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() };
    conClientes([cliente("u1")], [usuario("u1", "c1", "2026-11-01T10:00:00Z")]);
    mockHooks.overview = ok(overview);
    mockHooks.planes = pendiente;
    pintar();
    const lista = screen.getByRole("region", { name: "Qué atender hoy" });
    expect(within(lista).getByText("2 en mora · S/ 257")).toBeInTheDocument();
    expect(within(lista).queryByText(/en riesgo/)).not.toBeInTheDocument();
    expect(within(lista).queryByText("Nada pendiente")).not.toBeInTheDocument();
  });

  it("si el uso o SUNAT fallaron, el aviso sale con lo que sí se pudo calcular (no se queda esperando)", () => {
    conClientes([cliente("u1")], [usuario("u1", "c1", "2026-11-01T10:00:00Z")]);
    mockHooks.sunat = falla(500);
    pintar();
    expect(screen.getByText("1 cliente que paga está en riesgo · S/ 99 de MRR")).toBeInTheDocument();
  });

  it("sin clientes en riesgo no sale el aviso", () => {
    conClientes([cliente("u1")], [usuario("u1", "c1", "2026-12-01T10:00:00Z")]);
    pintar();
    expect(screen.queryByText(/en riesgo/)).not.toBeInTheDocument();
  });

  it("sinDatoNoSeMarca: con el bloque de usuarios caído, «sin ingresos» no suma al aviso", () => {
    conClientes([cliente("u1")], []);
    mockHooks.users = falla(500);
    pintar();
    expect(screen.queryByText(/en riesgo/)).not.toBeInTheDocument();
  });
  describe("datos parciales: se dice qué regla falta (revisión final)", () => {
    const TEXTO = "1 cliente que paga está en riesgo · S/ 99 de MRR";
    /** Un cliente en riesgo por la renovación apagada, que no depende de ninguna de las fuentes opcionales. */
    const enRiesgoPorRenovacion = () => conClientes([cliente("u1", { autoRenewal: false })], [usuario("u1", "c1", "2026-12-01T10:00:00Z")]);
    const lista = () => screen.getByRole("region", { name: "Qué atender hoy" });

    it.each([
      ["planes", "precios de los planes", () => falla(500)],
      ["sunat", "comprobantes de SUNAT", () => falla(500)],
      ["sunat", "comprobantes de SUNAT", () => ok({ sunat: { ok: false } })],
    ] as const)("si caen los «%s» (%#), el aviso de riesgo sale igual y se dice que cuenta sin esa regla", (fuente, nombre, caida) => {
      enRiesgoPorRenovacion();
      const bloque = caida();
      mockHooks[fuente] = bloque;
      pintar();
      expect(within(lista()).getByText(TEXTO)).toBeInTheDocument();
      expect(within(lista()).getByText(`No se pudo leer ${nombre}: el aviso de riesgo cuenta sin esa regla.`)).toBeInTheDocument();
      // No es una fuente de otros avisos: no dice que «los avisos que dependen de eso no se muestran».
      expect(within(lista()).queryByText(/los avisos que dependen de eso/)).not.toBeInTheDocument();
      fireEvent.click(within(lista()).getByRole("button", { name: "Reintentar" }));
      expect((bloque as { refetch: jest.Mock }).refetch).toHaveBeenCalledTimes(1);
    });

    it("sin ningún otro aviso, una de estas caídas tampoco deja «Nada pendiente»", () => {
      conClientes([cliente("u1")], [usuario("u1", "c1", "2026-12-01T10:00:00Z")]);
      mockHooks.planes = falla(500);
      pintar();
      expect(within(lista()).queryByText("Nada pendiente")).not.toBeInTheDocument();
      expect(within(lista()).getByText("Sin avisos con los datos que llegaron")).toBeInTheDocument();
    });

    it("si caen los usuarios, el aviso de riesgo sigue saliendo con las demás reglas y la nota dice que cuenta sin esa", () => {
      enRiesgoPorRenovacion();
      mockHooks.users = falla(500);
      pintar();
      expect(within(lista()).getByText(TEXTO)).toBeInTheDocument();
      expect(within(lista()).getByText("No se pudo leer usuarios: los avisos que dependen de eso no se muestran.")).toBeInTheDocument();
      expect(within(lista()).getByText("El aviso de riesgo cuenta sin esa regla.")).toBeInTheDocument();
    });

    it("si cae el uso o las suscripciones agregadas, también se agrega la nota", () => {
      for (const fuente of ["usage", "overview"] as const) {
        enRiesgoPorRenovacion();
        mockHooks[fuente] = falla(500);
        const vista = pintar();
        expect(within(lista()).getByText("El aviso de riesgo cuenta sin esa regla.")).toBeInTheDocument();
        vista.unmount();
        mockHooks.usage = ok(usoVacio);
        mockHooks.overview = ok(overview);
      }
    });

    it("sin permiso para leer los precios se dice, sin ofrecer reintentar", () => {
      enRiesgoPorRenovacion();
      mockHooks.planes = falla(403);
      pintar();
      expect(within(lista()).getByText("Tu cuenta no tiene permiso para ver precios de los planes: el aviso de riesgo cuenta sin esa regla.")).toBeInTheDocument();
      expect(within(lista()).queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    });

    it("con todo leído no se escribe ninguna nota de reglas que faltan", () => {
      enRiesgoPorRenovacion();
      pintar();
      expect(within(lista()).getByText(TEXTO)).toBeInTheDocument();
      expect(screen.queryByText(/cuenta sin esa regla/i)).not.toBeInTheDocument();
    });
  });
});

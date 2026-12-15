/**
 * Tests: Dashboard del superadmin (antes «Resumen») — los KPIs con los valores de control, el Centro de Acción (la lista de
 * «Qué atender hoy»), los bloques reales del mockup (composición, salud, empresas, riesgo, embudo, canales de la red) y
 * los de ejemplo, que llevan su insignia y se apagan con `NEXT_PUBLIC_SUPERADMIN_EJEMPLOS=off`. Desde T5-1 los avisos
 * llegan armados en `alerts` de `admin/insights`; el navegador solo suma el de servicios caídos. Cuándo sale cada aviso se
 * prueba en ms-subscription. Datos inventados con los totales de control de tanda-1-diseno §4.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { FilaApp, FilaCanal, FilaCourier, FilaPago, RespuestaMonitor } from "@/lib/server/plataforma";
import type { AdminInsights, AdminOverview, InsightsAlert } from "@/lib/superadmin/types";
import { ResumenView } from "../_components/ResumenView";
import { colaActivacion, filaActivacion } from "./fixtures/activacion";
import { clienteAdmin, consultaCaida, consultaCargando, conteos, fila, insights, oportunidad, riesgo, senales } from "./fixtures/insights";

const ok = <T,>(data: T) => ({ data, isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn() });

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
  openingMrr: 0,
  newMrr: 0,
  returnedMrr: 0,
  expansionMrr: 0,
  expansionCount: 0,
  contractionMrr: 0,
  contractionCount: 0,
  churnMrr: 0,
  nrr: null,
  unbilledChange: null,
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
  arr: 35004,
  nrr3m: null,
};

const MORA: InsightsAlert = { id: "mora", tone: "bad", text: "2 en mora · S/ 257", href: "/superadmin/clientes?filtro=mora", count: 2, amount: 257 };
const RIESGO: InsightsAlert = {
  id: "en-riesgo",
  tone: "warn",
  text: "1 cliente que paga está en riesgo · S/ 99 de MRR",
  href: "/superadmin/clientes?filtro=en-riesgo",
  count: 1,
  amount: 99,
};
const SUNAT: InsightsAlert = { id: "sunat-rechazados", tone: "bad", text: "SUNAT: 2 rechazados en 24 h", href: "/superadmin/integraciones#servicios", count: 2, amount: null };

const cargando = () => ({ data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() });
const serviciosOk = (estados: string[] = []) =>
  ok({ generadoEn: "2026-12-02T15:00:00.000Z", servicios: estados.map((estado, i) => ({ id: `s${i}`, nombre: `s${i}`, estado, ms: null })) });

// --- Monitor de integraciones (solo lo que la lista de «Salud de la Plataforma» lee) ---
const base = (codigo: string, nombre: string, emoji: string, estado: FilaCanal["estado"]) => ({ codigo, nombre, emoji, estado, motivosFallas: [] });
const canal = (over: Partial<FilaCanal> = {}): FilaCanal => ({
  ...base("shopify", "Shopify", "🛍️", "OPERATIVO"),
  tiendas: 12,
  pedidos: 100,
  leads: 0,
  gmv: 1000,
  ticket: 10,
  uptime: { fraccion: 0.998, medidoDesde: null },
  comparteMeta: false,
  ...over,
});
const courier = (over: Partial<FilaCourier> = {}): FilaCourier => ({
  ...base("shalom", "Shalom", "🚚", "CON_FALLAS"),
  tiendas: 4,
  envios: 100,
  entregados: 0.9,
  devoluciones: 0.05,
  ...over,
});
const pago = (over: Partial<FilaPago> = {}): FilaPago => ({
  ...base("mercadopago", "Mercado Pago", "💳", "NUEVO"),
  transacciones: 3,
  monto: 300,
  comision: 3,
  uptime: null,
  ...over,
});
const app = (over: Partial<FilaApp> = {}): FilaApp => ({ ...base("ia", "Agentes IA", "🤖", "PROXIMAMENTE"), queHace: "IA", negocios: null, ...over });
const seccion = <F,>(filas: F[]) => ({ filas, error: false, faltan: [] });
const monitorDe = (over: Partial<RespuestaMonitor["monitor"]> = {}): RespuestaMonitor => ({
  generadoEn: "2026-12-02T15:00:00.000Z",
  monitor: {
    kpis: { integracionesActivas: 3, pedidos: 100, gmv: 1000, ticket: 10, transacciones: 3, comision: 3 },
    canales: seccion([canal()]),
    couriers: seccion([courier()]),
    pagos: seccion([pago()]),
    apps: seccion([app()]),
    ...over,
  },
});

/** Las 12 etapas que arma la ruta, en 0 salvo las que se pasen. */
const etapasCrm = (over: Record<string, number> = {}) => ({
  nuevo: 0,
  contactado: 0,
  respondio: 0,
  demo_pendiente: 0,
  demo_agendada: 0,
  demo_realizada: 0,
  pendiente_decision: 0,
  pendiente_pago: 0,
  pago_recibido: 0,
  cerrado: 0,
  perdido: 0,
  cancelado: 0,
  ...over,
});

/**
 * Lo que manda `/api/superadmin/pipeline/summary` cuando pudo leer el CRM (sin los campos que la ruta no manda). Si no
 * pudo, responde 502: nunca este objeto con ceros.
 */
const resumenCrm = (over: Record<string, unknown> = {}) => ({
  leads_this_month: 6,
  leads_previous_month: 4,
  closed_this_month: 1,
  closed_previous_month: 0,
  effectiveness: 12.5,
  states_count: etapasCrm({ nuevo: 2, contactado: 3, demo_agendada: 1, cerrado: 1 }),
  salesperson_breakdown: [],
  contact_count: 8,
  close_rate: 12.5,
  closed_count: 1,
  ...over,
});

const mockHooks: Record<string, unknown> = {};
jest.mock("@/hooks/useSuperadminData", () => ({
  useAdminOverview: () => mockHooks.overview,
  useAdminInsights: () => mockHooks.insights,
  useServicios: () => mockHooks.servicios,
  useActivacion: () => mockHooks.activacion,
  useMonitor: () => mockHooks.monitor,
  useSuperadminCompanies: () => mockHooks.companies,
}));
jest.mock("@/hooks/usePipelineSummary", () => ({ usePipelineSummary: () => mockHooks.pipeline }));

// La lista de avisos es la de siempre (`useAvisosPanel` sobre los hooks de arriba); una prueba que necesita un estado
// puntual (cargando, incompleta) lo pisa con los cuatro campos.
type AvisosPanel = { avisos: InsightsAlert[]; cargando: boolean; incompleto: boolean; esperando: boolean };
const mockAvisosPanel: { valor: AvisosPanel | null } = { valor: null };
jest.mock("@/hooks/useAvisosPanel", () => {
  const real = jest.requireActual<typeof import("@/hooks/useAvisosPanel")>("@/hooks/useAvisosPanel");
  return {
    useAvisosPanel: () => {
      const calculado = real.useAvisosPanel();
      return mockAvisosPanel.valor ?? calculado;
    },
  };
});

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => "/superadmin",
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { accessToken: "token-de-prueba" } }) }));

const mockExportar = jest.fn();
jest.mock("@/lib/superadmin/exportarEmpresas", () => ({ exportarEmpresas: (...args: unknown[]) => mockExportar(...args) }));

const conInsights = (over: Partial<AdminInsights>) => {
  mockHooks.insights = ok(insights(over));
};

const pintar = () =>
  render(
    <TooltipProvider>
      <ResumenView />
    </TooltipProvider>,
  );
const lista = () => screen.getByRole("region", { name: "Centro de Acción" });
const region = (nombre: string) => screen.getByRole("region", { name: nombre });

const EJEMPLOS_ORIGINAL = process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS;

beforeEach(() => {
  mockHooks.overview = ok(overview);
  conInsights({ alerts: [MORA] });
  mockHooks.servicios = serviciosOk(["ok"]);
  mockHooks.activacion = ok(colaActivacion([], { outOfTime: 0 }));
  mockHooks.monitor = ok(monitorDe());
  mockHooks.companies = ok([]);
  mockHooks.pipeline = ok(resumenCrm());
  mockAvisosPanel.valor = null;
  mockExportar.mockReset();
  delete process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS;
});

afterAll(() => {
  if (EJEMPLOS_ORIGINAL === undefined) delete process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS;
  else process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS = EJEMPLOS_ORIGINAL;
});

it("las tarjetas muestran los valores de control", () => {
  pintar();
  const mrr = region("MRR");
  expect(within(mrr).getByText("S/ 2,917")).toBeInTheDocument();
  expect(within(mrr).getByText(/= cierre nov/)).toBeInTheDocument();
  expect(within(mrr).getByText("19%")).toBeInTheDocument();
  expect(within(region("Clientes activos")).getByText("19")).toBeInTheDocument();
  const cobranza = region("Cobranza y cierre");
  const mora = within(cobranza).getByRole("region", { name: "En mora" });
  expect(within(mora).getByText("2")).toBeInTheDocument();
  expect(within(mora).getByText("S/ 257")).toBeInTheDocument();
  const churn = region("Churn");
  expect(within(churn).getByText("5")).toBeInTheDocument();
  expect(within(churn).getByText("S/ 934 por mes · noviembre")).toBeInTheDocument();
  expect(within(within(cobranza).getByRole("region", { name: "Cobrado en diciembre" })).getByText(/proyección S\/ 2,330/)).toBeInTheDocument();
});

it.each([
  ["Cobrado en diciembre", "cobros automáticos (Flow y Shopify) que vencen en lo que queda del mes"],
  ["Clientes activos", "Clientes con una suscripción de Flow, Shopify o manual pagada y vigente, o con el cobro automático en curso"],
])("la definición de «%s» incluye a Shopify", async (tarjeta, texto) => {
  pintar();
  const boton = within(region(tarjeta)).getByRole("button", { name: `Qué significa ${tarjeta}` });
  fireEvent.focus(boton);

  const definicion = (await screen.findAllByText(new RegExp(texto.replace(/[()]/g, "\\$&"))))[0];
  expect(definicion).toBeInTheDocument();
  expect(definicion.textContent).not.toMatch(/cobros automáticos de Flow|cobro de Flow en curso|suscripción de Flow o manual/);
});

describe("Business Overview", () => {
  it("MRR con flecha cuando hay diferencia contra el cierre", () => {
    mockHooks.overview = ok({ ...overview, comparable: { today: 3000, previousClose: 2800 } });
    pintar();
    const mrr = region("MRR");
    expect(within(mrr).getByText(/▲/)).toBeInTheDocument();
    expect(within(mrr).getByText(/S\/ 200 vs cierre nov/)).toBeInTheDocument();
    expect(within(mrr).queryByText(/= cierre/)).not.toBeInTheDocument();
  });

  it("MRR que bajó contra el cierre lleva la flecha para abajo", () => {
    mockHooks.overview = ok({ ...overview, comparable: { today: 2700, previousClose: 2800 } });
    pintar();
    expect(within(region("MRR")).getByText(/▼ S\/ 100 vs cierre nov/)).toBeInTheDocument();
  });

  it("Nuevos este mes es el del mes en curso", () => {
    mockHooks.overview = ok({
      ...overview,
      months: [...overview.months.slice(0, 3), mes("2026-12", { newCustomers: 3, closingMrr: 2887, closingCustomers: 19 })],
    });
    pintar();
    expect(within(region("Nuevos este mes")).getByText("3")).toBeInTheDocument();
  });

  it("sin el mes en curso, Nuevos este mes dice «—»", () => {
    mockHooks.overview = ok({ ...overview, months: overview.months.slice(0, 3) });
    pintar();
    expect(within(region("Nuevos este mes")).getByText("—")).toBeInTheDocument();
  });

  it("el rango es el mes en curso", () => {
    pintar();
    expect(screen.getByText("1 – 31 dic 2026")).toBeInTheDocument();
  });

  it("KPIs de ejemplo con insignia y ocultos con off", () => {
    const vista = pintar();
    const trials = region("Trials activos");
    expect(within(trials).getByText("6")).toBeInTheDocument();
    expect(within(trials).getByText("Datos de ejemplo")).toBeInTheDocument();
    for (const nombre of ["Conversión trial→pago", "Ingresos hoy", "Demos hoy"]) {
      expect(within(region(nombre)).getByText("Datos de ejemplo")).toBeInTheDocument();
    }
    vista.unmount();

    process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS = "off";
    pintar();
    expect(screen.queryByRole("region", { name: "Trials activos" })).not.toBeInTheDocument();
    expect(region("MRR")).toBeInTheDocument();
    // Con `off` no queda ninguna insignia y los bloques reales siguen.
    expect(screen.queryByText("Datos de ejemplo")).not.toBeInTheDocument();
    expect(region("Clientes (Empresas)")).toBeInTheDocument();
    expect(lista()).toBeInTheDocument();
    // Las secciones que son todo ejemplo dicen «Próximamente».
    for (const nombre of ["Actividad en tiempo real", "KPIs de Producto", "Soporte & Experiencia"]) {
      expect(within(region(nombre)).getByText("Próximamente")).toBeInTheDocument();
    }
  });

  it("Exportar del Business Overview baja el Excel de empresas", () => {
    const empresas = [{ id: "e1", name: "Empresa e1", phone: "900000001" }];
    mockHooks.companies = ok(empresas);
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
    expect(mockExportar).toHaveBeenCalledTimes(1);
    expect(mockExportar).toHaveBeenCalledWith({}, { empresas });
  });
});

describe("tendencias y alertas importantes", () => {
  const SEIS: InsightsAlert[] = [SUNAT, MORA, RIESGO, ...["a", "b", "c"].map((id) => ({ ...MORA, id, text: `aviso ${id}` }))];

  it("Alertas importantes: 5 avisos sin enlaces y «Ver todas» al Centro de Acción", () => {
    conInsights({ alerts: SEIS });
    pintar();
    const alertas = region("Alertas importantes");
    expect(within(alertas).getAllByRole("listitem")).toHaveLength(5);
    const enlaces = within(alertas).getAllByRole("link");
    expect(enlaces).toHaveLength(1);
    expect(within(alertas).getByRole("link", { name: "Ver todas (6) →" })).toHaveAttribute("href", "#centro-de-accion");
    expect(within(alertas).getByText("SUNAT: 2 rechazados en 24 h")).toBeInTheDocument();
    expect(within(alertas).queryByText("aviso c")).not.toBeInTheDocument();
  });

  it("Alertas importantes mientras se espera dice «Cargando…», no «nada para atender»", () => {
    mockAvisosPanel.valor = { avisos: [], cargando: true, incompleto: false, esperando: true };
    pintar();
    const alertas = region("Alertas importantes");
    expect(within(alertas).getByText("Cargando…")).toBeInTheDocument();
    expect(within(alertas).queryByText("No hay nada para atender hoy")).not.toBeInTheDocument();
    // Mientras se espera y no hay avisos, sin «(0)»: sería un cero inventado.
    expect(within(alertas).getByRole("link", { name: "Ver todas →" })).toHaveAttribute("href", "#centro-de-accion");
    expect(within(alertas).queryByText(/\(0\)/)).not.toBeInTheDocument();
  });

  it("Alertas importantes con datos que faltan lo dice y no afirma que no hay nada", () => {
    mockAvisosPanel.valor = { avisos: [], cargando: false, incompleto: true, esperando: false };
    const vista = pintar();
    let alertas = region("Alertas importantes");
    expect(within(alertas).getByText(/No se pudieron leer todos los datos/)).toBeInTheDocument();
    expect(within(alertas).queryByText("No hay nada para atender hoy")).not.toBeInTheDocument();
    vista.unmount();

    mockAvisosPanel.valor = { avisos: [MORA], cargando: false, incompleto: true, esperando: false };
    pintar();
    alertas = region("Alertas importantes");
    expect(within(alertas).getByText("2 en mora · S/ 257")).toBeInTheDocument();
    expect(within(alertas).getByText(/No se pudieron leer todos los datos/)).toBeInTheDocument();
  });

  it("Alertas importantes, completa y vacía: recién ahí no hay nada para atender", () => {
    mockAvisosPanel.valor = { avisos: [], cargando: false, incompleto: false, esperando: false };
    pintar();
    const alertas = region("Alertas importantes");
    expect(within(alertas).getByText("No hay nada para atender hoy")).toBeInTheDocument();
    expect(within(alertas).queryByText(/No se pudieron leer/)).not.toBeInTheDocument();
  });

  it("las tendencias de 12 meses traen el MRR y los clientes de hoy", () => {
    pintar();
    expect(within(region("MRR — últimos 12 meses")).getByText("S/ 2,917")).toBeInTheDocument();
    expect(within(region("MRR — últimos 12 meses")).getByRole("img", { name: /MRR al cierre/ })).toBeInTheDocument();
    expect(within(region("Clientes activos — 12 meses")).getByRole("img", { name: /Clientes al cierre/ })).toBeInTheDocument();
  });
});

describe("composición de clientes", () => {
  it("composición: segmentos del servidor, centro = pagan hoy y sin porcentajes", () => {
    mockHooks.overview = ok({
      ...overview,
      months: [...overview.months.slice(0, 3), mes("2026-12", { renewed: 12, newCustomers: 3, returned: 1, closingMrr: 2887, closingCustomers: 19 })],
    });
    conInsights({ alerts: [MORA], filterCounts: conteos({ "en-riesgo": 4 }) });
    pintar();
    const composicion = region("Composición de clientes");
    expect(within(composicion).queryByText(/%/)).not.toBeInTheDocument();
    expect(within(composicion).getByText("19 pagan hoy")).toBeInTheDocument();
    // El centro de la dona son los que pagan hoy (19), no la suma de los segmentos (16): no dice «Total».
    expect(within(composicion).queryByText("Total")).not.toBeInTheDocument();
    expect(within(composicion).getByText("pagan hoy")).toBeInTheDocument();
    const leyenda = within(composicion).getAllByRole("listitem").map((li) => li.textContent);
    expect(leyenda).toEqual(expect.arrayContaining(["Recurrentes12", "Nuevos este mes3", "Reactivados1"]));
    expect(within(composicion).getByText("En riesgo: 4")).toBeInTheDocument();
    expect(within(composicion).getByText(/En trial: 6/)).toBeInTheDocument();
    expect(within(composicion).getByText("Churn de noviembre: 5 clientes · Reactivados en diciembre: 1")).toBeInTheDocument();
  });

  it("ingreso nuevo vs recurrente: montos y NRR del servidor", () => {
    mockHooks.overview = ok({
      ...overview,
      months: [...overview.months.slice(0, 3), mes("2026-12", { openingMrr: 2887, newMrr: 297, returnedMrr: 99, nrr: 0.9581, closingMrr: 3283 })],
    });
    pintar();
    const ingreso = region("Ingreso: nuevo vs recurrente");
    expect(within(ingreso).getByText("S/ 2,887")).toBeInTheDocument();
    expect(within(ingreso).getByText("S/ 297")).toBeInTheDocument();
    expect(within(ingreso).getByText("S/ 99")).toBeInTheDocument();
    expect(within(ingreso).getByText("95.8 %")).toBeInTheDocument();
  });
});

describe("salud de la plataforma", () => {
  it("lista el monitor con su estado y uptime; los servicios que responden salen de la ruta", () => {
    mockHooks.servicios = serviciosOk(["ok", "lento", "caido", "sin-configurar"]);
    pintar();
    const salud = region("Salud de la Plataforma");
    const shopify = within(salud).getByText("Shopify").closest("li") as HTMLElement;
    expect(shopify).toHaveTextContent("Operativo");
    expect(shopify).toHaveTextContent("99.8 %");
    const shalom = within(salud).getByText("Shalom").closest("li") as HTMLElement;
    expect(shalom).toHaveTextContent("Con fallas");
    expect(shalom).toHaveTextContent("—");
    expect(within(salud).getByText("Mercado Pago").closest("li")).toHaveTextContent("Nuevo");
    expect(within(salud).getByText("Agentes IA").closest("li")).toHaveTextContent("Próximamente");
    expect(within(salud).getByText("2 de 3 servicios de Powip responden · 1 sin configurar")).toBeInTheDocument();
  });

  it("sin servicios por configurar no se agrega nada a la línea", () => {
    mockHooks.servicios = serviciosOk(["ok", "lento"]);
    pintar();
    expect(within(region("Salud de la Plataforma")).getByText("2 de 2 servicios de Powip responden")).toBeInTheDocument();
  });

  it("el uptime se lee igual que en Integraciones: con una falla no se ve 100", () => {
    mockHooks.monitor = ok(monitorDe({ canales: seccion([canal({ uptime: { fraccion: 0.9996, medidoDesde: null } })]) }));
    pintar();
    const shopify = within(region("Salud de la Plataforma")).getByText("Shopify").closest("li") as HTMLElement;
    expect(shopify).toHaveTextContent("99.9 %");
    expect(shopify).not.toHaveTextContent("100.0 %");
  });
});

describe("empresas y riesgo", () => {
  const enRiesgo = senales([riesgo("sin-ingreso", "Sin ingresos", "nadie entra hace 20 días"), oportunidad("sunat", "SUNAT", "emite boletas")]);

  it("la tabla trae las primeras 6 empresas con su enlace al perfil", () => {
    conInsights({ alerts: [MORA], rows: ["c1", "c2", "c3", "c4", "c5", "c6", "c7"].map((k) => fila(k)) });
    pintar();
    const empresas = region("Clientes (Empresas)");
    expect(within(empresas).getAllByRole("row")).toHaveLength(7);
    expect(within(empresas).getByRole("link", { name: "Empresa c1" })).toHaveAttribute("href", "/superadmin/clientes/c1");
    expect(within(empresas).queryByText("Empresa c7")).not.toBeInTheDocument();
    expect(within(empresas).getByRole("link", { name: "Ver todos →" })).toHaveAttribute("href", "/superadmin/clientes");
  });

  it("sin filas y con empresas o suscripciones caídas, dice qué no se pudo leer y no «Todavía no hay empresas»", () => {
    conInsights({ alerts: [], rows: [], sources: { ...insights().sources, companies: "ERROR" } });
    pintar();
    const empresas = region("Clientes (Empresas)");
    expect(within(empresas).getByText("No se pudo leer empresas.")).toBeInTheDocument();
    expect(within(empresas).queryByText("Todavía no hay empresas.")).not.toBeInTheDocument();
    fireEvent.click(within(empresas).getByRole("button", { name: "Reintentar" }));
    expect((mockHooks.insights as { refetch: jest.Mock }).refetch).toHaveBeenCalledTimes(1);
  });

  it("sin filas y con las dos fuentes de las filas caídas, las nombra", () => {
    conInsights({ alerts: [], rows: [], sources: { ...insights().sources, subscriptions: "ERROR", companies: "ERROR" } });
    pintar();
    expect(within(region("Clientes (Empresas)")).getByText("No se pudo leer suscripciones y empresas.")).toBeInTheDocument();
  });

  it("si la lectura de clientes falla, la tabla lo dice", () => {
    mockHooks.insights = consultaCaida(500);
    pintar();
    const empresas = region("Clientes (Empresas)");
    expect(within(empresas).getByText("No se pudo leer clientes y suscripciones")).toBeInTheDocument();
    expect(within(empresas).queryByText("Todavía no hay empresas.")).not.toBeInTheDocument();
  });

  it("sin filas y con las fuentes de las filas leídas, recién ahí «Todavía no hay empresas» (otra fuente caída no la cambia)", () => {
    conInsights({ alerts: [], rows: [], sources: { ...insights().sources, usage: "ERROR" } });
    pintar();
    expect(within(region("Clientes (Empresas)")).getByText("Todavía no hay empresas.")).toBeInTheDocument();
  });

  it("Clientes en riesgo enlaza a cada perfil", () => {
    conInsights({ alerts: [MORA], rows: [fila("c1", { client: clienteAdmin("u1", { mrr: 189 }), signals: enRiesgo }), fila("c2")] });
    pintar();
    const seccionRiesgo = region("Clientes en Riesgo");
    expect(within(seccionRiesgo).getByRole("link", { name: "Ver perfil" })).toHaveAttribute("href", "/superadmin/clientes/c1");
    expect(within(seccionRiesgo).getByText("1 de riesgo")).toBeInTheDocument();
    expect(within(seccionRiesgo).getByText("1 oportunidad")).toBeInTheDocument();
    expect(within(seccionRiesgo).queryByText("Empresa c2")).not.toBeInTheDocument();
    expect(within(seccionRiesgo).getByRole("link", { name: "Ver todos →" })).toHaveAttribute("href", "/superadmin/clientes?filtro=en-riesgo");
  });

  it("ningún bloque real lleva la insignia", () => {
    conInsights({ alerts: [MORA], rows: [fila("c1", { signals: enRiesgo })] });
    pintar();
    expect(within(region("Clientes (Empresas)")).queryByText("Datos de ejemplo")).not.toBeInTheDocument();
    expect(within(lista()).queryByText("Datos de ejemplo")).not.toBeInTheDocument();
    expect(within(region("Alertas importantes")).queryByText("Datos de ejemplo")).not.toBeInTheDocument();
    expect(within(region("Cobranza y cierre")).queryByText("Datos de ejemplo")).not.toBeInTheDocument();
    expect(within(region("En riesgo hoy")).queryByText("Datos de ejemplo")).not.toBeInTheDocument();
  });
});

describe("embudo comercial", () => {
  it("embudo con las etapas del CRM y la cola; sin campos que la ruta no manda", () => {
    mockHooks.pipeline = ok(resumenCrm({ states_count: etapasCrm({ nuevo: 4, contactado: 3 }) }));
    mockHooks.activacion = ok(colaActivacion([], { counts: { ACTIVE: 2 }, outOfTime: 0 }));
    pintar();
    const embudo = region("Embudo Comercial");
    const pasos = within(embudo).getAllByRole("listitem").map((li) => li.textContent);
    expect(pasos).toEqual(
      expect.arrayContaining(["Sin abordar4", "Contactado3", "Demo agendada0", "Demo realizada0", "Pendiente de pago0", "En activación0", "Activos2"]),
    );
    expect(within(embudo).getByText("12.5%")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/undefined|NaN/);
  });

  it.each([502, 500])("si el resumen del CRM responde %i lo dice y no dibuja ceros", (status) => {
    const caida = consultaCaida(status);
    mockHooks.pipeline = caida;
    pintar();
    const embudo = region("Embudo Comercial");
    expect(within(embudo).getByText(/No se pudo leer el resumen del CRM/)).toBeInTheDocument();
    expect(within(embudo).queryByText("Sin abordar")).not.toBeInTheDocument();
    expect(within(embudo).queryAllByRole("listitem")).toHaveLength(0);
    expect(within(embudo).queryByText(/Efectividad/)).not.toBeInTheDocument();
    expect(within(embudo).queryByText(/^0%$/)).not.toBeInTheDocument();
    fireEvent.click(within(embudo).getByRole("button", { name: "Reintentar" }));
    expect(caida.refetch).toHaveBeenCalledTimes(1);
  });
});

describe("canales de venta de la red", () => {
  it("canales de la red cuentan el cuestionario", () => {
    mockHooks.companies = ok([
      { id: "e1", onboarding_sales_channels: ["Mercado Libre", "TikTok Live"] },
      { id: "e2", onboarding_sales_channels: ["Mercado Libre"] },
      { id: "e3", onboarding_sales_channels: null },
    ]);
    pintar();
    const donde = region("Dónde venden tus negocios");
    expect(within(donde).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Mercado Libre2", "TikTok Live1"]);
    expect(within(donde).getByText("2 negocios")).toBeInTheDocument();
    const oportunidadProducto = region("Oportunidad de producto");
    expect(within(oportunidadProducto).getByText("2 venden en Mercado Libre")).toBeInTheDocument();
    expect(within(oportunidadProducto).getByText("Integrar Mercado Libre")).toBeInTheDocument();
    expect(within(oportunidadProducto).getByText("Módulo TikTok Live")).toBeInTheDocument();
    expect(within(oportunidadProducto).getByText(/Prioriza la integración de/)).toHaveTextContent(
      "Prioriza la integración de Mercado Libre — es donde más venden (2 negocios).",
    );
  });

  it("si nadie respondió lo dice; si las empresas no llegan, se dice con Reintentar", () => {
    const vista = pintar();
    expect(screen.getByText("Ningún negocio respondió todavía por dónde vende.")).toBeInTheDocument();
    vista.unmount();

    const caida = consultaCaida(500);
    mockHooks.companies = caida;
    pintar();
    const canales = region("Canales de venta de la red");
    expect(within(canales).getByText("No se pudo leer empresas.")).toBeInTheDocument();
    fireEvent.click(within(canales).getByRole("button", { name: "Reintentar" }));
    expect(caida.refetch).toHaveBeenCalledTimes(1);
  });
});

describe("Centro de Acción", () => {
  it("el Centro de Acción tiene el ancla del menú", () => {
    pintar();
    expect(document.getElementById("centro-de-accion")).toBeInTheDocument();
    expect(document.querySelectorAll("#centro-de-accion")).toHaveLength(1);
    expect(document.getElementById("centro-de-accion")).toContainElement(lista());
  });

  it("Centro de Acción: tachar es visual", () => {
    pintar();
    const tachar = within(lista()).getByRole("button", { name: "Marcar como hecha: 2 en mora · S/ 257" });
    expect(tachar).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(tachar);
    expect(tachar).toHaveAttribute("aria-pressed", "true");
    expect(within(lista()).getByRole("link", { name: "Ver: 2 en mora · S/ 257" })).toBeInTheDocument();
    fireEvent.click(tachar);
    expect(tachar).toHaveAttribute("aria-pressed", "false");
  });
});

describe("«Qué atender hoy»", () => {
  it("pinta los avisos del backend en su orden, con su texto y su enlace", () => {
    conInsights({ alerts: [SUNAT, MORA, RIESGO] });
    pintar();
    const items = within(lista()).getAllByRole("listitem");
    expect(items.map((i) => i.textContent?.replace("Ver →", ""))).toEqual([
      "SUNAT: 2 rechazados en 24 h",
      "2 en mora · S/ 257",
      "1 cliente que paga está en riesgo · S/ 99 de MRR",
    ]);
    expect(within(lista()).getByRole("link", { name: "Ver: 2 en mora · S/ 257" })).toHaveAttribute("href", "/superadmin/clientes?filtro=mora");
    expect(within(lista()).getByRole("link", { name: "Ver: 1 cliente que paga está en riesgo · S/ 99 de MRR" })).toHaveAttribute(
      "href",
      "/superadmin/clientes?filtro=en-riesgo",
    );
  });

  it("el punto de color sigue el tono del aviso", () => {
    conInsights({ alerts: [MORA, RIESGO, { ...MORA, id: "registrados", tone: "info", text: "3 registrados sin pagar" }] });
    pintar();
    const puntos = within(lista())
      .getAllByRole("listitem")
      .map((i) => i.querySelector("span[aria-hidden]")?.className ?? "");
    expect(puntos[0]).toContain("bg-pc-bad");
    expect(puntos[1]).toContain("bg-pc-warn");
    expect(puntos[2]).toContain("bg-pc-info");
  });

  it("suma primero «N servicios no responden» (de la ruta del servidor), con su enlace; «lento» no es una caída", () => {
    conInsights({ alerts: [SUNAT, MORA] });
    mockHooks.servicios = serviciosOk(["caido", "ok", "lento", "caido"]);
    pintar();
    const items = within(lista()).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("2 servicios no responden");
    expect(items[1]).toHaveTextContent("SUNAT: 2 rechazados en 24 h");
    expect(within(lista()).getByRole("link", { name: "Ver: 2 servicios no responden" })).toHaveAttribute("href", "/superadmin/integraciones#servicios");
  });

  it("un solo servicio caído va en singular", () => {
    mockHooks.servicios = serviciosOk(["caido"]);
    pintar();
    expect(within(lista()).getByText("1 servicio no responde")).toBeInTheDocument();
  });

  it("sin nada pendiente lo dice", () => {
    conInsights({ alerts: [] });
    pintar();
    expect(within(lista()).getByText("Nada pendiente")).toBeInTheDocument();
    expect(within(lista()).queryByText(/No se pudo leer/)).not.toBeInTheDocument();
  });

  it("mientras insights carga muestra el esqueleto, sin un «cargando» por aviso", () => {
    mockHooks.insights = consultaCargando();
    pintar();
    expect(within(lista()).getByRole("status", { name: "Cargando avisos" })).toBeInTheDocument();
    expect(within(lista()).queryByText("Nada pendiente")).not.toBeInTheDocument();
    // Las tarjetas no esperan a insights.
    expect(region("MRR")).toBeInTheDocument();
  });

  it("los servicios que cargan no frenan los avisos; sin avisos, «Nada pendiente» espera su respuesta", () => {
    mockHooks.servicios = cargando();
    const vista = pintar();
    expect(within(lista()).getByText("2 en mora · S/ 257")).toBeInTheDocument();
    vista.unmount();

    conInsights({ alerts: [] });
    pintar();
    expect(within(lista()).getByRole("status", { name: "Cargando avisos" })).toBeInTheDocument();
    expect(within(lista()).queryByText("Nada pendiente")).not.toBeInTheDocument();
  });

  it("si suscripciones (overview) no responde, solo cae su bloque y los avisos salen", () => {
    mockHooks.overview = consultaCaida(404);
    pintar();
    expect(screen.getByText("No se pudo leer suscripciones")).toBeInTheDocument();
    expect(within(lista()).getByText("2 en mora · S/ 257")).toBeInTheDocument();
  });
});

describe("T5-3: altas fuera de plazo", () => {
  it("con `outOfTime` sale «N altas fuera de plazo» después de los rojos, con enlace a Altas filtrada", () => {
    conInsights({ alerts: [SUNAT, MORA, RIESGO] });
    mockHooks.activacion = ok(colaActivacion([filaActivacion()], { outOfTime: 3 }));
    pintar();
    const items = within(lista()).getAllByRole("listitem");
    expect(items.map((i) => i.textContent?.replace("Ver →", ""))).toEqual([
      "SUNAT: 2 rechazados en 24 h",
      "2 en mora · S/ 257",
      "3 altas fuera de plazo",
      "1 cliente que paga está en riesgo · S/ 99 de MRR",
    ]);
    expect(within(lista()).getByRole("link", { name: "Ver: 3 altas fuera de plazo" })).toHaveAttribute(
      "href",
      "/superadmin/altas?filtro=fuera-de-plazo",
    );
    expect(items[2].querySelector("span[aria-hidden]")?.className).toContain("bg-pc-warn");
  });

  it("una sola va en singular; con 0 no sale", () => {
    mockHooks.activacion = ok(colaActivacion([], { outOfTime: 1 }));
    const vista = pintar();
    expect(within(lista()).getByText("1 alta fuera de plazo")).toBeInTheDocument();
    vista.unmount();
    mockHooks.activacion = ok(colaActivacion([], { outOfTime: 0 }));
    pintar();
    expect(within(lista()).queryByText(/fuera de plazo/)).not.toBeInTheDocument();
  });

  it("si la cola no responde se dice y se reintenta; los demás avisos salen", () => {
    const refetch = jest.fn();
    mockHooks.activacion = { ...consultaCaida(503), refetch };
    pintar();
    expect(within(lista()).getByText("2 en mora · S/ 257")).toBeInTheDocument();
    const nota = within(lista()).getByText(/No se pudo leer la cola de Activación: el aviso de altas fuera de plazo no se muestra/);
    fireEvent.click(within(nota.closest("li") as HTMLElement).getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("sin otros avisos, «Nada pendiente» espera a la cola", () => {
    conInsights({ alerts: [] });
    mockHooks.activacion = cargando();
    pintar();
    expect(within(lista()).getByRole("status", { name: "Cargando avisos" })).toBeInTheDocument();
  });
});

describe("lo que no llegó se dice, y nunca «Nada pendiente»", () => {
  it("si falla la lectura de servicios, los avisos del backend salen y no se inventa uno de servicios", () => {
    const caida = consultaCaida(503);
    mockHooks.servicios = caida;
    pintar();
    expect(within(lista()).getByText("2 en mora · S/ 257")).toBeInTheDocument();
    expect(within(lista()).queryByText(/no responde/)).not.toBeInTheDocument();
    expect(within(lista()).getByText("No se pudo leer servicios de Powip: los avisos que dependen de eso no se muestran.")).toBeInTheDocument();
    fireEvent.click(within(lista()).getByRole("button", { name: "Reintentar" }));
    expect(caida.refetch).toHaveBeenCalledTimes(1);
  });

  it("serviciosCaidoNoDiceNadaPendiente: sin otros avisos dice «Sin avisos con los datos que llegaron»", () => {
    conInsights({ alerts: [] });
    mockHooks.servicios = consultaCaida(503);
    pintar();
    expect(within(lista()).queryByText("Nada pendiente")).not.toBeInTheDocument();
    expect(within(lista()).getByText("Sin avisos con los datos que llegaron")).toBeInTheDocument();
  });

  it("sin permiso para leer los servicios se dice, sin ofrecer reintentar", () => {
    conInsights({ alerts: [] });
    mockHooks.servicios = consultaCaida(403);
    pintar();
    expect(within(lista()).getByText("Tu cuenta no tiene permiso para ver servicios de Powip: los avisos que dependen de eso no se muestran.")).toBeInTheDocument();
    expect(within(lista()).queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    expect(within(lista()).queryByText("Nada pendiente")).not.toBeInTheDocument();
  });

  it("si insights falla, se dice y se puede reintentar; el aviso de servicios sale igual", () => {
    const caida = consultaCaida(500);
    mockHooks.insights = caida;
    mockHooks.servicios = serviciosOk(["caido"]);
    pintar();
    expect(within(lista()).getByText("1 servicio no responde")).toBeInTheDocument();
    expect(within(lista()).getByText("No se pudo leer clientes y suscripciones: los avisos que dependen de eso no se muestran.")).toBeInTheDocument();
    fireEvent.click(within(lista()).getByRole("button", { name: "Reintentar" }));
    expect(caida.refetch).toHaveBeenCalledTimes(1);
  });

  it("sin permiso para insights se dice sin reintentar", () => {
    mockHooks.insights = consultaCaida(403);
    pintar();
    expect(within(lista()).getByText(/Tu cuenta no tiene permiso para ver clientes y suscripciones/)).toBeInTheDocument();
    expect(within(lista()).queryByText("Nada pendiente")).not.toBeInTheDocument();
  });

  it.each([
    ["users", "No se pudo leer usuarios: los avisos que dependen de eso no se muestran.", true],
    ["usage", "No se pudo leer uso: los avisos que dependen de eso no se muestran.", true],
    ["companies", "No se pudo leer empresas: los avisos que dependen de eso no se muestran.", false],
    ["subscriptions", "No se pudo leer suscripciones: los avisos que dependen de eso no se muestran.", false],
    ["sunatProblems", "No se pudo leer problemas de SUNAT: los avisos que dependen de eso no se muestran.", false],
    ["integrations", "No se pudo leer integraciones: los avisos que dependen de eso no se muestran.", false],
    ["sunat", "No se pudo leer comprobantes de SUNAT: el aviso de riesgo cuenta sin esa regla.", false],
  ] as const)("una fuente «%s» en ERROR se dice con lo que se pierde", (fuente, texto, notaRiesgo) => {
    conInsights({ alerts: [RIESGO], sources: { ...insights().sources, [fuente]: "ERROR" } });
    pintar();
    expect(within(lista()).getByText(RIESGO.text)).toBeInTheDocument();
    expect(within(lista()).getByText(texto)).toBeInTheDocument();
    if (notaRiesgo) expect(within(lista()).getByText("El aviso de riesgo cuenta sin esa regla.")).toBeInTheDocument();
    else expect(within(lista()).queryByText("El aviso de riesgo cuenta sin esa regla.")).not.toBeInTheDocument();
  });

  it("«Reintentar» de una fuente en ERROR vuelve a pedir insights", () => {
    conInsights({ alerts: [], sources: { ...insights().sources, usage: "ERROR" } });
    pintar();
    expect(within(lista()).getByText("Sin avisos con los datos que llegaron")).toBeInTheDocument();
    fireEvent.click(within(lista()).getByRole("button", { name: "Reintentar" }));
    expect((mockHooks.insights as { refetch: jest.Mock }).refetch).toHaveBeenCalledTimes(1);
  });

  it("con todo leído no se escribe ninguna nota", () => {
    conInsights({ alerts: [RIESGO] });
    pintar();
    expect(screen.queryByText(/No se pudo leer/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No se pudieron leer/)).not.toBeInTheDocument();
    expect(screen.queryByText(/cuenta sin esa regla/i)).not.toBeInTheDocument();
  });
});

/**
 * Tests: pestaña «Oportunidades» del superadmin (FEAT-37 T4-2) — add-ons de la red, las dos listas de alerta, las
 * oportunidades de venta con «Ofrecer», el Excel `addons_por_negocio` y las alertas proactivas. Desde T5-1 todo llega
 * en `network` y en las filas de `admin/insights`: acá se prueba que se pinta, se pagina y se exporta; cómo se calcula
 * (incluido D5-2, «con add-ons» por dueño) se prueba en ms-subscription. Datos inventados.
 *
 * T6-2b (B3): los cuatro KPI de la red (cada uno con su fuente), el radar de upsell con su Excel, los canales de venta,
 * los couriers del monitor y la segmentación (rubro de ejemplo, plan real).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { FilaCourier, RespuestaMonitor, SeccionMonitor } from "@/lib/server/plataforma";
import { descargarTabla } from "@/lib/superadmin/excel";
import type {
  AdminInsights,
  AdminOffer,
  AdminOverview,
  ClaveAddOn,
  InsightsAddOn,
  InsightsNetwork,
  InsightsNetworkRow,
  InsightsRow,
  PlatformCod,
} from "@/lib/superadmin/types";
import { ofrecerAddOn } from "@/services/superadminActions";
import { OportunidadesView } from "../_components/OportunidadesView";
import {
  addOn,
  addOnsBase,
  clienteAdmin,
  consultaCaida,
  consultaCargando,
  consultaOk,
  conteos,
  fila,
  insights,
  oportunidad,
  RED_VACIA,
  riesgo,
  senales,
  usuario,
} from "./fixtures/insights";

jest.mock("@/lib/superadmin/excel", () => ({ descargarTabla: jest.fn().mockResolvedValue(undefined) }));
jest.mock("@/services/superadminActions", () => ({ ofrecerAddOn: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const mockHooks: Record<string, unknown> = {};
jest.mock("@/hooks/useSuperadminData", () => ({
  useAdminOverview: () => mockHooks.overview,
  useAdminInsights: () => mockHooks.insights,
  useOffers: () => mockHooks.offers,
  useMonitor: () => mockHooks.monitor,
  usePlatformCod: () => mockHooks.cod,
  useSuperadminCompanies: () => mockHooks.companies,
}));

const mockOfrecer = ofrecerAddOn as jest.Mock;
const mockDescargar = descargarTabla as jest.Mock;

const NOW = new Date("2026-12-08T15:00:00Z");

const overview = (addOns = 98) =>
  ({
    mrr: { total: 900, plans: 700, addOns, extraRuc: 0 },
    byPlan: [
      { plan: "Basic", customers: 5, mrr: 495 },
      { plan: "Pro", customers: 3, mrr: 567 },
      { plan: "Scale", customers: 1, mrr: 269 },
    ],
  }) as AdminOverview;

const filaCourier = (over: Partial<FilaCourier> = {}): FilaCourier => ({
  codigo: "shalom",
  nombre: "Shalom",
  emoji: "🚚",
  estado: "OPERATIVO",
  motivosFallas: [],
  tiendas: 7,
  envios: 120,
  entregados: 0.89,
  devoluciones: 0.07,
  ...over,
});
const COURIERS_BASE: SeccionMonitor<FilaCourier> = {
  filas: [
    filaCourier(),
    filaCourier({ codigo: "olva", nombre: "Olva", emoji: "📦", tiendas: 6, entregados: 0.84, devoluciones: 0.09 }),
    filaCourier({ codigo: "indriver", nombre: "Indriver", emoji: "🛵", tiendas: null, entregados: null, devoluciones: null, estado: "PROXIMAMENTE" }),
  ],
  error: false,
  faltan: [],
};
const sinFilas = { filas: [], error: false, faltan: [] };
/** El monitor de integraciones con solo lo que usa Oportunidades: el GMV y los couriers. */
const monitorDe = (over: { gmv?: number | null; couriers?: SeccionMonitor<FilaCourier>; faltan?: string[] } = {}): RespuestaMonitor => ({
  generadoEn: "2026-12-08T14:00:00.000Z",
  monitor: {
    kpis: { integracionesActivas: 3, pedidos: 100, gmv: over.gmv === undefined ? 12500 : over.gmv, ticket: 125, transacciones: 3, comision: 3 },
    // Con ms-ventas caído el monitor responde 200: el GMV llega en null y `canales` nombra el servicio que faltó.
    canales: { filas: [], error: (over.faltan ?? []).length > 0, faltan: over.faltan ?? [] },
    couriers: over.couriers ?? COURIERS_BASE,
    pagos: sinFilas,
    apps: sinFilas,
  },
});
const codDe = (totals: Partial<PlatformCod["totals"]> = {}): PlatformCod => ({
  generatedAt: "2026-12-08T14:00:00Z",
  window: { from: "2026-11-09", to: "2026-12-08", days: 30 },
  thresholds: { windowDays: 30, staleDays: 14, minBalance: 1 },
  totals: { inTransit: 3400, deliveredUnpaid: 900, deliveredUnpaidOver14d: 100, advances: 800, ...totals },
  companies: [],
  couriers: [],
});

/** Las cinco filas del catálogo de una fila, con los cambios dados por clave. */
const conAddOns = (cambios: Partial<Record<ClaveAddOn, Partial<InsightsAddOn>>>): InsightsAddOn[] =>
  addOnsBase().map((a) => (cambios[a.key] ? { ...a, ...cambios[a.key] } : a));

const SIN_USO = { usage: 0 };
const contratado = (usage: number, texto: string, income = 49): Partial<InsightsAddOn> => ({
  status: "CONTRATADO",
  usage,
  usageText: texto,
  monthlyIncome: income,
  notUsed: usage === 0,
  owned: true,
  offerable: false,
});

/**
 * La base: Alfa paga Courier y lo usa; Beta paga Courier sin usarlo y tiene Facturación regalada; Gamma usa Facturación
 * sin tenerla; Delta está en mora (fuera de la red). Lo que el backend mandaría para esa base.
 */
function base(): AdminInsights {
  const empresaQuePaga = (key: string, nombre: string, n: number, addOns: InsightsAddOn[], over: Partial<InsightsRow> = {}) =>
    fila(key, {
      name: nombre,
      owner: usuario(`u${n}`, { companyId: key, phoneNumber: `90000000${n}` }),
      client: clienteAdmin(`u${n}`),
      addOns,
      ...over,
    });
  const rows = [
    empresaQuePaga("c1", "Alfa", 1, conAddOns({
      courier: contratado(12, "12 guías / 30 d"),
      sunat: { ...SIN_USO, usageText: "0 comprobantes / 30 d" },
      marketplace: { ...SIN_USO, usageText: "0 pedidos / 30 d" },
    })),
    empresaQuePaga("c2", "Beta", 2, conAddOns({
      courier: contratado(0, "0 guías / 30 d"),
      sunat: { status: "SIN_COBRAR", usage: 0, usageText: "0 comprobantes / 30 d", monthlyIncome: 0, owned: true, offerable: false },
      marketplace: { ...SIN_USO, usageText: "0 pedidos / 30 d" },
    })),
    empresaQuePaga("c3", "Gamma", 3, conAddOns({
      courier: { ...SIN_USO, usageText: "0 guías / 30 d" },
      sunat: { status: "SIN_COBRAR", usage: 5, usageText: "5 comprobantes / 30 d" },
      marketplace: { ...SIN_USO, usageText: "0 pedidos / 30 d" },
    })),
    empresaQuePaga("c4", "Delta", 4, conAddOns({ courier: contratado(0, "0 guías / 30 d") }), {
      state: "OVERDUE",
      client: clienteAdmin("u4", { state: "OVERDUE" }),
    }),
  ];
  const redFila = (key: ClaveAddOn, over: Partial<InsightsNetworkRow>): InsightsNetworkRow => {
    const a = addOn(key);
    return { key, label: a.label, icon: a.icon, code: a.code, comingSoon: false, customers: 0, pct: 0, usedBy: 0, income: 0, businesses: [], ...over };
  };
  const proximamente = { comingSoon: true, customers: null, pct: null, usedBy: null, income: null };
  const par = (rowKey: string, addOnKey: ClaveAddOn) => ({ rowKey, addOnKey });
  const network: InsightsNetwork = {
    payingOwners: 3,
    payingRowKeys: ["c1", "c2", "c3"],
    withAddOns: 2,
    withAddOnsPct: 2 / 3,
    totalAddOns: 3,
    rows: [
      redFila("courier", { customers: 2, pct: 2 / 3, usedBy: 1, income: 98, businesses: ["Alfa", "Beta"] }),
      redFila("sunat", { customers: 1, pct: 1 / 3, usedBy: 0, income: 0, businesses: ["Beta"] }),
      redFila("marketplace", {}),
      redFila("ia", proximamente),
      redFila("pay", proximamente),
    ],
    pairs: ["c1", "c2", "c3"].flatMap((k) => (["courier", "sunat", "marketplace"] as ClaveAddOn[]).map((a) => par(k, a))),
    unbilled: [par("c2", "sunat"), par("c3", "sunat")],
    notUsed: [par("c2", "courier")],
    usageUnknown: false,
    usageUnknownAmongOwners: false,
    opportunities: [
      { ...par("c3", "courier"), mrr: 49 },
      { ...par("c1", "sunat"), mrr: 39 },
      { ...par("c3", "sunat"), mrr: 39 },
      { ...par("c1", "marketplace"), mrr: 29 },
      { ...par("c2", "marketplace"), mrr: 29 },
      { ...par("c3", "marketplace"), mrr: 29 },
    ],
    potentialMrr: 214,
    proactive: { rowKeys: [], missingData: false },
  };
  return insights({ rows, network });
}

let data: AdminInsights;
const publicar = () => {
  mockHooks.insights = consultaOk(data);
};
const conRed = (cambio: Partial<InsightsNetwork>) => {
  data = { ...data, network: { ...data.network, ...cambio } };
  publicar();
};

const oferta = (over: Partial<AdminOffer> = {}): AdminOffer => ({
  id: "o1",
  userId: "u3",
  companyId: "c3",
  addOnCode: "courier",
  channel: "WHATSAPP",
  discount: "NONE",
  message: "Hola",
  responsible: null,
  createdAt: "2026-12-05T15:00:00Z",
  createdBy: "admin1",
  ...over,
});

let uuids = 0;
beforeAll(() => {
  // jsdom no trae randomUUID; el navegador sí.
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, "0")}`,
  });
});

const original = process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS;

beforeEach(() => {
  mockOfrecer.mockReset().mockResolvedValue({ id: "o1" });
  mockDescargar.mockClear();
  data = base();
  publicar();
  mockHooks.overview = consultaOk(overview());
  mockHooks.offers = consultaOk([]);
  mockHooks.monitor = consultaOk(monitorDe());
  mockHooks.cod = consultaOk(codDe());
  mockHooks.companies = consultaOk([]);
  delete process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS;
});
afterEach(() => {
  if (original === undefined) delete process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS;
  else process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS = original;
});

const pintar = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <OportunidadesView now={NOW} />
      </TooltipProvider>
    </QueryClientProvider>,
  );

const kpi = (nombre: string) => within(screen.getByRole("region", { name: nombre }));
const region = (nombre: string) => within(screen.getByRole("region", { name: nombre }));
const tablaRed = () => screen.getByRole("table", { name: "Add-ons de la red" });
const tablaOportunidades = () => screen.getByRole("table", { name: "Oportunidades de add-ons" });
const celdas = (f: HTMLElement) =>
  within(f)
    .getAllByRole("cell")
    .map((c) => c.textContent);
const filaDeRed = (addOn: string) => within(tablaRed()).getByText(addOn).closest("tr") as HTMLElement;
const lista = (titulo: string) => within(screen.getByRole("region", { name: titulo }));
const filasDeOportunidades = () =>
  within(tablaOportunidades())
    .getAllByRole("row")
    .slice(1)
    .map((r) => celdas(r));

describe("add-ons de la red", () => {
  it("los KPI pintan la red del backend: con add-ons sobre dueños que pagan, ingreso del resumen y sin cobrar", () => {
    pintar();
    expect(screen.getByRole("heading", { name: "Add-ons de la red" })).toBeInTheDocument();
    const clientes = kpi("Clientes con add-ons");
    expect(clientes.getByText("2/3")).toBeInTheDocument();
    expect(clientes.getByText("67% de los que pagan · 3 add-ons en total")).toBeInTheDocument();
    const ingreso = kpi("Ingreso de add-ons");
    expect(ingreso.getByText("S/ 98")).toBeInTheDocument();
    expect(ingreso.getByText("por mes")).toBeInTheDocument();
    const sinCobrar = kpi("Add-ons sin cobrar");
    expect(sinCobrar.getByText("2")).toBeInTheDocument();
    expect(sinCobrar.getByText("los tiene o los usa y no se cobran")).toBeInTheDocument();
  });

  it("«con add-ons» usa los dueños que manda el backend (D5-2), no las filas que pagan", () => {
    conRed({ payingOwners: 2, withAddOns: 1, withAddOnsPct: 0.5 });
    pintar();
    expect(kpi("Clientes con add-ons").getByText("1/2")).toBeInTheDocument();
    expect(kpi("Clientes con add-ons").getByText("50% de los que pagan · 3 add-ons en total")).toBeInTheDocument();
  });

  it("el ingreso de add-ons es el del resumen, no una suma propia", () => {
    mockHooks.overview = consultaOk(overview(1234));
    pintar();
    expect(kpi("Ingreso de add-ons").getByText("S/ 1,234")).toBeInTheDocument();
  });

  it("un solo add-on en total no dice «1 add-ons»", () => {
    conRed({ payingOwners: 1, withAddOns: 1, withAddOnsPct: 1, totalAddOns: 1 });
    pintar();
    expect(kpi("Clientes con add-ons").getByText("100% de los que pagan · 1 add-on en total")).toBeInTheDocument();
  });

  it("sin clientes que pagan no hay porcentajes inventados", () => {
    // Sin nadie que pague, el porcentaje de cada add-on llega en null.
    const rows = data.network.rows.map((r) => ({ ...r, pct: null, customers: r.comingSoon ? null : 0, businesses: [] }));
    data = insights({ rows: [], network: { ...RED_VACIA, rows } });
    publicar();
    pintar();
    expect(kpi("Clientes con add-ons").getByText("0/0")).toBeInTheDocument();
    expect(kpi("Clientes con add-ons").getByText("— de los que pagan · 0 add-ons en total")).toBeInTheDocument();
    expect(celdas(filaDeRed("Courier (Shalom/Olva)")).slice(1, 3)).toEqual(["0", "—"]);
  });

  it("la tabla pinta cada fila de la red en el orden en que llega", () => {
    pintar();
    expect(within(tablaRed()).getAllByRole("columnheader").map((c) => c.textContent)).toEqual([
      "Add-on",
      "Clientes",
      "% de los que pagan",
      "Lo usan",
      "Ingreso por mes",
      "Negocios",
    ]);
    const nombres = within(tablaRed())
      .getAllByRole("row")
      .slice(1)
      .map((r) => within(r).getAllByRole("cell")[0].textContent);
    expect(nombres).toEqual([
      expect.stringContaining("Courier (Shalom/Olva)"),
      expect.stringContaining("Facturación Electrónica"),
      expect.stringContaining("Marketplace"),
      expect.stringContaining("Agentes IA"),
      expect.stringContaining("POWIP Payment"),
    ]);
    expect(celdas(filaDeRed("Courier (Shalom/Olva)")).slice(1)).toEqual(["2", "67%", "1", "S/ 98", "Alfa, Beta"]);
    expect(filaDeRed("Courier (Shalom/Olva)").querySelector("[title]")).toBeNull();
    expect(celdas(filaDeRed("Facturación Electrónica")).slice(1)).toEqual(["1", "33%", "0", "S/ 0", "Beta"]);
    expect(celdas(filaDeRed("Marketplace")).slice(1)).toEqual(["0", "0%", "0", "S/ 0", "—"]);
  });

  it("«Próximamente» con todo en «—», y un uso que no se puede medir es «—», no un 0", () => {
    conRed({ rows: data.network.rows.map((r) => (r.key === "courier" ? { ...r, usedBy: null } : r)) });
    pintar();
    for (const nombre of ["Agentes IA", "POWIP Payment"]) {
      const f = filaDeRed(nombre);
      expect(within(f).getByText("Próximamente")).toBeInTheDocument();
      expect(celdas(f).slice(1)).toEqual(["—", "—", "—", "—", "—"]);
    }
    expect(celdas(filaDeRed("Courier (Shalom/Olva)"))[3]).toBe("—");
  });

  it("la columna Negocios corta con «…» y deja la lista completa en el título", () => {
    conRed({
      rows: data.network.rows.map((r) => (r.key === "courier" ? { ...r, businesses: ["Neg 1", "Neg 2", "Neg 3", "Neg 4", "Neg 5"] } : r)),
    });
    pintar();
    const negocios = within(filaDeRed("Courier (Shalom/Olva)")).getAllByRole("cell")[5];
    expect(negocios).toHaveTextContent("Neg 1, Neg 2, Neg 3…");
    expect(within(negocios).getByTitle("Neg 1, Neg 2, Neg 3, Neg 4, Neg 5")).toBeInTheDocument();
  });

  it("las dos listas salen de `unbilled` y `notUsed`, con el nombre de la fila y del add-on y el enlace a la ficha", () => {
    pintar();
    const sinCobrar = lista("Tiene add-on y no lo cobrás");
    expect(sinCobrar.getAllByRole("link").map((l) => l.textContent)).toEqual([
      "Beta · Facturación Electrónica",
      "Gamma · Facturación Electrónica",
    ]);
    expect(sinCobrar.getByRole("link", { name: "Beta · Facturación Electrónica" })).toHaveAttribute("href", "/superadmin/clientes/c2");
    const noUsa = lista("Paga y no lo usa");
    expect(noUsa.getAllByRole("link").map((l) => l.textContent)).toEqual(["Beta · Courier (Shalom/Olva)"]);
    expect(noUsa.getByRole("link")).toHaveAttribute("href", "/superadmin/clientes/c2");
  });

  it("el enlace a la ficha lleva la clave codificada (un cliente sin empresa es «user:…»)", () => {
    data = {
      ...data,
      rows: [...data.rows, fila("user:u99", { name: "Sin Empresa", addOns: conAddOns({ sunat: { status: "SIN_COBRAR", owned: true, monthlyIncome: 0 } }) })],
    };
    conRed({ unbilled: [{ rowKey: "user:u99", addOnKey: "sunat" }] });
    pintar();
    expect(lista("Tiene add-on y no lo cobrás").getByRole("link", { name: "Sin Empresa · Facturación Electrónica" })).toHaveAttribute(
      "href",
      "/superadmin/clientes/user%3Au99",
    );
  });

  it("las listas vacías dicen que está todo bien", () => {
    conRed({ unbilled: [], notUsed: [] });
    pintar();
    expect(lista("Tiene add-on y no lo cobrás").getByText("Todo cobrado ✓")).toBeInTheDocument();
    expect(lista("Paga y no lo usa").getByText("Todos los add-ons se usan ✓")).toBeInTheDocument();
    expect(screen.queryByText(/Sin datos de uso/)).not.toBeInTheDocument();
  });

  it("sin el uso de algunos negocios no afirma «todo bien» y lo dice", () => {
    conRed({ unbilled: [], notUsed: [], usageUnknown: true, usageUnknownAmongOwners: true });
    pintar();
    expect(screen.getByText("Sin datos de uso de algunos negocios: pueden faltar casos en estas dos listas.")).toBeInTheDocument();
    expect(lista("Tiene add-on y no lo cobrás").getByText("Sin datos de uso para saberlo")).toBeInTheDocument();
    expect(lista("Paga y no lo usa").getByText("Sin datos de uso para saberlo")).toBeInTheDocument();
  });

  it("si el uso que falta no es de nadie que tenga el add-on, «Paga y no lo usa» sí puede decir que todo se usa", () => {
    conRed({ unbilled: [], notUsed: [], usageUnknown: true, usageUnknownAmongOwners: false });
    pintar();
    expect(lista("Paga y no lo usa").getByText("Todos los add-ons se usan ✓")).toBeInTheDocument();
    expect(lista("Tiene add-on y no lo cobrás").getByText("Sin datos de uso para saberlo")).toBeInTheDocument();
  });
});

describe("oportunidades de add-ons", () => {
  it("lista las oportunidades del backend en su orden, con el MRR potencial arriba", () => {
    pintar();
    expect(screen.getByText("Negocios que todavía no tienen cada add-on · +S/ 214 MRR potencial")).toBeInTheDocument();
    expect(within(tablaOportunidades()).getAllByRole("columnheader").map((c) => c.textContent)).toEqual([
      "Empresa",
      "Add-on a vender",
      "+MRR",
      "Acción",
    ]);
    expect(filasDeOportunidades()).toEqual([
      ["Gamma", "Courier (Shalom/Olva)", "S/ 49", "Ofrecer"],
      ["Alfa", "Facturación Electrónica", "S/ 39", "Ofrecer"],
      ["Gamma", "Facturación Electrónica", "S/ 39", "Ofrecer"],
      ["Alfa", "Marketplace", "S/ 29", "Ofrecer"],
      ["Beta", "Marketplace", "S/ 29", "Ofrecer"],
      ["Gamma", "Marketplace", "S/ 29", "Ofrecer"],
    ]);
    expect(screen.queryByRole("button", { name: /Siguiente/ })).not.toBeInTheDocument();
  });

  it("se pagina de a 10", () => {
    const filas = ["n1", "n2", "n3", "n4"].map((k, i) => fila(k, { name: `Neg ${i + 1}` }));
    data = {
      ...data,
      rows: filas,
      network: {
        ...data.network,
        opportunities: (["courier", "sunat", "marketplace"] as ClaveAddOn[]).flatMap((a, j) =>
          filas.map((f) => ({ rowKey: f.key, addOnKey: a, mrr: [49, 39, 29][j] })),
        ),
        potentialMrr: 468,
      },
    };
    publicar();
    pintar();
    expect(screen.getByText("Negocios que todavía no tienen cada add-on · +S/ 468 MRR potencial")).toBeInTheDocument();
    expect(filasDeOportunidades()).toHaveLength(10);
    expect(screen.getByText("Mostrando 1 - 10 de 12 oportunidades")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
    expect(filasDeOportunidades()).toEqual([
      ["Neg 3", "Marketplace", "S/ 29", "Ofrecer"],
      ["Neg 4", "Marketplace", "S/ 29", "Ofrecer"],
    ]);
  });

  it("sin oportunidades lo dice", () => {
    conRed({ opportunities: [], potentialMrr: 0 });
    pintar();
    expect(screen.getByText("Negocios que todavía no tienen cada add-on · +S/ 0 MRR potencial")).toBeInTheDocument();
    expect(screen.getByText("Todos los clientes que pagan ya tienen los add-ons a la venta")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Oportunidades de add-ons" })).not.toBeInTheDocument();
  });

  it("ofrecidoHaceNDias", () => {
    mockHooks.offers = consultaOk([
      oferta({ id: "vieja", createdAt: "2026-12-01T15:00:00Z" }),
      // La más nueva manda: hace 3 días.
      oferta({ id: "nueva", createdAt: "2026-12-05T15:00:00Z", channel: "CALL" }),
      // De otro dueño o de otro add-on no cuentan para Gamma · Courier.
      oferta({ id: "ajena", userId: "u1", companyId: "c1", createdAt: "2026-12-07T15:00:00Z" }),
      oferta({ id: "otro", addOnCode: "SUNAT", createdAt: "2026-12-08T09:00:00Z", channel: "EMAIL" }),
    ]);
    pintar();
    const filaDe = (empresa: string, addOn: string) =>
      within(
        within(tablaOportunidades())
          .getAllByRole("row")
          .find((r) => {
            const c = within(r).queryAllByRole("cell");
            return c[0]?.textContent === empresa && c[1]?.textContent === addOn;
          }) as HTMLElement,
      );
    const courierDeGamma = filaDe("Gamma", "Courier (Shalom/Olva)");
    expect(courierDeGamma.getByText("ofrecido hace 3 días")).toBeInTheDocument();
    expect(courierDeGamma.getByRole("button", { name: "Ofrecer de nuevo Courier (Shalom/Olva) a Gamma" })).toHaveTextContent("Ofrecer de nuevo");
    expect(filaDe("Gamma", "Facturación Electrónica").getByText("ofrecido hace 6 h")).toBeInTheDocument();
    expect(filaDe("Alfa", "Marketplace").queryByText(/ofrecido/)).not.toBeInTheDocument();
    expect(filaDe("Alfa", "Marketplace").getByRole("button", { name: "Ofrecer Marketplace a Alfa" })).toBeInTheDocument();
  });

  it("si las ofertas no cargan, la tabla sigue con su botón «Ofrecer»", () => {
    mockHooks.offers = consultaCaida(500);
    pintar();
    expect(screen.queryByText(/ofrecido hace/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Ofrecer / })).toHaveLength(6);
  });

  it("una fila sin dueño no tiene botón «Ofrecer»", () => {
    data = { ...data, rows: data.rows.map((r) => (r.key === "c3" ? { ...r, ownerId: null } : r)) };
    publicar();
    pintar();
    expect(screen.queryByRole("button", { name: /a Gamma$/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Ofrecer / })).toHaveLength(3);
  });

  it("ofrecerAbreElDialogoYRegistra", async () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Ofrecer Courier (Shalom/Olva) a Gamma" }));
    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).getByText("Ofrecer: Courier (Shalom/Olva)")).toBeInTheDocument();
    expect(within(dialogo).getByText("A: Gamma · Oportunidad: Courier (Shalom/Olva)")).toBeInTheDocument();

    fireEvent.click(within(dialogo).getByRole("button", { name: "Registrar oferta" }));
    await waitFor(() => expect(mockOfrecer).toHaveBeenCalledTimes(1));
    expect(mockOfrecer).toHaveBeenCalledWith("u3", expect.objectContaining({ companyId: "c3", addOnCode: "courier", channel: "WHATSAPP" }));
    expect(await within(dialogo).findByRole("link", { name: "Abrir WhatsApp" })).toHaveAttribute(
      "href",
      expect.stringContaining("https://wa.me/51900000003?text="),
    );

    fireEvent.click(within(dialogo).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("Excel", () => {
  // Desde T6-2b hay dos «Exportar»: el de «Add-ons de la red» y el del radar. Este es el de los add-ons.
  const exportar = () => fireEvent.click(region("Add-ons de la red").getByRole("button", { name: "Exportar" }));

  it("una fila por par del backend, con lo que tiene, si se cobra y si lo usa", () => {
    pintar();
    exportar();
    expect(mockDescargar).toHaveBeenCalledTimes(1);
    const args = mockDescargar.mock.calls[0][0];
    expect(args.titulo).toBe("addons_por_negocio");
    expect(args.filtros).toEqual([["Clientes", "Los que pagan"]]);
    expect(args.columnas.map((c: { header: string }) => c.header)).toEqual([
      "Empresa",
      "Add-on",
      "Contratado",
      "Cobro",
      "Lo usa",
      "Uso real",
      "Ingreso por mes",
    ]);
    const claves = args.columnas.map((c: { key: string }) => c.key);
    const comoLista = (f: Record<string, unknown>) => claves.map((k: string) => f[k]);
    expect(args.filas).toHaveLength(9);
    const [alfaCourier, alfaSunat, , betaCourier, betaSunat, , gammaCourier, gammaSunat] = args.filas.map(comoLista);
    expect(alfaCourier).toEqual(["Alfa", "Courier (Shalom/Olva)", "Sí", "Cobrado", "Sí", "12 guías / 30 d", 49]);
    expect(alfaSunat).toEqual(["Alfa", "Facturación Electrónica", "No", "—", "No", "0 comprobantes / 30 d", null]);
    expect(betaCourier).toEqual(["Beta", "Courier (Shalom/Olva)", "Sí", "Cobrado", "No", "0 guías / 30 d", 49]);
    expect(betaSunat).toEqual(["Beta", "Facturación Electrónica", "Sí", "Sin cobrar", "No", "0 comprobantes / 30 d", 0]);
    expect(gammaCourier).toEqual(["Gamma", "Courier (Shalom/Olva)", "No", "—", "No", "0 guías / 30 d", null]);
    expect(gammaSunat).toEqual(["Gamma", "Facturación Electrónica", "No", "Sin cobrar", "Sí", "5 comprobantes / 30 d", null]);
  });

  it("un uso que no se pudo medir va como «—», ni «Sí» ni «No»", () => {
    data = {
      ...data,
      rows: data.rows.map((r) =>
        r.key === "c1" ? { ...r, addOns: conAddOns({ courier: { ...contratado(0, "—"), usage: null, notUsed: false, usageUnknown: true } }) } : r,
      ),
    };
    publicar();
    pintar();
    exportar();
    const { filas, columnas } = mockDescargar.mock.calls[0][0];
    const claves = columnas.map((c: { key: string }) => c.key);
    expect(filas[0][claves[3]]).toBe("Cobrado");
    expect(filas[0][claves[4]]).toBe("—");
    expect(filas[0][claves[5]]).toBe("—");
  });

  it("el botón «Exportar» no se puede usar sin pares", () => {
    conRed({ pairs: [] });
    pintar();
    expect(region("Add-ons de la red").getByRole("button", { name: "Exportar" })).toBeDisabled();
  });
});

describe("carga y fallas", () => {
  it("mientras insights o el resumen cargan muestra el esqueleto", () => {
    mockHooks.insights = consultaCargando();
    const vista = pintar();
    expect(screen.getByRole("status", { name: "Cargando oportunidades" })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Add-ons de la red" })).not.toBeInTheDocument();
    vista.unmount();

    publicar();
    mockHooks.overview = consultaCargando();
    pintar();
    expect(screen.getByRole("status", { name: "Cargando oportunidades" })).toBeInTheDocument();
  });

  it("si falla insights lo dice y deja reintentar", () => {
    const caida = consultaCaida(500);
    mockHooks.insights = caida;
    pintar();
    expect(screen.getByText("No se pudo leer los add-ons de la red")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(caida.refetch).toHaveBeenCalled();
  });

  it("sin permiso para el resumen lo dice", () => {
    mockHooks.overview = consultaCaida(403);
    pintar();
    expect(screen.getByText("Tu cuenta no tiene permiso para ver las suscripciones")).toBeInTheDocument();
  });

  it("una fuente en ERROR que alimenta la pestaña se dice con lo que se pierde, y «Reintentar» vuelve a pedir insights", () => {
    data = { ...data, sources: { ...data.sources, usage: "ERROR", integrations: "ERROR" } };
    publicar();
    pintar();
    expect(screen.getByText("No se pudo leer uso: el uso de Courier y Marketplace dice «—».")).toBeInTheDocument();
    // Integraciones no alimenta esta pestaña: no se anuncia.
    expect(screen.queryByText(/integraciones/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect((mockHooks.insights as { refetch: jest.Mock }).refetch).toHaveBeenCalledTimes(1);
  });

  it("con todo OK no se escribe ninguna nota de fuentes", () => {
    pintar();
    expect(screen.queryByText(/No se pudo leer/)).not.toBeInTheDocument();
  });
});

describe("alertas proactivas (plan 13 R1)", () => {
  const tablaAlertas = () => screen.getByRole("table", { name: "Alertas proactivas" });
  const filasDeAlertas = () =>
    within(tablaAlertas())
      .getAllByRole("row")
      .slice(1)
      .map((r) => celdas(r));
  const conAlertas = () => {
    const señales: Record<string, ReturnType<typeof senales>> = {
      c2: senales([
        riesgo("sin-ingresos", "Nadie de la empresa entró en 14 días", "nadie entró en 68 días"),
        riesgo("addon-sin-uso", "Paga un add-on que no usa", "paga Courier (Shalom/Olva) y no lo usó en 30 días"),
        oportunidad("addon-sin-cobrar", "Add-on sin cobrar", "tiene Facturación Electrónica sin cobrar", "ofrecer Facturación Electrónica"),
      ]),
      c3: senales([oportunidad("addon-sin-cobrar", "Add-on sin cobrar", "usa Facturación Electrónica sin pagarlo")]),
      c1: senales([riesgo("sin-ingresos", "Nadie de la empresa entró en 14 días", "nadie entró en 68 días")]),
    };
    data = { ...data, rows: data.rows.map((r) => (señales[r.key] ? { ...r, signals: señales[r.key] } : r)) };
    conRed({ proactive: { rowKeys: ["c2", "c3", "c1"], missingData: false } });
  };

  it("lista las filas de `proactive` en su orden, con lo que dispara cada señal y el enlace a la ficha", () => {
    conAlertas();
    pintar();
    expect(screen.getByRole("heading", { name: "Alertas proactivas" })).toBeInTheDocument();
    expect(filasDeAlertas()).toEqual([
      [
        "Beta",
        "nadie entró en 68 días · paga Courier (Shalom/Olva) y no lo usó en 30 días",
        "tiene Facturación Electrónica sin cobrar · ofrecer Facturación Electrónica",
      ],
      ["Gamma", "—", "usa Facturación Electrónica sin pagarlo"],
      ["Alfa", "nadie entró en 68 días", "—"],
    ]);
    expect(within(tablaAlertas()).getByRole("link", { name: "Gamma" })).toHaveAttribute("href", "/superadmin/clientes/c3");
  });

  it("sin ningún cliente con señales lo dice, sin «Cargando señales…»", () => {
    pintar();
    expect(screen.getByText("Ningún cliente con señales por ahora")).toBeInTheDocument();
    expect(screen.queryByText("Cargando señales…")).not.toBeInTheDocument();
    expect(screen.queryByText(/pueden faltar alertas/)).not.toBeInTheDocument();
  });

  it("si al backend le faltó una fuente de las señales, avisa que pueden faltar alertas", () => {
    conAlertas();
    conRed({ proactive: { rowKeys: ["c2"], missingData: true } });
    pintar();
    expect(filasDeAlertas()).toHaveLength(1);
    expect(screen.getByText("Sin datos de algunas fuentes (usuarios, uso, SUNAT, add-ons o precios): pueden faltar alertas.")).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------------------------------------------
// T6-2b (B3): lo que el mockup suma a Oportunidades
// ---------------------------------------------------------------------------------------------------------------

describe("KPI de la red (T6-2b)", () => {
  it("KPIs reales de cuatro fuentes; si una falla, solo esa dice el error", () => {
    data = { ...data, filterCounts: conteos({ "en-riesgo": 5 }) };
    publicar();
    const vista = pintar();
    const mrr = kpi("MRR en oportunidades");
    expect(mrr.getByText("S/ 214")).toBeInTheDocument();
    expect(mrr.getByText("6 upsells")).toBeInTheDocument();
    const gmv = kpi("GMV total de la red");
    expect(gmv.getByText("S/ 12,500")).toBeInTheDocument();
    const cod = kpi("COD en tránsito");
    expect(cod.getByText("S/ 3,400")).toBeInTheDocument();
    expect(cod.getByText("adelantos S/ 800")).toBeInTheDocument();
    expect(kpi("Empresas en riesgo").getByText("5")).toBeInTheDocument();
    expect(screen.queryByText(/No se pudo leer/)).not.toBeInTheDocument();
    vista.unmount();

    // Cae el monitor: solo el GMV dice «—» y el aviso; los otros tres siguen con su número.
    const monitorCaido = consultaCaida(500);
    mockHooks.monitor = monitorCaido;
    pintar();
    expect(kpi("GMV total de la red").getByText("—")).toBeInTheDocument();
    expect(kpi("GMV total de la red").queryByText(/S\/ /)).not.toBeInTheDocument();
    const aviso = screen.getByText("No se pudo leer el GMV de la red.");
    fireEvent.click(within(aviso.closest('[role="alert"]') as HTMLElement).getByRole("button", { name: "Reintentar" }));
    expect(monitorCaido.refetch).toHaveBeenCalledTimes(1);
    expect(kpi("MRR en oportunidades").getByText("S/ 214")).toBeInTheDocument();
    expect(kpi("COD en tránsito").getByText("S/ 3,400")).toBeInTheDocument();
    expect(kpi("Empresas en riesgo").getByText("5")).toBeInTheDocument();
    expect(screen.queryByText("No se pudo leer el COD en tránsito.")).not.toBeInTheDocument();
    cleanup();

    // Cae el COD: solo esa dice «—» (nunca un 0), y el GMV sigue.
    mockHooks.monitor = consultaOk(monitorDe());
    mockHooks.cod = consultaCaida(500);
    pintar();
    expect(kpi("COD en tránsito").getByText("—")).toBeInTheDocument();
    expect(kpi("COD en tránsito").queryByText(/adelantos/)).not.toBeInTheDocument();
    expect(screen.getByText("No se pudo leer el COD en tránsito.")).toBeInTheDocument();
    expect(screen.queryByText("No se pudo leer el GMV de la red.")).not.toBeInTheDocument();
    expect(kpi("GMV total de la red").getByText("S/ 12,500")).toBeInTheDocument();
    expect(kpi("MRR en oportunidades").getByText("S/ 214")).toBeInTheDocument();
  });

  it("sin permiso para una fuente lo dice, sin botón para reintentar", () => {
    mockHooks.cod = consultaCaida(403);
    pintar();
    expect(screen.getByText("Tu cuenta no tiene permiso para ver el COD en tránsito.")).toBeInTheDocument();
    expect(kpi("COD en tránsito").getByText("—")).toBeInTheDocument();
    expect(kpi("GMV total de la red").getByText("S/ 12,500")).toBeInTheDocument();
  });

  it("un GMV que el monitor no pudo armar es «—», no S/ 0, y el aviso está junto a los KPI", () => {
    // ms-ventas caído: el monitor responde 200 con el GMV en null y `canales.faltan` dice quién no contestó.
    const monitor = consultaOk(monitorDe({ gmv: null, faltan: ["ms-ventas"] }));
    mockHooks.monitor = monitor;
    pintar();
    expect(kpi("GMV total de la red").getByText("—")).toBeInTheDocument();
    expect(kpi("GMV total de la red").queryByText(/S\/ /)).not.toBeInTheDocument();
    const aviso = screen.getByText("No se pudo leer el GMV de la red: no respondió ms-ventas.");
    // Está al lado de los KPI (no solo más abajo, en Couriers): sale antes de «Alertas proactivas».
    const alertas = screen.getByRole("region", { name: "Alertas proactivas" });
    expect(aviso.compareDocumentPosition(alertas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(within(aviso.closest('[role="alert"]') as HTMLElement).getByRole("button", { name: "Reintentar" }));
    expect(monitor.refetch).toHaveBeenCalledTimes(1);
    // Los otros tres KPI siguen con su número y no dicen nada de más.
    expect(kpi("MRR en oportunidades").getByText("S/ 214")).toBeInTheDocument();
    expect(kpi("COD en tránsito").getByText("S/ 3,400")).toBeInTheDocument();
    expect(screen.queryByText("No se pudo leer el COD en tránsito.")).not.toBeInTheDocument();
  });

  it("si el GMV llega en null y el monitor no nombra ningún servicio, el aviso sigue sin inventar uno", () => {
    mockHooks.monitor = consultaOk(monitorDe({ gmv: null }));
    pintar();
    expect(screen.getByText("No se pudo leer el GMV de la red.")).toBeInTheDocument();
    expect(kpi("GMV total de la red").getByText("—")).toBeInTheDocument();
  });

  it("con GMV, ni el monitor completo ni el aviso del GMV aparecen", () => {
    pintar();
    expect(screen.queryByText(/No se pudo leer el GMV/)).not.toBeInTheDocument();
  });

  it("la definición del COD dice la ventana que mandó «COD de la red», no un número escrito", async () => {
    mockHooks.cod = consultaOk({ ...codDe(), window: { from: "2026-11-24", to: "2026-12-08", days: 14 } });
    pintar();
    fireEvent.focus(within(screen.getByRole("region", { name: "COD en tránsito" })).getByRole("button", { name: "Qué significa COD en tránsito" }));
    const texto = (await screen.findByRole("tooltip")).textContent ?? "";
    expect(texto).toContain("en los pedidos de los últimos 14 días de toda la red");
    expect(texto).not.toContain("30 días");
  });

  it("mientras llega una fuente solo su KPI carga", () => {
    mockHooks.monitor = consultaCargando();
    mockHooks.cod = consultaCargando();
    pintar();
    expect(screen.getByRole("status", { name: "Cargando GMV total de la red" })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Cargando COD en tránsito" })).toBeInTheDocument();
    expect(kpi("MRR en oportunidades").getByText("S/ 214")).toBeInTheDocument();
    expect(kpi("Empresas en riesgo").getByText("0")).toBeInTheDocument();
  });

  it("un solo upsell no dice «1 upsells», y un conteo de riesgo que no llegó es «—»", () => {
    data = {
      ...data,
      filterCounts: conteos({ "en-riesgo": null }),
      network: { ...data.network, opportunities: [data.network.opportunities[0]] },
    };
    publicar();
    pintar();
    expect(kpi("MRR en oportunidades").getByText("1 upsell")).toBeInTheDocument();
    expect(kpi("Empresas en riesgo").getByText("—")).toBeInTheDocument();
  });
});

describe("Radar de Upsell (T6-2b)", () => {
  const radar = () => region("Radar de Upsell — toda la red");
  const exportarRadar = () => fireEvent.click(radar().getByRole("button", { name: "Exportar" }));

  it("es la tabla de oportunidades de hoy, con su MRR potencial y el botón «Ofrecer»", () => {
    pintar();
    expect(radar().getByText("Negocios que todavía no tienen cada add-on · +S/ 214 MRR potencial")).toBeInTheDocument();
    expect(within(radar().getByRole("table", { name: "Oportunidades de add-ons" })).getAllByRole("row")).toHaveLength(7);
    expect(radar().getAllByRole("button", { name: /^Ofrecer / })).toHaveLength(6);
    expect(radar().queryByText("Datos de ejemplo")).not.toBeInTheDocument();
  });

  it("el radar exporta lo que muestra", () => {
    pintar();
    exportarRadar();
    expect(mockDescargar).toHaveBeenCalledTimes(1);
    const args = mockDescargar.mock.calls[0][0];
    expect(args.titulo).toBe("oportunidades_upsell");
    expect(args.columnas.map((c: { header: string }) => c.header)).toEqual(["Empresa", "Add-on", "+MRR"]);
    const claves = args.columnas.map((c: { key: string }) => c.key);
    const comoLista = (f: Record<string, unknown>) => claves.map((k: string) => f[k]);
    // Las mismas filas, en el mismo orden y con el mismo monto que en pantalla.
    expect(args.filas.map(comoLista)).toEqual([
      ["Gamma", "Courier (Shalom/Olva)", 49],
      ["Alfa", "Facturación Electrónica", 39],
      ["Gamma", "Facturación Electrónica", 39],
      ["Alfa", "Marketplace", 29],
      ["Beta", "Marketplace", 29],
      ["Gamma", "Marketplace", 29],
    ]);
    expect(filasDeOportunidades().map(([empresa, addOn, mrr]) => [empresa, addOn, Number(String(mrr).replace("S/ ", ""))])).toEqual(
      args.filas.map(comoLista),
    );
    // No toca el Excel de add-ons.
    expect(mockDescargar).not.toHaveBeenCalledWith(expect.objectContaining({ titulo: "addons_por_negocio" }));
  });

  it("exporta todas las oportunidades aunque la tabla muestre de a 10", () => {
    const filas = ["n1", "n2", "n3", "n4"].map((k, i) => fila(k, { name: `Neg ${i + 1}` }));
    data = {
      ...data,
      rows: filas,
      network: {
        ...data.network,
        opportunities: (["courier", "sunat", "marketplace"] as ClaveAddOn[]).flatMap((a, j) =>
          filas.map((f) => ({ rowKey: f.key, addOnKey: a, mrr: [49, 39, 29][j] })),
        ),
        potentialMrr: 468,
      },
    };
    publicar();
    pintar();
    expect(filasDeOportunidades()).toHaveLength(10);
    exportarRadar();
    expect(mockDescargar.mock.calls[0][0].filas).toHaveLength(12);
  });

  it("sin oportunidades el «Exportar» del radar no se puede usar", () => {
    conRed({ opportunities: [], potentialMrr: 0 });
    pintar();
    expect(radar().getByRole("button", { name: "Exportar" })).toBeDisabled();
    expect(region("Add-ons de la red").getByRole("button", { name: "Exportar" })).toBeEnabled();
  });
});

describe("Couriers de la red (T6-2b)", () => {
  const tablaCouriers = () => screen.getByRole("table", { name: "Couriers de la red" });
  const filasDeCouriers = () =>
    within(tablaCouriers())
      .getAllByRole("row")
      .slice(1)
      .map((r) => celdas(r));

  it("couriers con las tasas del monitor", () => {
    pintar();
    expect(within(tablaCouriers()).getAllByRole("columnheader").map((c) => c.textContent)).toEqual([
      "Courier",
      "Tiendas",
      "Entrega",
      "Devolución",
    ]);
    // Las tasas llegan como fracción del servidor y se dicen con `porcentaje()`; lo que no llegó es «—», no 0.
    expect(filasDeCouriers()).toEqual([
      ["🚚Shalom", "7", "89.0 %", "7.0 %"],
      ["📦Olva", "6", "84.0 %", "9.0 %"],
      ["🛵IndriverPróximamente", "—", "—", "—"],
    ]);
    expect(screen.getByRole("region", { name: "Couriers de la red" })).toBeInTheDocument();
  });

  it("si el monitor no pudo leer algún servicio lo dice con «Reintentar» y las celdas siguen en «—»", () => {
    const couriers = { ...COURIERS_BASE, error: true, faltan: ["ms-ventas"] };
    const monitor = consultaOk(monitorDe({ couriers }));
    mockHooks.monitor = monitor;
    pintar();
    const aviso = screen.getByText("No se pudo leer ms-ventas: lo que depende de eso se muestra «—».");
    fireEvent.click(within(aviso.closest('[role="alert"]') as HTMLElement).getByRole("button", { name: "Reintentar" }));
    expect(monitor.refetch).toHaveBeenCalledTimes(1);
    expect(filasDeCouriers()).toHaveLength(3);
  });

  it("si el monitor cae, solo el bloque de couriers y el KPI de GMV lo dicen", () => {
    mockHooks.monitor = consultaCaida(500);
    pintar();
    expect(screen.getByText("No se pudo leer los couriers de la red")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Couriers de la red" })).not.toBeInTheDocument();
    // Lo demás de la pestaña sigue.
    expect(screen.getByRole("table", { name: "Add-ons de la red" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Segmentación de la red por plan" })).toBeInTheDocument();
  });

  it("sin couriers en el monitor lo dice", () => {
    mockHooks.monitor = consultaOk(monitorDe({ couriers: sinFilas }));
    pintar();
    expect(screen.getByText("El monitor no trajo couriers")).toBeInTheDocument();
  });
});

describe("Segmentación de la red (T6-2b)", () => {
  it("rubro de ejemplo, plan real; con off solo queda el plan", () => {
    const vista = pintar();
    const rubro = region("Segmentación de la red por rubro");
    expect(rubro.getByText("Datos de ejemplo")).toBeInTheDocument();
    for (const [nombre, porcentaje] of [
      ["Ropa & Moda", "42 %"],
      ["Cosmética / Skincare", "23 %"],
      ["Tecnología", "14 %"],
      ["Hogar", "11 %"],
      ["Otros", "10 %"],
    ]) {
      const item = rubro.getByText(nombre).closest("li") as HTMLElement;
      expect(within(item).getByText(porcentaje)).toBeInTheDocument();
    }

    const plan = region("Segmentación de la red por plan");
    expect(plan.queryByText("Datos de ejemplo")).not.toBeInTheDocument();
    const tablaPlan = plan.getByRole("table", { name: "Segmentación de la red por plan" });
    expect(within(tablaPlan).getAllByRole("columnheader").map((c) => c.textContent)).toEqual(["Plan", "Clientes", "MRR"]);
    expect(
      within(tablaPlan)
        .getAllByRole("row")
        .slice(1)
        .map((r) => celdas(r)),
    ).toEqual([
      ["Basic", "5", "S/ 495"],
      ["Pro", "3", "S/ 567"],
      ["Scale", "1", "S/ 269"],
    ]);
    // Es el único bloque de ejemplo de la pestaña.
    expect(screen.getAllByText("Datos de ejemplo")).toHaveLength(1);
    vista.unmount();

    process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS = "off";
    pintar();
    expect(screen.queryByText("Datos de ejemplo")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Segmentación de la red por rubro" })).not.toBeInTheDocument();
    expect(screen.queryByText("Ropa & Moda")).not.toBeInTheDocument();
    expect(region("Segmentación de la red por plan").getByRole("table", { name: "Segmentación de la red por plan" })).toBeInTheDocument();
  });

  it("sin clientes con plan lo dice", () => {
    mockHooks.overview = consultaOk({ ...overview(), byPlan: [] });
    pintar();
    expect(region("Segmentación de la red por plan").getByText("Todavía no hay clientes con plan")).toBeInTheDocument();
  });
});

describe("Canales de venta y orden de los bloques (T6-2b)", () => {
  it("los canales salen del cuestionario de las empresas", () => {
    mockHooks.companies = consultaOk([
      { id: "e1", name: "Alfa", onboarding_sales_channels: ["Mercado Libre", "Falabella"] },
      { id: "e2", name: "Beta", onboarding_sales_channels: ["Mercado Libre"] },
    ]);
    pintar();
    const canales = region("Canales de venta de la red");
    const lista = within(canales.getByRole("region", { name: "Dónde venden tus negocios" }));
    const ml = lista.getByText("Mercado Libre").closest("li") as HTMLElement;
    expect(within(ml).getByText("2")).toBeInTheDocument();
    expect(canales.queryByText("Datos de ejemplo")).not.toBeInTheDocument();
  });

  it("si las empresas no cargan, solo los canales lo dicen", () => {
    mockHooks.companies = consultaCaida(500);
    pintar();
    expect(region("Canales de venta de la red").getByText("No se pudo leer empresas.")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Add-ons de la red" })).toBeInTheDocument();
  });

  it("los bloques siguen el orden del mockup: KPI, add-ons, alertas, radar, canales, y couriers con segmentación", () => {
    pintar();
    const orden = [
      "MRR en oportunidades",
      "GMV total de la red",
      "COD en tránsito",
      "Empresas en riesgo",
      "Add-ons de la red",
      "Alertas proactivas",
      "Radar de Upsell — toda la red",
      "Canales de venta de la red",
      "Couriers y segmentación",
      "Couriers de la red",
      "Segmentación de la red por rubro",
      "Segmentación de la red por plan",
    ];
    const nombres = screen.getAllByRole("region").map((r) => r.getAttribute("aria-label") ?? "");
    expect(nombres.filter((n) => orden.includes(n))).toEqual(orden);
  });

  it("Couriers y segmentación tienen su propio encabezado: no cuelgan de «Canales de venta de la red»", () => {
    pintar();
    expect(screen.getByRole("heading", { level: 2, name: "Couriers y segmentación" })).toBeInTheDocument();
    const propio = region("Couriers y segmentación");
    for (const nombre of ["Couriers de la red", "Segmentación de la red por rubro", "Segmentación de la red por plan"]) {
      expect(propio.getByRole("region", { name: nombre })).toBeInTheDocument();
      expect(region("Canales de venta de la red").queryByRole("region", { name: nombre })).not.toBeInTheDocument();
    }
  });
});

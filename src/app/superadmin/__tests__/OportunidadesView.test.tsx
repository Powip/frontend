/**
 * Tests: pestaña «Oportunidades» del superadmin (FEAT-37 T4-2) — add-ons de la red, las dos listas de alerta, las
 * oportunidades de venta con «Ofrecer» y el Excel `addons_por_negocio`. Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { descargarTabla } from "@/lib/superadmin/excel";
import type {
  AdminClient,
  AdminClients,
  AdminOffer,
  AdminOverview,
  ClientState,
  PlatformUsage,
  UserSummary,
} from "@/lib/superadmin/types";
import { ofrecerAddOn } from "@/services/superadminActions";
import { OportunidadesView } from "../_components/OportunidadesView";

jest.mock("@/lib/superadmin/excel", () => ({ descargarTabla: jest.fn().mockResolvedValue(undefined) }));
jest.mock("@/services/superadminActions", () => ({ ofrecerAddOn: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const mockHooks: Record<string, unknown> = {};
jest.mock("@/hooks/useSuperadminData", () => ({
  useAdminOverview: () => mockHooks.overview,
  useAdminClients: () => mockHooks.clients,
  useSuperadminCompanies: () => mockHooks.companies,
  useUsersSummary: () => mockHooks.users,
  usePlatformUsage: () => mockHooks.usage,
  useSunatUsage: () => mockHooks.sunat,
  useOffers: () => mockHooks.offers,
  usePlanes: () => mockHooks.planes,
}));

const mockOfrecer = ofrecerAddOn as jest.Mock;
const mockDescargar = descargarTabla as jest.Mock;

const NOW = new Date("2026-12-08T15:00:00Z");

const ok = <T,>(data: T) => ({
  data,
  isPending: false,
  isError: false,
  isFetching: false,
  error: null,
  refetch: jest.fn(),
});
const cargando = () => ({
  data: undefined,
  isPending: true,
  isError: false,
  isFetching: true,
  error: null,
  refetch: jest.fn(),
});
const fallo = (status = 500) => ({
  data: undefined,
  isPending: false,
  isError: true,
  isFetching: false,
  error: { response: { status } },
  refetch: jest.fn(),
});

const CATALOGO: AdminOverview["addOnCatalog"] = [
  { code: "courier", name: "Courier", monthlyAmount: 49, active: true },
  { code: "sunat", name: "Facturación electrónica", monthlyAmount: 39, active: true },
  { code: "marketplace", name: "Marketplace", monthlyAmount: 29, active: true },
  // Apagado en el catálogo, con un precio provisional: es «Próximamente» y no se vende.
  { code: "crm_pau", name: "CRM chat + Pau", monthlyAmount: 119, active: false },
];

const BY_ADDON: AdminOverview["byAddOn"] = [
  { code: "courier", name: "Courier", customers: 2, courtesyCustomers: 0, mrr: 98 },
  { code: "sunat", name: "Facturación electrónica", customers: 1, courtesyCustomers: 1, mrr: 0 },
];

const overviewDe = (over: Partial<AdminOverview> = {}): AdminOverview =>
  ({
    generatedAt: "",
    today: "2026-12-08",
    mrr: { total: 500, plans: 402, addOns: 98, extraRuc: 0 },
    payingCustomers: 3,
    byAddOn: BY_ADDON,
    addOnCatalog: CATALOGO,
    ...over,
  }) as AdminOverview;

const clienteDe = (userId: string, state: ClientState, addOns: AdminClient["addOns"]): AdminClient =>
  ({
    userId,
    state,
    chargeInProgress: false,
    access: "OK",
    plan: "Plan Base",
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
    addOns,
    extraRucs: [],
    // Una cuenta de más de 30 días: antes, «paga un add-on que no usa» no se mide.
    firstPaymentAt: "2026-10-01T10:00:00",
    lastPaymentAt: null,
    lastPaymentAmount: null,
    paymentsCount: 1,
    totalPaid: 99,
    lastFailedAt: null,
    checkoutAttempts: 0,
    subscriptionId: `s-${userId}`,
    flowCharging: null,
    durationDays: 30,
    acquisitionChannel: null,
    acquisitionPartnerCode: null,
    cancelRequestedAt: null,
    cancelReason: null,
    canUndoCancel: false,
  });

const pagado = (code: string, amount = 49): AdminClient["addOns"][number] => ({
  code,
  name: code,
  amount,
  endDate: null,
  manual: false,
});
const regalado = (code: string): AdminClient["addOns"][number] => ({
  code,
  name: code,
  amount: 0,
  endDate: null,
  manual: true,
});

interface Empresa {
  nombre: string;
  state?: ClientState;
  addOns?: AdminClient["addOns"];
  guias?: number | null;
  pedidos?: number;
}

const usoDe = (rows: PlatformUsage["rows"]): PlatformUsage => ({
  generatedAt: "",
  from: "2026-11-08",
  to: "2026-12-07",
  rows,
});

/** Una empresa por cada nombre: c1/u1, c2/u2… en el orden en que se dan. */
function cargar(
  empresas: Empresa[],
  extra: {
    sunat?: { companyId: string; count: number }[];
    ofertas?: AdminOffer[];
    overview?: Partial<AdminOverview>;
  } = {},
) {
  const clients = empresas.map((e, i) => clienteDe(`u${i + 1}`, e.state ?? "PAYING", e.addOns ?? []));
  mockHooks.overview = ok(overviewDe(extra.overview));
  mockHooks.clients = ok({
    generatedAt: "",
    today: "2026-12-08",
    accessDeadline: null,
    pilotCompanyIds: [],
    exemptCompanyIds: [],
    suspendedCompanyIds: [],
    accessOverrides: [],
    accessWithoutSubscription: null,
    acquisitionChannels: [],
    clients,
  });
  mockHooks.companies = ok(
    empresas.map((e, i) => ({ id: `c${i + 1}`, name: e.nombre, userId: `u${i + 1}`, stores: [] })),
  );
  mockHooks.users = ok(
    empresas.map((e, i): UserSummary => ({
      id: `u${i + 1}`,
      name: "Dueño",
      surname: e.nombre,
      email: `dueno${i + 1}@ejemplo.test`,
      phoneNumber: `+51 900 000 00${i + 1}`,
      companyId: `c${i + 1}`,
      roleName: "ADMINISTRADOR",
      status: true,
      createdAt: null,
      lastSignInAt: null,
    })),
  );
  mockHooks.usage = ok(
    usoDe(
      empresas.map((e, i) => ({
        companyId: `c${i + 1}`,
        created: 0,
        leads: 0,
        worked: 0,
        workedPrev: 0,
        delivered: 0,
        deliveredAmount: 0,
        lastOrderAt: null,
        marketplaceOrders: e.pedidos ?? 0,
        shalomOlvaGuides: e.guias === undefined ? 0 : e.guias,
      })),
    ),
  );
  mockHooks.sunat = ok({ sunat: { ok: true, rows: extra.sunat ?? [] } });
  mockHooks.offers = ok(extra.ofertas ?? []);
  mockHooks.planes = ok([{ id: "p1", name: "Plan Base", price: 99, durationInDays: 30 }]);
}

/** Alfa y Beta tienen add-ons; Gamma paga sin ellos y usa SUNAT; Delta está en mora (no cuenta). */
const ESCENARIO: Empresa[] = [
  { nombre: "Alfa", addOns: [pagado("courier")], guias: 12 },
  { nombre: "Beta", addOns: [pagado("courier"), regalado("sunat")], guias: 0 },
  { nombre: "Gamma" },
  { nombre: "Delta", state: "OVERDUE", addOns: [pagado("courier")], guias: 0 },
];
const USO_SUNAT = [{ companyId: "c3", count: 5 }];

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

beforeEach(() => {
  mockOfrecer.mockReset().mockResolvedValue({ id: "o1" });
  mockDescargar.mockClear();
  cargar(ESCENARIO, { sunat: USO_SUNAT });
});

/** Agrega un cliente que paga y no tiene empresa registrada: existe su dueño, no su empresa. */
function agregarSinEmpresa(addOns: AdminClient["addOns"] = []) {
  const actual = (mockHooks.clients as { data: AdminClients }).data;
  mockHooks.clients = ok({ ...actual, clients: [...actual.clients, clienteDe("u99", "PAYING", addOns)] });
  const usuarios = (mockHooks.users as { data: UserSummary[] }).data;
  mockHooks.users = ok([
    ...usuarios,
    {
      id: "u99",
      name: "Sin",
      surname: "Empresa",
      email: "sin.empresa@ejemplo.test",
      phoneNumber: null,
      companyId: null,
      roleName: "ADMINISTRADOR",
      status: true,
      createdAt: null,
      lastSignInAt: null,
    },
  ]);
}

const pintar = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <OportunidadesView now={NOW} />
    </QueryClientProvider>,
  );

/** Vuelve a pintar con lo que quedó en los mocks (como cuando llega una fuente). */
const repintar = (vista: ReturnType<typeof pintar>) =>
  vista.rerender(
    <QueryClientProvider client={new QueryClient()}>
      <OportunidadesView now={NOW} />
    </QueryClientProvider>,
  );

const kpi = (nombre: string) => within(screen.getByRole("region", { name: nombre }));
const tablaRed = () => screen.getByRole("table", { name: "Add-ons de la red" });
const tablaOportunidades = () => screen.getByRole("table", { name: "Oportunidades de add-ons" });
const celdas = (fila: HTMLElement) =>
  within(fila)
    .getAllByRole("cell")
    .map((c) => c.textContent);
const filaDeRed = (addOn: string) => within(tablaRed()).getByText(addOn).closest("tr") as HTMLElement;
const lista = (titulo: string) => within(screen.getByRole("region", { name: titulo }));
/** Las filas de datos de la tabla de oportunidades: [empresa, add-on, +MRR, acción]. */
const filasDeOportunidades = () =>
  within(tablaOportunidades())
    .getAllByRole("row")
    .slice(1)
    .map((r) => celdas(r));

describe("add-ons de la red", () => {
  it("kpisDeLaRed", () => {
    pintar();
    expect(screen.getByRole("heading", { name: "Add-ons de la red" })).toBeInTheDocument();
    expect(
      screen.getByText("Qué negocios tienen cada add-on, cuánto aporta y quién todavía no lo tiene"),
    ).toBeInTheDocument();

    // Pagan Alfa, Beta y Gamma (Delta está en mora); tienen add-ons Alfa y Beta, con 3 add-ons en total.
    const clientes = kpi("Clientes con add-ons");
    expect(clientes.getByText("2/3")).toBeInTheDocument();
    expect(clientes.getByText("67% de los que pagan · 3 add-ons en total")).toBeInTheDocument();

    const ingreso = kpi("Ingreso de add-ons");
    expect(ingreso.getByText("S/ 98")).toBeInTheDocument();
    expect(ingreso.getByText("por mes")).toBeInTheDocument();

    // Beta tiene SUNAT regalado y Gamma usa SUNAT sin tenerlo.
    const sinCobrar = kpi("Add-ons sin cobrar");
    expect(sinCobrar.getByText("2")).toBeInTheDocument();
    expect(sinCobrar.getByText("los tiene o los usa y no se cobran")).toBeInTheDocument();
  });

  it("el ingreso de add-ons es el del resumen, no una suma propia", () => {
    cargar(ESCENARIO, { sunat: USO_SUNAT, overview: { mrr: { total: 900, plans: 700, addOns: 1234, extraRuc: 0 } } });
    pintar();
    expect(kpi("Ingreso de add-ons").getByText("S/ 1,234")).toBeInTheDocument();
  });

  it("un solo add-on en total no dice «1 add-ons»", () => {
    cargar([{ nombre: "Alfa", addOns: [pagado("courier")], guias: 3 }]);
    pintar();
    expect(kpi("Clientes con add-ons").getByText("100% de los que pagan · 1 add-on en total")).toBeInTheDocument();
  });

  it("tablaPorAddOnConLoUsan", () => {
    pintar();
    expect(
      within(tablaRed())
        .getAllByRole("columnheader")
        .map((c) => c.textContent),
    ).toEqual(["Add-on", "Clientes", "% de los que pagan", "Lo usan", "Ingreso por mes", "Negocios"]);

    // En el orden del jefe. Courier: lo tienen Alfa (12 guías) y Beta (0): lo usa uno.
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
    // Con pocos nombres no hace falta título.
    expect(filaDeRed("Courier (Shalom/Olva)").querySelector("[title]")).toBeNull();
    // SUNAT: Beta lo tiene de regalo y no emitió nada; deja S/ 0.
    expect(celdas(filaDeRed("Facturación Electrónica")).slice(1)).toEqual(["1", "33%", "0", "S/ 0", "Beta"]);
    // Nadie lo tiene: no aparece en el resumen del servidor y es 0, con la lista de negocios vacía.
    expect(celdas(filaDeRed("Marketplace")).slice(1)).toEqual(["0", "0%", "0", "S/ 0", "—"]);
  });

  it("la columna Negocios corta con «…» y deja la lista completa en el título", () => {
    cargar(
      ["Neg 1", "Neg 2", "Neg 3", "Neg 4", "Neg 5"].map((nombre) => ({
        nombre,
        addOns: [pagado("courier")],
        guias: 1,
      })),
      { overview: { byAddOn: [{ code: "courier", name: "Courier", customers: 5, courtesyCustomers: 0, mrr: 245 }] } },
    );
    pintar();
    const negocios = within(filaDeRed("Courier (Shalom/Olva)")).getAllByRole("cell")[5];
    expect(negocios).toHaveTextContent("Neg 1, Neg 2, Neg 3…");
    expect(within(negocios).getByTitle("Neg 1, Neg 2, Neg 3, Neg 4, Neg 5")).toBeInTheDocument();
  });

  it("proximamenteTodoEnGuion", () => {
    pintar();
    for (const nombre of ["Agentes IA", "POWIP Payment"]) {
      const fila = filaDeRed(nombre);
      expect(within(fila).getByText("Próximamente")).toBeInTheDocument();
      expect(celdas(fila).slice(1)).toEqual(["—", "—", "—", "—", "—"]);
    }
  });

  it("lo usan se muestra «—» cuando el uso no llegó, y no un 0 inventado", () => {
    mockHooks.usage = fallo();
    mockHooks.sunat = ok({ sunat: { ok: false } });
    pintar();
    expect(celdas(filaDeRed("Courier (Shalom/Olva)")).slice(1)).toEqual(["2", "67%", "—", "S/ 98", "Alfa, Beta"]);
    expect(celdas(filaDeRed("Facturación Electrónica"))[3]).toBe("—");
    // Marketplace no lo tiene nadie: sin uso que medir, 0 de 0 sigue siendo 0.
    expect(celdas(filaDeRed("Marketplace"))[3]).toBe("0");
    // Sin uso no se inventa «Paga y no lo usa», y las listas avisan que pueden faltar casos.
    expect(lista("Paga y no lo usa").queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText(/Sin datos de uso de algunos negocios/)).toBeInTheDocument();
    expect(lista("Paga y no lo usa").queryByText("Todos los add-ons se usan ✓")).not.toBeInTheDocument();
    expect(lista("Paga y no lo usa").getByText("Sin datos de uso para saberlo")).toBeInTheDocument();
  });

  it("si ms-ventas no pudo leer las guías, courier es «—» para todos", () => {
    mockHooks.usage = ok(
      usoDe([
        {
          companyId: "c1",
          created: 0,
          leads: 0,
          worked: 0,
          workedPrev: 0,
          delivered: 0,
          deliveredAmount: 0,
          lastOrderAt: null,
          marketplaceOrders: 0,
          shalomOlvaGuides: null,
        },
        {
          companyId: "c2",
          created: 0,
          leads: 0,
          worked: 0,
          workedPrev: 0,
          delivered: 0,
          deliveredAmount: 0,
          lastOrderAt: null,
          marketplaceOrders: 0,
          shalomOlvaGuides: null,
        },
      ]),
    );
    pintar();
    expect(celdas(filaDeRed("Courier (Shalom/Olva)"))[3]).toBe("—");
    expect(lista("Paga y no lo usa").queryByRole("link")).not.toBeInTheDocument();
  });

  it("listasSinCobrarYNoUsa", () => {
    pintar();
    const sinCobrar = lista("Tiene add-on y no lo cobrás");
    expect(sinCobrar.getAllByRole("link").map((l) => l.textContent)).toEqual([
      "Beta · Facturación Electrónica",
      "Gamma · Facturación Electrónica",
    ]);
    expect(sinCobrar.getByRole("link", { name: "Beta · Facturación Electrónica" })).toHaveAttribute(
      "href",
      "/superadmin/clientes?ficha=c2",
    );
    expect(sinCobrar.getByRole("link", { name: "Gamma · Facturación Electrónica" })).toHaveAttribute(
      "href",
      "/superadmin/clientes?ficha=c3",
    );

    // Beta paga Courier y no hizo ninguna guía. Delta también, pero está en mora y no cuenta.
    const noUsa = lista("Paga y no lo usa");
    expect(noUsa.getAllByRole("link").map((l) => l.textContent)).toEqual(["Beta · Courier (Shalom/Olva)"]);
    expect(noUsa.getByRole("link")).toHaveAttribute("href", "/superadmin/clientes?ficha=c2");
  });

  it("las listas vacías dicen que está todo bien", () => {
    cargar([{ nombre: "Alfa", addOns: [pagado("courier")], guias: 4 }], { overview: { byAddOn: [BY_ADDON[0]] } });
    pintar();
    expect(lista("Tiene add-on y no lo cobrás").getByText("Todo cobrado ✓")).toBeInTheDocument();
    expect(lista("Paga y no lo usa").getByText("Todos los add-ons se usan ✓")).toBeInTheDocument();
    expect(screen.queryByText(/Sin datos de uso/)).not.toBeInTheDocument();
  });

  it("clienteSinEmpresaNoEsUsoDesconocido: no dispara la nota ni impide «todo bien»", () => {
    // Todo en orden con el uso leído; se suma un cliente que paga sin empresa, con un add-on pagado.
    cargar([{ nombre: "Alfa", addOns: [pagado("courier")], guias: 4 }], { overview: { byAddOn: [BY_ADDON[0]] } });
    agregarSinEmpresa([pagado("courier")]);
    pintar();
    expect(screen.queryByText(/Sin datos de uso/)).not.toBeInTheDocument();
    expect(lista("Tiene add-on y no lo cobrás").getByText("Todo cobrado ✓")).toBeInTheDocument();
    // Sin uso que medir, no se le dice «Paga y no lo usa»: no se sabe nada de su uso.
    expect(lista("Paga y no lo usa").getByText("Todos los add-ons se usan ✓")).toBeInTheDocument();
    // Cuenta entre los clientes que pagan y lo usan: Alfa sí, el otro no tiene uso.
    expect(kpi("Clientes con add-ons").getByText("2/2")).toBeInTheDocument();
    expect(celdas(filaDeRed("Courier (Shalom/Olva)"))[3]).toBe("1");

    // En el Excel su «Lo usa» y su «Uso real» son «—».
    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
    const { filas, columnas } = mockDescargar.mock.calls[0][0];
    const claves = columnas.map((c: { key: string }) => c.key);
    const suyas = filas.filter((f: Record<string, unknown>) => f[claves[0]] === "Sin Empresa");
    expect(suyas).toHaveLength(3);
    expect(claves.map((k: string) => suyas[0][k])).toEqual([
      "Sin Empresa",
      "Courier (Shalom/Olva)",
      "Sí",
      "Cobrado",
      "—",
      "—",
      49,
    ]);
    expect(claves.map((k: string) => suyas[1][k])).toEqual([
      "Sin Empresa",
      "Facturación Electrónica",
      "No",
      "—",
      "—",
      "—",
      null,
    ]);
  });

  it("un cliente sin empresa con un add-on regalado aparece como «Sin cobrar», sin ruido de uso", () => {
    cargar([{ nombre: "Alfa", addOns: [pagado("courier")], guias: 4 }], { overview: { byAddOn: [BY_ADDON[0]] } });
    agregarSinEmpresa([regalado("sunat")]);
    pintar();
    expect(
      lista("Tiene add-on y no lo cobrás")
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual(["Sin Empresa · Facturación Electrónica"]);
    expect(screen.queryByText(/Sin datos de uso/)).not.toBeInTheDocument();
    expect(lista("Paga y no lo usa").getByText("Todos los add-ons se usan ✓")).toBeInTheDocument();
  });

  it("si el uso no llegó, un cliente sin empresa no lo tapa: la nota y el «—» siguen", () => {
    mockHooks.usage = fallo();
    agregarSinEmpresa([pagado("courier")]);
    pintar();
    expect(screen.getByText(/Sin datos de uso de algunos negocios/)).toBeInTheDocument();
    expect(celdas(filaDeRed("Courier (Shalom/Olva)"))[3]).toBe("—");
  });

  it("marketplaceViejoEsDesconocido: un ms-ventas sin marketplaceOrders deja el uso en «—», sin «No lo usa» ni «undefined»", () => {
    cargar([{ nombre: "Alfa", addOns: [pagado("marketplace", 29)], guias: 3 }], {
      overview: { byAddOn: [{ code: "marketplace", name: "Marketplace", customers: 1, courtesyCustomers: 0, mrr: 29 }] },
    });
    const filaVieja = { ...(mockHooks.usage as { data: PlatformUsage }).data.rows[0] } as Partial<
      PlatformUsage["rows"][number]
    >;
    delete filaVieja.marketplaceOrders;
    mockHooks.usage = ok(usoDe([filaVieja as PlatformUsage["rows"][number]]));
    pintar();
    expect(celdas(filaDeRed("Marketplace")).slice(1, 4)).toEqual(["1", "100%", "—"]);
    expect(lista("Paga y no lo usa").queryByRole("link")).not.toBeInTheDocument();
    expect(lista("Paga y no lo usa").getByText("Sin datos de uso para saberlo")).toBeInTheDocument();
    expect(screen.getByText(/Sin datos de uso de algunos negocios/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
    const { filas, columnas } = mockDescargar.mock.calls[0][0];
    const claves = columnas.map((c: { key: string }) => c.key);
    const marketplace = filas.find((f: Record<string, unknown>) => f[claves[1]] === "Marketplace");
    expect([marketplace[claves[2]], marketplace[claves[3]], marketplace[claves[4]], marketplace[claves[5]]]).toEqual([
      "Sí",
      "Cobrado",
      "—",
      "—",
    ]);
    expect(JSON.stringify(filas)).not.toContain("undefined");
  });

  it("sinDatoSoloDeLosQueLoTienen: con ms-sunat caído y nadie con SUNAT, «Paga y no lo usa» dice que todo se usa", () => {
    cargar([{ nombre: "Alfa", addOns: [pagado("courier")], guias: 4 }], { overview: { byAddOn: [BY_ADDON[0]] } });
    mockHooks.sunat = ok({ sunat: { ok: false } });
    pintar();
    // Nadie tiene SUNAT, así que su uso desconocido no puede esconder a nadie que pague y no lo use.
    expect(lista("Paga y no lo usa").getByText("Todos los add-ons se usan ✓")).toBeInTheDocument();
    // Pero quien use SUNAT sin tenerlo sí podría faltar en «no lo cobrás», y la nota lo avisa.
    expect(lista("Tiene add-on y no lo cobrás").getByText("Sin datos de uso para saberlo")).toBeInTheDocument();
    expect(screen.getByText(/Sin datos de uso de algunos negocios/)).toBeInTheDocument();
  });

  it("apagadosNoEntranEnOportunidades: lo contratado que el catálogo tiene apagado no sale en las listas, el KPI ni el Excel", () => {
    cargar(
      [
        { nombre: "Alfa", addOns: [regalado("crm_pau")], guias: 0 },
        { nombre: "Beta", addOns: [regalado("crm")], guias: 0 },
      ],
      {
        overview: {
          addOnCatalog: [...CATALOGO, { code: "crm", name: "CRM chat", monthlyAmount: 29, active: false }],
          byAddOn: [],
        },
      },
    );
    pintar();
    expect(kpi("Add-ons sin cobrar").getByText("0")).toBeInTheDocument();
    expect(lista("Tiene add-on y no lo cobrás").queryByRole("link")).not.toBeInTheDocument();
    expect(lista("Tiene add-on y no lo cobrás").getByText("Todo cobrado ✓")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
    const { filas, columnas } = mockDescargar.mock.calls[0][0];
    const claves = columnas.map((c: { key: string }) => c.key);
    const textos = filas.map((f: Record<string, unknown>) => f[claves[1]]);
    expect(textos).not.toContain("Agentes IA");
    expect(textos).not.toContain("CRM chat");
    // Los que sí están a la venta siguen: 2 clientes × 3 add-ons.
    expect(filas).toHaveLength(6);
  });

  it("el enlace a la ficha lleva la clave codificada (un cliente sin empresa es «user:…»)", () => {
    cargar([{ nombre: "Alfa", addOns: [pagado("courier")], guias: 4 }], { overview: { byAddOn: [BY_ADDON[0]] } });
    agregarSinEmpresa([regalado("sunat")]);
    pintar();
    expect(lista("Tiene add-on y no lo cobrás").getByRole("link", { name: "Sin Empresa · Facturación Electrónica" })).toHaveAttribute(
      "href",
      "/superadmin/clientes?ficha=user%3Au99",
    );
  });

  it("sin clientes que pagan no hay porcentajes inventados", () => {
    cargar([{ nombre: "Delta", state: "OVERDUE", addOns: [pagado("courier")] }], { overview: { byAddOn: [] } });
    pintar();
    expect(kpi("Clientes con add-ons").getByText("0/0")).toBeInTheDocument();
    expect(kpi("Clientes con add-ons").getByText("— de los que pagan · 0 add-ons en total")).toBeInTheDocument();
    expect(celdas(filaDeRed("Courier (Shalom/Olva)")).slice(1, 3)).toEqual(["0", "—"]);
  });
});

describe("oportunidades de add-ons", () => {
  it("lista lo que cada cliente que paga todavía no tiene, de más a menos MRR, con el total arriba", () => {
    pintar();
    expect(screen.getByText("Negocios que todavía no tienen cada add-on · +S/ 214 MRR potencial")).toBeInTheDocument();
    expect(
      within(tablaOportunidades())
        .getAllByRole("columnheader")
        .map((c) => c.textContent),
    ).toEqual(["Empresa", "Add-on a vender", "+MRR", "Acción"]);

    // Alfa: SUNAT y Marketplace. Beta: Marketplace. Gamma: los tres. Delta (en mora) no entra.
    expect(filasDeOportunidades()).toEqual([
      ["Gamma", "Courier (Shalom/Olva)", "S/ 49", "Ofrecer"],
      ["Alfa", "Facturación Electrónica", "S/ 39", "Ofrecer"],
      ["Gamma", "Facturación Electrónica", "S/ 39", "Ofrecer"],
      ["Alfa", "Marketplace", "S/ 29", "Ofrecer"],
      ["Beta", "Marketplace", "S/ 29", "Ofrecer"],
      ["Gamma", "Marketplace", "S/ 29", "Ofrecer"],
    ]);
  });

  it("oportunidadesOrdenadasYPaginadas", () => {
    // Cuatro clientes sin ningún add-on: 4 × 3 = 12 oportunidades, 4 × (49 + 39 + 29) = S/ 468.
    cargar(
      ["Neg 1", "Neg 2", "Neg 3", "Neg 4"].map((nombre) => ({ nombre })),
      { overview: { byAddOn: [] } },
    );
    pintar();
    expect(screen.getByText("Negocios que todavía no tienen cada add-on · +S/ 468 MRR potencial")).toBeInTheDocument();

    const pagina1 = filasDeOportunidades();
    expect(pagina1).toHaveLength(10);
    expect(pagina1.map((f) => f[2])).toEqual(
      Array(4).fill("S/ 49").concat(Array(4).fill("S/ 39"), Array(2).fill("S/ 29")),
    );
    expect(pagina1.slice(0, 4).map((f) => f[0])).toEqual(["Neg 1", "Neg 2", "Neg 3", "Neg 4"]);
    expect(screen.getByText("Mostrando 1 - 10 de 12 oportunidades")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
    const pagina2 = filasDeOportunidades();
    expect(pagina2).toEqual([
      ["Neg 3", "Marketplace", "S/ 29", "Ofrecer"],
      ["Neg 4", "Marketplace", "S/ 29", "Ofrecer"],
    ]);
    expect(screen.getByText("Mostrando 11 - 12 de 12 oportunidades")).toBeInTheDocument();
  });

  it("con diez o menos oportunidades no hay paginador", () => {
    pintar();
    expect(screen.queryByRole("button", { name: /Siguiente/ })).not.toBeInTheDocument();
  });

  it("iaApagadoNoApareceEnOportunidades", () => {
    pintar();
    const tabla = within(tablaOportunidades());
    expect(tabla.queryByText("Agentes IA")).not.toBeInTheDocument();
    expect(tabla.queryByText("POWIP Payment")).not.toBeInTheDocument();
    // El S/ 119 provisional de Agentes IA no suma al MRR potencial.
    expect(screen.getByText(/\+S\/ 214 MRR potencial/)).toBeInTheDocument();
  });

  it("si el jefe prende Agentes IA, sí se ofrece, con su precio", () => {
    cargar([{ nombre: "Alfa" }], {
      overview: { addOnCatalog: CATALOGO.map((c) => (c.code === "crm_pau" ? { ...c, active: true } : c)), byAddOn: [] },
    });
    pintar();
    expect(filasDeOportunidades()[0]).toEqual(["Alfa", "Agentes IA", "S/ 119", "Ofrecer"]);
  });

  it("un add-on sin precio en el catálogo no se ofrece", () => {
    cargar([{ nombre: "Alfa" }], {
      overview: {
        addOnCatalog: CATALOGO.map((c) => (c.code === "marketplace" ? { ...c, monthlyAmount: 0 } : c)),
        byAddOn: [],
      },
    });
    pintar();
    expect(filasDeOportunidades().map((f) => f[1])).toEqual(["Courier (Shalom/Olva)", "Facturación Electrónica"]);
  });

  it("sin oportunidades lo dice", () => {
    cargar(
      [
        {
          nombre: "Alfa",
          addOns: [pagado("courier"), pagado("sunat", 39), pagado("marketplace", 29)],
          guias: 1,
          pedidos: 1,
        },
      ],
      {
        sunat: [{ companyId: "c1", count: 1 }],
        overview: { byAddOn: [] },
      },
    );
    pintar();
    expect(screen.getByText("Negocios que todavía no tienen cada add-on · +S/ 0 MRR potencial")).toBeInTheDocument();
    expect(screen.getByText("Todos los clientes que pagan ya tienen los add-ons a la venta")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Oportunidades de add-ons" })).not.toBeInTheDocument();
  });

  it("ofrecidoHaceNDias", () => {
    cargar(ESCENARIO, {
      sunat: USO_SUNAT,
      ofertas: [
        oferta({ id: "vieja", createdAt: "2026-12-01T15:00:00Z" }),
        // La más nueva manda: hace 3 días.
        oferta({ id: "nueva", createdAt: "2026-12-05T15:00:00Z", channel: "CALL" }),
        // De otro dueño o de otro add-on no cuentan para Gamma · Courier.
        oferta({ id: "ajena", userId: "u1", companyId: "c1", createdAt: "2026-12-07T15:00:00Z" }),
        oferta({ id: "otro", addOnCode: "SUNAT", createdAt: "2026-12-08T09:00:00Z", channel: "EMAIL" }),
      ],
    });
    pintar();
    const fila = (empresa: string, addOn: string) =>
      within(tablaOportunidades())
        .getAllByRole("row")
        .find((r) => {
          const c = within(r).queryAllByRole("cell");
          return c[0]?.textContent === empresa && c[1]?.textContent === addOn;
        }) as HTMLElement;

    const courierDeGamma = within(fila("Gamma", "Courier (Shalom/Olva)"));
    expect(courierDeGamma.getByText("ofrecido hace 3 días")).toBeInTheDocument();
    expect(
      courierDeGamma.getByRole("button", { name: "Ofrecer de nuevo Courier (Shalom/Olva) a Gamma" }),
    ).toHaveTextContent("Ofrecer de nuevo");
    expect(courierDeGamma.queryByRole("button", { name: /^Ofrecer Courier/ })).not.toBeInTheDocument();

    // La de SUNAT (código en mayúsculas) fue hace 6 h a Gamma.
    expect(within(fila("Gamma", "Facturación Electrónica")).getByText("ofrecido hace 6 h")).toBeInTheDocument();
    // Alfa recibió la oferta de Courier pero ya lo tiene: no es oportunidad. Sus otras filas no dicen nada.
    expect(within(fila("Alfa", "Marketplace")).queryByText(/ofrecido/)).not.toBeInTheDocument();
    expect(
      within(fila("Alfa", "Marketplace")).getByRole("button", { name: "Ofrecer Marketplace a Alfa" }),
    ).toBeInTheDocument();
  });

  it("si las ofertas no cargan, la tabla sigue con su botón «Ofrecer»", () => {
    mockHooks.offers = fallo();
    pintar();
    expect(screen.queryByText(/ofrecido hace/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Ofrecer / })).toHaveLength(6);
  });

  it("ofrecerAbreElDialogoYRegistra", async () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Ofrecer Courier (Shalom/Olva) a Gamma" }));
    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).getByText("Ofrecer: Courier (Shalom/Olva)")).toBeInTheDocument();
    expect(within(dialogo).getByText("A: Gamma · Oportunidad: Courier (Shalom/Olva)")).toBeInTheDocument();

    fireEvent.click(within(dialogo).getByRole("button", { name: "Registrar oferta" }));
    await waitFor(() => expect(mockOfrecer).toHaveBeenCalledTimes(1));
    // Lleva el dueño de Gamma y su empresa, con su teléfono para abrir WhatsApp.
    expect(mockOfrecer).toHaveBeenCalledWith(
      "u3",
      expect.objectContaining({ companyId: "c3", addOnCode: "courier", channel: "WHATSAPP" }),
    );
    expect(await within(dialogo).findByRole("link", { name: "Abrir WhatsApp" })).toHaveAttribute(
      "href",
      expect.stringContaining("https://wa.me/51900000003?text="),
    );

    fireEvent.click(within(dialogo).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("Excel", () => {
  const exportar = () => fireEvent.click(screen.getByRole("button", { name: "Exportar" }));

  it("exportaConLasColumnas", () => {
    pintar();
    exportar();
    expect(mockDescargar).toHaveBeenCalledTimes(1);
    const args = mockDescargar.mock.calls[0][0];
    expect(args.titulo).toBe("addons_por_negocio");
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

    // Una fila por cliente que paga (Alfa, Beta, Gamma) y por add-on a la venta: 3 × 3. Delta (mora) no va.
    expect(args.filas).toHaveLength(9);
    expect(args.filas.map((f: Record<string, unknown>) => f[claves[0]])).toEqual([
      "Alfa",
      "Alfa",
      "Alfa",
      "Beta",
      "Beta",
      "Beta",
      "Gamma",
      "Gamma",
      "Gamma",
    ]);
    const [alfaCourier, alfaSunat, alfaMarket, betaCourier, betaSunat, , gammaCourier, gammaSunat] =
      args.filas.map(comoLista);
    // Paga y lo usa.
    expect(alfaCourier).toEqual(["Alfa", "Courier (Shalom/Olva)", "Sí", "Cobrado", "Sí", "12 guías / 30 d", 49]);
    // No lo tiene y no lo usa.
    expect(alfaSunat).toEqual(["Alfa", "Facturación Electrónica", "No", "—", "No", "0 comprobantes / 30 d", null]);
    expect(alfaMarket).toEqual(["Alfa", "Marketplace", "No", "—", "No", "0 pedidos / 30 d", null]);
    // Paga y no lo usa.
    expect(betaCourier).toEqual(["Beta", "Courier (Shalom/Olva)", "Sí", "Cobrado", "No", "0 guías / 30 d", 49]);
    // Regalado: lo tiene y no se cobra.
    expect(betaSunat).toEqual([
      "Beta",
      "Facturación Electrónica",
      "Sí",
      "Sin cobrar",
      "No",
      "0 comprobantes / 30 d",
      0,
    ]);
    expect(gammaCourier).toEqual(["Gamma", "Courier (Shalom/Olva)", "No", "—", "No", "0 guías / 30 d", null]);
    // Lo usa sin tenerlo: sin cobrar.
    expect(gammaSunat).toEqual([
      "Gamma",
      "Facturación Electrónica",
      "No",
      "Sin cobrar",
      "Sí",
      "5 comprobantes / 30 d",
      null,
    ]);
  });

  it("sin Próximamente en el Excel y con «—» donde el uso no se pudo medir", () => {
    mockHooks.usage = fallo();
    pintar();
    exportar();
    const { filas, columnas } = mockDescargar.mock.calls[0][0];
    const claves = columnas.map((c: { key: string }) => c.key);
    const textos = filas.map((f: Record<string, unknown>) => f[claves[1]]);
    expect(textos).not.toContain("Agentes IA");
    expect(textos).not.toContain("POWIP Payment");
    // Courier de Alfa: lo paga y su uso no llegó: ni «Sí» ni «No».
    expect(filas[0][claves[4]]).toBe("—");
    expect(filas[0][claves[5]]).toBe("—");
    expect(filas[0][claves[3]]).toBe("Cobrado");
  });

  it("el botón «Exportar» no se puede usar sin clientes que pagan", () => {
    cargar([{ nombre: "Delta", state: "OVERDUE" }], { overview: { byAddOn: [] } });
    pintar();
    expect(screen.getByRole("button", { name: "Exportar" })).toBeDisabled();
  });
});

describe("carga, fallas y datos viejos", () => {
  it("mientras cargan los datos principales muestra el esqueleto", () => {
    mockHooks.overview = cargando();
    pintar();
    expect(screen.getByRole("status", { name: /Cargando/ })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Add-ons de la red" })).not.toBeInTheDocument();
  });

  it("si falla un dato principal lo dice y deja reintentar", () => {
    const empresas = fallo();
    mockHooks.companies = empresas;
    pintar();
    expect(screen.getByText("No se pudo leer las empresas")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(empresas.refetch).toHaveBeenCalled();
  });

  it("sin permiso lo dice", () => {
    mockHooks.overview = fallo(403);
    pintar();
    expect(screen.getByText("Tu cuenta no tiene permiso para ver los add-ons de la red")).toBeInTheDocument();
  });

  it("un servidor sin los campos nuevos no rompe la pestaña", () => {
    const viejo = overviewDe();
    delete (viejo as Partial<AdminOverview>).byAddOn;
    delete (viejo as Partial<AdminOverview>).addOnCatalog;
    mockHooks.overview = ok(viejo);
    pintar();
    expect(screen.getByRole("table", { name: "Add-ons de la red" })).toBeInTheDocument();
    // Sin catálogo todo es «Próximamente» y no hay nada que ofrecer.
    expect(screen.queryByRole("table", { name: "Oportunidades de add-ons" })).not.toBeInTheDocument();
    expect(screen.getByText(/\+S\/ 0 MRR potencial/)).toBeInTheDocument();
  });

});

describe("alertas proactivas (plan 13 R1)", () => {
  const tablaAlertas = () => screen.getByRole("table", { name: "Alertas proactivas" });
  const filasDeAlertas = () =>
    within(tablaAlertas())
      .getAllByRole("row")
      .slice(1)
      .map((r) => celdas(r));
  /** Cuentas creadas hace más de 14 días donde nadie entró nunca. */
  const conCuentasViejas = () => {
    const usuarios = (mockHooks.users as { data: UserSummary[] }).data;
    mockHooks.users = ok(usuarios.map((u) => ({ ...u, createdAt: "2026-10-01T10:00:00Z" })));
  };
  /** Todos entraron ayer: sin «nadie entró» de por medio. */
  const conIngresosRecientes = () => {
    const usuarios = (mockHooks.users as { data: UserSummary[] }).data;
    mockHooks.users = ok(usuarios.map((u) => ({ ...u, lastSignInAt: "2026-12-07T10:00:00Z" })));
  };

  it("alertasProactivas: lista a los clientes con señales, con lo que las dispara y el enlace a su ficha", () => {
    conCuentasViejas();
    pintar();
    expect(screen.getByRole("heading", { name: "Alertas proactivas" })).toBeInTheDocument();
    // Beta: nadie entró desde hace 68 días y paga Courier sin usarlo, con Facturación regalada. Gamma: nadie entró y usa Facturación sin pagarla (oportunidad).
    // Alfa: solo nadie entró. Delta está en mora: no es riesgo.
    expect(filasDeAlertas()).toEqual([
      [
        "Beta",
        "nadie entró en 68 días · paga Courier (Shalom/Olva) y no lo usó en 30 días",
        "tiene Facturación Electrónica sin cobrar · ofrecer Facturación Electrónica",
      ],
      ["Gamma", "nadie entró en 68 días", "usa Facturación Electrónica sin pagarlo · ofrecer Facturación Electrónica"],
      ["Alfa", "nadie entró en 68 días", "—"],
    ]);
    expect(within(tablaAlertas()).getByRole("link", { name: "Gamma" })).toHaveAttribute("href", "/superadmin/clientes?ficha=c3");
  });

  it("una oportunidad sola también entra: Gamma, que paga y usa un add-on sin cobrarlo, sin ninguna señal de riesgo", () => {
    conIngresosRecientes();
    pintar();
    expect(filasDeAlertas()).toEqual([
      [
        "Beta",
        "paga Courier (Shalom/Olva) y no lo usó en 30 días",
        "tiene Facturación Electrónica sin cobrar · ofrecer Facturación Electrónica",
      ],
      ["Gamma", "—", "usa Facturación Electrónica sin pagarlo · ofrecer Facturación Electrónica"],
    ]);
  });

  it("addon-sin-uso solo cuenta con 30 días de cuenta: con el primer pago de hace 29 días Beta no sale por Courier; con 30 sí", () => {
    conIngresosRecientes();
    const conPrimerPago = (dia: string) => {
      const actual = (mockHooks.clients as { data: AdminClients }).data;
      mockHooks.clients = ok({ ...actual, clients: actual.clients.map((c) => (c.userId === "u2" ? { ...c, firstPaymentAt: dia } : c)) });
    };
    // Hoy es el 2026-12-08 en Lima.
    conPrimerPago("2026-11-09T10:00:00");
    const vista = pintar();
    expect(filasDeAlertas().find((f) => f[0] === "Beta")?.[1]).toBe("—");
    vista.unmount();
    conPrimerPago("2026-11-08T10:00:00");
    pintar();
    expect(filasDeAlertas().find((f) => f[0] === "Beta")?.[1]).toBe("paga Courier (Shalom/Olva) y no lo usó en 30 días");
  });

  it("sin ningún cliente con señales lo dice", () => {
    cargar([{ nombre: "Alfa" }], { sunat: [] });
    conIngresosRecientes();
    pintar();
    expect(screen.getByText("Ningún cliente con señales por ahora")).toBeInTheDocument();
    expect(screen.queryByText(/pueden faltar alertas/)).not.toBeInTheDocument();
  });

  it("un cliente recién dado de alta, que todavía no entró, no es una alerta (13 días no, 14 sí desde el alta)", () => {
    const creadosHace = (dias: number) => {
      const usuarios = (mockHooks.users as { data: UserSummary[] }).data;
      mockHooks.users = ok(usuarios.map((u) => ({ ...u, createdAt: new Date(NOW.getTime() - dias * 86_400_000).toISOString() })));
    };
    cargar([{ nombre: "Alfa" }], { sunat: [] });
    creadosHace(13);
    const vista = pintar();
    expect(screen.getByText("Ningún cliente con señales por ahora")).toBeInTheDocument();
    vista.unmount();
    creadosHace(14);
    pintar();
    expect(filasDeAlertas()).toEqual([["Alfa", "nadie entró en 14 días", "—"]]);
  });

  it("sinEmpresa: un cliente que paga sin empresa no deja el aviso «pueden faltar alertas» para siempre", () => {
    cargar([{ nombre: "Alfa" }], { sunat: [] });
    agregarSinEmpresa();
    conIngresosRecientes();
    pintar();
    expect(screen.getByText("Ningún cliente con señales por ahora")).toBeInTheDocument();
    expect(screen.queryByText(/pueden faltar alertas/)).not.toBeInTheDocument();
  });

  it("una empresa sin ningún usuario en la lista no dispara el aviso: ninguna fuente falló ni carga", () => {
    cargar([{ nombre: "Alfa" }], { sunat: [] });
    mockHooks.users = ok([]);
    pintar();
    expect(screen.getByText("Ningún cliente con señales por ahora")).toBeInTheDocument();
    expect(screen.queryByText(/pueden faltar alertas/)).not.toBeInTheDocument();
  });

  it("sinDatoNoSeMarca: con usuarios caído, «nadie entró» no genera alerta y se avisa que pueden faltar", () => {
    cargar([{ nombre: "Alfa" }], { sunat: [] });
    mockHooks.users = fallo(500);
    pintar();
    expect(screen.getByText("Ningún cliente con señales por ahora")).toBeInTheDocument();
    expect(screen.getByText(/pueden faltar alertas/)).toBeInTheDocument();
  });

  it("mientras una fuente carga no se marca ni se afirma nada: «Cargando señales…», sin «Ningún cliente» ni «pueden faltar»", () => {
    cargar([{ nombre: "Alfa" }], { sunat: [] });
    mockHooks.users = cargando();
    const vista = pintar();
    expect(screen.getByText("Cargando señales…")).toBeInTheDocument();
    expect(screen.queryByText("Ningún cliente con señales por ahora")).not.toBeInTheDocument();
    expect(screen.queryByText(/pueden faltar alertas/)).not.toBeInTheDocument();
    vista.unmount();

    // Cualquiera de las fuentes de las señales cuenta, también las que no son de esta regla (precios, SUNAT, uso).
    for (const fuente of ["planes", "sunat", "usage"] as const) {
      cargar([{ nombre: "Alfa" }], { sunat: [] });
      conIngresosRecientes();
      mockHooks[fuente] = cargando();
      const otra = pintar();
      expect(screen.getByText("Cargando señales…")).toBeInTheDocument();
      expect(screen.queryByText(/pueden faltar alertas/)).not.toBeInTheDocument();
      otra.unmount();
    }
  });

  it("al llegar la fuente se dice lo que hay: «Ningún cliente con señales» y, si todo llegó, ninguna nota", () => {
    cargar([{ nombre: "Alfa" }], { sunat: [] });
    conIngresosRecientes();
    mockHooks.planes = cargando();
    const vista = pintar();
    expect(screen.getByText("Cargando señales…")).toBeInTheDocument();
    mockHooks.planes = ok([{ id: "p1", name: "Plan Base", price: 99, durationInDays: 30 }]);
    repintar(vista);
    expect(screen.queryByText("Cargando señales…")).not.toBeInTheDocument();
    expect(screen.getByText("Ningún cliente con señales por ahora")).toBeInTheDocument();
    expect(screen.queryByText(/pueden faltar alertas/)).not.toBeInTheDocument();
  });

  it("las alertas que ya se pueden afirmar siguen a la vista mientras otra fuente carga, sin la nota de «faltan datos»", () => {
    conCuentasViejas();
    mockHooks.planes = cargando();
    pintar();
    expect(filasDeAlertas().map((f) => f[0])).toEqual(["Beta", "Gamma", "Alfa"]);
    expect(screen.queryByText("Cargando señales…")).not.toBeInTheDocument();
    expect(screen.queryByText(/pueden faltar alertas/)).not.toBeInTheDocument();
  });

  it("con una fuente caída y otra cargando se dice primero que carga; al terminar queda la nota de lo que falló", () => {
    cargar([{ nombre: "Alfa" }], { sunat: [] });
    mockHooks.users = fallo(500);
    mockHooks.planes = cargando();
    const vista = pintar();
    expect(screen.getByText("Cargando señales…")).toBeInTheDocument();
    expect(screen.queryByText(/pueden faltar alertas/)).not.toBeInTheDocument();
    mockHooks.planes = ok([{ id: "p1", name: "Plan Base", price: 99, durationInDays: 30 }]);
    repintar(vista);
    expect(screen.getByText("Ningún cliente con señales por ahora")).toBeInTheDocument();
    expect(screen.getByText(/pueden faltar alertas/)).toBeInTheDocument();
  });
});

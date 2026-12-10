/**
 * Tests: pestaña «Oportunidades» del superadmin (FEAT-37 T4-2) — add-ons de la red, las dos listas de alerta, las
 * oportunidades de venta con «Ofrecer», el Excel `addons_por_negocio` y las alertas proactivas. Desde T5-1 todo llega
 * en `network` y en las filas de `admin/insights`: acá se prueba que se pinta, se pagina y se exporta; cómo se calcula
 * (incluido D5-2, «con add-ons» por dueño) se prueba en ms-subscription. Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
}));

const mockOfrecer = ofrecerAddOn as jest.Mock;
const mockDescargar = descargarTabla as jest.Mock;

const NOW = new Date("2026-12-08T15:00:00Z");

const overview = (addOns = 98) => ({ mrr: { total: 900, plans: 700, addOns, extraRuc: 0 } }) as AdminOverview;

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

beforeEach(() => {
  mockOfrecer.mockReset().mockResolvedValue({ id: "o1" });
  mockDescargar.mockClear();
  data = base();
  publicar();
  mockHooks.overview = consultaOk(overview());
  mockHooks.offers = consultaOk([]);
});

const pintar = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <OportunidadesView now={NOW} />
    </QueryClientProvider>,
  );

const kpi = (nombre: string) => within(screen.getByRole("region", { name: nombre }));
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
    expect(sinCobrar.getByRole("link", { name: "Beta · Facturación Electrónica" })).toHaveAttribute("href", "/superadmin/clientes?ficha=c2");
    const noUsa = lista("Paga y no lo usa");
    expect(noUsa.getAllByRole("link").map((l) => l.textContent)).toEqual(["Beta · Courier (Shalom/Olva)"]);
    expect(noUsa.getByRole("link")).toHaveAttribute("href", "/superadmin/clientes?ficha=c2");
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
      "/superadmin/clientes?ficha=user%3Au99",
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
  const exportar = () => fireEvent.click(screen.getByRole("button", { name: "Exportar" }));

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
    expect(screen.getByRole("button", { name: "Exportar" })).toBeDisabled();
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
    expect(within(tablaAlertas()).getByRole("link", { name: "Gamma" })).toHaveAttribute("href", "/superadmin/clientes?ficha=c3");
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

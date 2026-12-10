/**
 * Tests: pestaña Integraciones del superadmin (FEAT-37 T4-3, tanda-4-diseno §7.1) — cuatro indicadores, las cuatro
 * tablas (Canales, Couriers, Pasarelas, Apps), «Servicios de Powip» (plan 11, tanda-3-diseno §5.2) y, al final, la
 * tarjeta de salud de Shopify. Datos inventados: las empresas y sus ids no existen.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { armarMonitor, type Servicios } from "@/lib/server/plataforma";
import { estadoFixture, SIN_PROBLEMAS, curier, volumenFixture } from "@/lib/server/__tests__/fixtures/monitor";
import PlataformaPage from "../plataforma/page";
import { IntegracionesView } from "../_components/IntegracionesView";

// El armado de la ruta trae axios; acá solo se usa `armarMonitor`, que no llama a nadie.
jest.mock("axios", () => ({ get: jest.fn() }));
const mockRedirect = jest.fn();
jest.mock("next/navigation", () => ({
  redirect: (...args: unknown[]) => mockRedirect(...args),
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { accessToken: "token-de-prueba" } }) }));
jest.mock("@/components/superadmin/ShopifyHealthCard", () => ({
  ShopifyHealthCard: ({ token }: { token?: string }) =>
    jest.requireActual<typeof import("react")>("react").createElement("div", { "data-testid": "shopify-card" }, `Salud de Shopify (${token})`),
}));

// «COD de la red» y «Señales de riesgo de la red» (T5-6) tienen sus pruebas en OperacionRed.test.tsx.
jest.mock("../_components/OperacionRed", () => ({
  OperacionRed: () => jest.requireActual<typeof import("react")>("react").createElement("div", { "data-testid": "operacion-red" }),
}));

const consulta = <T,>(data: T | undefined, over: Record<string, unknown> = {}) => ({
  data,
  isPending: data === undefined,
  isError: false,
  isFetching: false,
  error: null,
  refetch: jest.fn(),
  ...over,
});
const falla = (status: number, mensaje?: string) =>
  consulta(undefined, {
    isPending: false,
    isError: true,
    error: { response: { status, data: mensaje ? { error: mensaje } : undefined } },
  });

const mockHooks: { monitor: ReturnType<typeof consulta>; servicios: ReturnType<typeof consulta>; companies: ReturnType<typeof consulta> } = {
  monitor: consulta(undefined),
  servicios: consulta(undefined),
  companies: consulta(undefined),
};
jest.mock("@/hooks/useSuperadminData", () => ({
  useMonitor: () => mockHooks.monitor,
  useServicios: () => mockHooks.servicios,
  useSuperadminCompanies: () => mockHooks.companies,
}));

const HOY = new Date("2026-12-09T15:00:00Z");

const monitorDe = (over: Parameters<typeof volumenFixture>[0] = {}, estado = estadoFixture(), problemas = SIN_PROBLEMAS) => ({
  generadoEn: "2026-12-09T15:00:00.000Z",
  monitor: armarMonitor(volumenFixture(over), estado, problemas, HOY),
});

const SERVICIOS: Servicios = {
  generadoEn: "2026-12-09T15:42:00.000Z",
  servicios: [
    { id: "auth", nombre: "auth", estado: "ok", ms: 90 },
    { id: "subscription", nombre: "suscripciones", estado: "ok", ms: 120 },
    { id: "company", nombre: "empresas", estado: "ok", ms: 110 },
    { id: "ventas", nombre: "ventas", estado: "ok", ms: 180 },
    { id: "logistics", nombre: "logística", estado: "ok", ms: 150 },
    { id: "products", nombre: "productos", estado: "ok", ms: 140 },
    { id: "integrations", nombre: "integraciones", estado: "lento", ms: 2100 },
    { id: "courier", nombre: "courier", estado: "sin-configurar", ms: null },
    { id: "sunat", nombre: "sunat", estado: "caido", ms: null, detalle: "no respondió en 3 s", causa: "tiempo" },
    { id: "gateway", nombre: "gateway", estado: "caido", ms: null, detalle: "respondió 503", causa: "http" },
  ],
  problemas: {
    sunat: {
      ok: true,
      data: {
        sinEnviar: { count7d: 0, oldest: null, empresas: [], masViejos: 38 },
        rechazados: { count24h: 1, count7d: 2, empresas: [{ companyId: "c-2", count: 2 }] },
      },
    },
    integraciones: {
      ok: true,
      data: {
        shalomNoResponde: {
          count24h: 3,
          count7d: 5,
          oldest: "2026-12-06T15:00:00.000Z",
          empresas: [
            { companyId: "c-1", count24h: 2, count7d: 3 },
            { companyId: "c-3", count24h: 1, count7d: 2 },
          ],
        },
        shalomRastreo: { count7d: 45 },
        olva: { count24h: 0, count7d: 1, oldest: "2026-12-04T15:00:00.000Z", empresas: [{ companyId: "c-1", count24h: 0, count7d: 1 }] },
        flow: { cuarentena: 1, oldest: "2026-12-08T15:00:00.000Z" },
      },
    },
    ventasStock: { ok: true, data: { count: 0, oldest: null } },
    logisticaStock: { ok: true, data: { count: 0, oldest: null } },
  },
};

const EMPRESAS = [
  { id: "c-1", name: "Empresa Uno", userId: "u1" },
  { id: "c-2", name: "Empresa Dos", userId: "u2" },
];

const pintar = () =>
  render(
    <TooltipProvider>
      <IntegracionesView now={HOY} />
    </TooltipProvider>,
  );

const tabla = (nombre: string) => screen.getByRole("table", { name: nombre });
const filaDe = (t: HTMLElement, nombre: string): HTMLElement => {
  const fila = within(t).getByText(nombre).closest("tr");
  if (!fila) throw new Error(`no hay fila ${nombre}`);
  return fila;
};
/** Los «?» salen pegados al texto de la celda: acá no cuentan. */
const celdas = (fila: HTMLElement) => within(fila).getAllByRole("cell").map((c) => (c.textContent ?? "").replace(/\?$/, ""));
const encabezados = (t: HTMLElement) => within(t).getAllByRole("columnheader").map((c) => (c.textContent ?? "").replace(/\?$/, ""));
/** Abre el «?» y devuelve lo que dice. */
async function textoDelTip(boton: HTMLElement): Promise<string> {
  fireEvent.focus(boton);
  const tip = await screen.findByRole("tooltip");
  return tip.textContent ?? "";
}

beforeEach(() => {
  jest.clearAllMocks();
  mockHooks.monitor = consulta(monitorDe());
  mockHooks.servicios = consulta(SERVICIOS);
  mockHooks.companies = consulta(EMPRESAS);
});

describe("indicadores", () => {
  it("muestra los cuatro indicadores del jefe con sus subtítulos", () => {
    pintar();
    const activas = screen.getByRole("region", { name: "Integraciones activas" });
    expect(within(activas).getByText("13")).toBeInTheDocument();
    expect(within(activas).getByText("canales, couriers y pagos")).toBeInTheDocument();
    const pedidos = screen.getByRole("region", { name: "Pedidos procesados" });
    expect(within(pedidos).getByText("30 d: 1,000")).toBeInTheDocument();
    expect(within(pedidos).getByText("toda la red")).toBeInTheDocument();
    const gmv = screen.getByRole("region", { name: "GMV procesado" });
    expect(within(gmv).getByText("S/ 250,000")).toBeInTheDocument();
    expect(within(gmv).getByText("ticket prom. S/ 250")).toBeInTheDocument();
    const pagos = screen.getByRole("region", { name: "Transacciones de pago" });
    expect(within(pagos).getByText("150")).toBeInTheDocument();
    expect(within(pagos).getByText("comisión POWIP S/ 150.75")).toBeInTheDocument();
  });
});

describe("las cuatro tablas", () => {
  it("catalogoEnLaPantalla: cada tabla con las columnas del jefe y sus filas en el orden del dibujo", () => {
    pintar();
    const canales = tabla("Canales / Ecommerce");
    expect(encabezados(canales)).toEqual(["Integración", "Tiendas", "Pedidos 30 d", "Ventas (GMV)", "Ticket prom.", "Uptime", "Estado"]);
    expect(within(canales).getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[0].textContent)).toEqual([
      "🛍️Shopify",
      "🎵TikTok Shop",
      "💬WhatsApp API",
      "🛒Mercado Libre",
      "📱Meta (FB/IG)",
      "🔴Powip Live",
      "🤖YaVendió",
      "📊Google Sheets",
    ]);
    const couriers = tabla("Couriers");
    expect(encabezados(couriers)).toEqual(["Courier", "Tiendas", "Envíos 30 d", "Entregados", "Devoluciones", "Estado"]);
    expect(within(couriers).getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[0].textContent)).toEqual([
      "🚚Shalom",
      "📦Olva Courier",
      "🏍️Mercourier",
      "📮Dinsides",
      "🚛Aliclik",
      "🛵Indriver",
    ]);
    const pagos = tabla("Pasarelas de pago");
    expect(encabezados(pagos)).toEqual(["Pasarela", "Transacciones 30 d", "Monto procesado", "Comisión POWIP", "Uptime", "Estado"]);
    expect(within(pagos).getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[0].textContent)).toEqual([
      "⚡POWIP Payment",
      "💳Mercado Pago",
      "💳Culqi",
      "📲Yape / Plin (QR)",
    ]);
    const apps = tabla("Integraciones de partners & apps");
    expect(encabezados(apps)).toEqual(["Integración", "Qué hace", "Negocios usándola", "Estado"]);
    expect(celdas(filaDe(apps, "EVA Courier"))).toEqual(["🛵EVA Courier", "Courier partner (same-day Lima)", "4", "Operativo"]);
  });

  it("las secciones salen en el orden del dibujo: indicadores, canales, couriers, pasarelas, apps, servicios, operación de red (T5-6) y Shopify al final", () => {
    pintar();
    const orden = [
      screen.getByRole("region", { name: "Integraciones activas" }),
      tabla("Canales / Ecommerce"),
      tabla("Couriers"),
      tabla("Pasarelas de pago"),
      tabla("Integraciones de partners & apps"),
      screen.getByRole("region", { name: "Servicios de Powip" }),
      screen.getByTestId("operacion-red"),
      screen.getByTestId("shopify-card"),
    ];
    for (let i = 1; i < orden.length; i += 1) {
      expect(orden[i - 1].compareDocumentPosition(orden[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(screen.getByTestId("shopify-card")).toHaveTextContent("Salud de Shopify (token-de-prueba)");
  });

  it("canales: tiendas, pedidos, GMV, ticket, uptime y estado de cada fila, con «—» donde no hay dato", () => {
    pintar();
    const canales = tabla("Canales / Ecommerce");
    expect(celdas(filaDe(canales, "Shopify"))).toEqual(["🛍️Shopify", "12", "420", "S/ 105,000", "S/ 250", "99.8 %", "Operativo"]);
    expect(celdas(filaDe(canales, "Google Sheets"))).toEqual(["📊Google Sheets", "5", "0", "S/ 0", "—", "99.8 %", "Operativo"]);
  });

  it("couriers: envíos, entregados y devoluciones en porcentaje, con un decimal", () => {
    pintar();
    const couriers = tabla("Couriers");
    expect(celdas(filaDe(couriers, "Shalom"))).toEqual(["🚚Shalom", "7", "420", "90.0 %", "7.5 %", "Operativo"]);
    expect(celdas(filaDe(couriers, "Aliclik"))).toEqual(["🚛Aliclik", "0", "0", "—", "—", "Operativo"]);
  });

  it("pasarelas: transacciones, monto, comisión («—» si es null) y uptime; Yape con el suyo", () => {
    pintar();
    const pagos = tabla("Pasarelas de pago");
    expect(celdas(filaDe(pagos, "Mercado Pago"))).toEqual(["💳Mercado Pago", "120", "S/ 30,000", "S/ 150.75", "99.9 %", "Operativo"]);
    expect(celdas(filaDe(pagos, "Yape / Plin (QR)"))).toEqual(["📲Yape / Plin (QR)", "30", "S/ 1,250.50", "—", "99.8 %", "Nuevo"]);
  });

  it("proximamenteConGuionesYAtenuada: las filas Próximamente muestran «—» en todos los números, con su pastilla, y van atenuadas", () => {
    pintar();
    const tiktok = filaDe(tabla("Canales / Ecommerce"), "TikTok Shop");
    expect(celdas(tiktok)).toEqual(["🎵TikTok Shop", "—", "—", "—", "—", "—", "Próximamente"]);
    expect(tiktok).toHaveClass("opacity-60");
    const indriver = filaDe(tabla("Couriers"), "Indriver");
    expect(celdas(indriver)).toEqual(["🛵Indriver", "—", "—", "—", "—", "Próximamente"]);
    expect(indriver).toHaveClass("opacity-60");
    expect(celdas(filaDe(tabla("Pasarelas de pago"), "Culqi"))).toEqual(["💳Culqi", "—", "—", "—", "—", "Próximamente"]);
    expect(celdas(filaDe(tabla("Integraciones de partners & apps"), "Klaviyo"))).toEqual([
      "📧Klaviyo",
      "Email & SMS marketing",
      "—",
      "Próximamente",
    ]);
    // Las filas que existen no se atenúan.
    expect(filaDe(tabla("Canales / Ecommerce"), "Shopify")).not.toHaveClass("opacity-60");
  });

  it("no hay botones Aprobar ni Reconectar, ni las notas de pie del dibujo", () => {
    pintar();
    expect(screen.queryByRole("button", { name: /Aprobar|Reconectar/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/en camino/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Solo POWIP Payment genera comisión/)).not.toBeInTheDocument();
  });

  it("devolucionesEnRojoSobre10: en rojo solo si lo que se ve pasa de 10,0 %; 0,1004 se ve «10.0 %» y no va en rojo, 0,1010 se ve «10.1 %» y sí", () => {
    mockHooks.monitor = consulta(
      monitorDe({
        couriers: [
          curier("shalom", { returnedPct: 0.1234 }),
          curier("olva", { returnedPct: 0.1 }),
          curier("mercourier", { returnedPct: 0.1004 }),
          curier("dinsides", { returnedPct: 0.101 }),
          curier("aliclik", { returnedPct: null }),
        ] as never,
      }),
    );
    pintar();
    const couriers = tabla("Couriers");
    // El rojo va en el número de la celda, no en toda la columna.
    const devoluciones = (nombre: string) => within(within(filaDe(couriers, nombre)).getAllByRole("cell")[4]).getByText(/%|—/);
    expect(devoluciones("Shalom")).toHaveTextContent("12.3 %");
    expect(devoluciones("Shalom")).toHaveClass("text-pc-bad");
    expect(devoluciones("Olva Courier")).toHaveTextContent("10.0 %");
    expect(devoluciones("Olva Courier")).not.toHaveClass("text-pc-bad");
    expect(devoluciones("Mercourier")).toHaveTextContent("10.0 %");
    expect(devoluciones("Mercourier")).not.toHaveClass("text-pc-bad");
    expect(devoluciones("Dinsides")).toHaveTextContent("10.1 %");
    expect(devoluciones("Dinsides")).toHaveClass("text-pc-bad");
    expect(devoluciones("Aliclik")).toHaveTextContent("—");
    expect(devoluciones("Aliclik")).not.toHaveClass("text-pc-bad");
  });

  it("«además N leads» sale en el InfoTip de los pedidos de cada canal", async () => {
    pintar();
    const fila = filaDe(tabla("Canales / Ecommerce"), "Shopify");
    const boton = within(fila).getByRole("button", { name: "Qué significa Pedidos de Shopify" });
    expect(await textoDelTip(boton)).toContain("además 12 leads");
  });
});

describe("uptime", () => {
  it("se muestra con piso a un decimal: 0,9996 es «99.9 %» y no «100.0 %»; 1 es «100.0 %»", () => {
    mockHooks.monitor = consulta(
      monitorDe({ mercadoPagoUptime: { calls30d: 900, uptime30d: 0.9996, measuringSince: null, calls24h: 20, degraded24h: false } }, estadoFixture({}, { shopify: { uptime30d: 1 }, yavendio: { uptime30d: 0.57 } })),
    );
    pintar();
    const canales = tabla("Canales / Ecommerce");
    expect(celdas(filaDe(canales, "Shopify"))[5]).toBe("100.0 %");
    // 0,57 × 1000 da 569,99… en coma flotante: el piso no puede comerse un décimo.
    expect(celdas(filaDe(canales, "YaVendió"))[5]).toBe("57.0 %");
    expect(celdas(filaDe(tabla("Pasarelas de pago"), "Mercado Pago"))[4]).toBe("99.9 %");
  });

  it("sinUptimeMuestraGuion (pantalla): con menos de 20 llamadas o sin proveedor que medir, «—», nunca 0 ni 100", () => {
    mockHooks.monitor = consulta(monitorDe({}, estadoFixture({}, { shopify: { uptime30d: null, calls30d: 4 } })));
    pintar();
    const canales = tabla("Canales / Ecommerce");
    expect(celdas(filaDe(canales, "Shopify"))[5]).toBe("—");
    // Powip Live no llama a ningún proveedor.
    expect(celdas(filaDe(canales, "Powip Live"))[5]).toBe("—");
    expect(canales.textContent).not.toMatch(/\b0\.0 %/);
  });

  it("midiendoDesdeVisible: con menos de 30 días de datos el porcentaje sale con «· midiendo desde dd-MM» en la celda", () => {
    mockHooks.monitor = consulta(
      monitorDe({}, estadoFixture({}, { yavendio: { measuringSince: "2026-12-04" }, gmoney: { measuringSince: "2026-11-27" } })),
    );
    pintar();
    const canales = tabla("Canales / Ecommerce");
    expect(celdas(filaDe(canales, "YaVendió"))[5]).toBe("99.8 % · midiendo desde 04-12");
    expect(celdas(filaDe(tabla("Pasarelas de pago"), "Yape / Plin (QR)"))[4]).toBe("99.8 % · midiendo desde 27-11");
    // Las que ya tienen 30 días de datos no dicen nada.
    expect(celdas(filaDe(canales, "Shopify"))[5]).toBe("99.8 %");
  });

  it("el InfoTip también dice «midiendo desde el dd-MM» cuando hay menos de 30 días de datos", async () => {
    mockHooks.monitor = consulta(monitorDe({}, estadoFixture({}, { yavendio: { measuringSince: "2026-12-04" } })));
    pintar();
    const fila = filaDe(tabla("Canales / Ecommerce"), "YaVendió");
    const texto = await textoDelTip(within(fila).getByRole("button", { name: "Qué significa Uptime de YaVendió" }));
    expect(texto).toContain("midiendo desde el 04-12");
  });

  it("WhatsApp API y Meta dicen que comparten la API de Meta y el uptime", async () => {
    pintar();
    const canales = tabla("Canales / Ecommerce");
    expect(celdas(filaDe(canales, "WhatsApp API"))[5]).toBe(celdas(filaDe(canales, "Meta (FB/IG)"))[5]);
    const boton = within(filaDe(canales, "WhatsApp API")).getByRole("button", { name: "Qué significa Uptime de WhatsApp API" });
    expect(await textoDelTip(boton)).toContain("WhatsApp API y Meta comparten la API de Meta: el uptime es el mismo");
    // Shopify no comparte nada: su celda no lleva ese aviso.
    expect(within(filaDe(canales, "Shopify")).queryByRole("button", { name: /Uptime de Shopify/ })).not.toBeInTheDocument();
  });

  it("el encabezado «Uptime» explica que un 429 cuenta como falla", async () => {
    pintar();
    const encabezado = within(tabla("Canales / Ecommerce")).getByRole("columnheader", { name: /Uptime/ });
    const texto = await textoDelTip(within(encabezado).getByRole("button", { name: "Qué significa Uptime" }));
    expect(texto).toContain("cuenta como falla: sin respuesta, timeout, 5xx o 429");
  });
});

describe("estado de cada fila", () => {
  it("las pastillas dicen Operativo, Nuevo, Con fallas o Próximamente, con texto y no solo color", () => {
    mockHooks.monitor = consulta(monitorDe({}, estadoFixture({}, { shopify: { degraded24h: true, calls24h: 31 } })));
    pintar();
    const canales = tabla("Canales / Ecommerce");
    expect(celdas(filaDe(canales, "Shopify"))[6]).toBe("Con fallas");
    expect(celdas(filaDe(canales, "YaVendió"))[6]).toBe("Operativo");
    expect(celdas(filaDe(tabla("Couriers"), "Dinsides"))[5]).toBe("Nuevo");
    expect(celdas(filaDe(canales, "TikTok Shop"))[6]).toBe("Próximamente");
  });

  it("«Con fallas» dice cuál de las dos reglas la marcó", async () => {
    mockHooks.monitor = consulta(
      monitorDe(
        {},
        estadoFixture({}, { shalom: { degraded24h: true, calls24h: 22 } }),
        { ...SIN_PROBLEMAS, shalomNoResponde: { ...SIN_PROBLEMAS.shalomNoResponde, count24h: 3 } },
      ),
    );
    pintar();
    const fila = filaDe(tabla("Couriers"), "Shalom");
    const texto = await textoDelTip(within(fila).getByRole("button", { name: "Qué significa Con fallas en Shalom" }));
    expect(texto).toContain("Shalom no respondió 3 veces en las últimas 24 h");
    expect(texto).toContain("Uptime de las últimas 24 h menor que 95 % (22 llamadas)");
  });
});

describe("bloqueCaidoNoTapaLosDemas", () => {
  it("ms-integrations caído: sus secciones dicen «No se pudo leer ms-integrations» con Reintentar y lo de ms-ventas se ve", () => {
    const refetch = jest.fn();
    mockHooks.monitor = consulta(
      { generadoEn: "2026-12-09T15:00:00.000Z", monitor: armarMonitor(volumenFixture(), null, null, HOY) },
      { refetch },
    );
    pintar();
    const canales = screen.getByRole("region", { name: "Canales / Ecommerce" });
    expect(within(canales).getByText(/No se pudo leer ms-integrations/)).toBeInTheDocument();
    fireEvent.click(within(canales).getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalledTimes(1);
    // Lo que llegó de ms-ventas sigue a la vista; lo que no, en «—».
    const shopify = celdas(filaDe(tabla("Canales / Ecommerce"), "Shopify"));
    expect(shopify.slice(1, 5)).toEqual(["—", "420", "S/ 105,000", "S/ 250"]);
    expect(celdas(filaDe(tabla("Pasarelas de pago"), "Mercado Pago"))[1]).toBe("120");
    expect(celdas(filaDe(tabla("Pasarelas de pago"), "Yape / Plin (QR)")).slice(1, 4)).toEqual(["—", "—", "—"]);
    // Los indicadores que dependen de los dos se quedan en «—» y los de ms-ventas se ven.
    expect(within(screen.getByRole("region", { name: "Transacciones de pago" })).getByText("—")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Pedidos procesados" })).getByText("30 d: 1,000")).toBeInTheDocument();
    // El resto de la página sigue.
    expect(screen.getByRole("region", { name: "Servicios de Powip" })).toBeInTheDocument();
    expect(screen.getByTestId("shopify-card")).toBeInTheDocument();
  });

  it("ms-ventas caído: solo caen las secciones que lo leen; las apps, que son de ms-integrations, quedan sin aviso", () => {
    mockHooks.monitor = consulta({ generadoEn: "2026-12-09T15:00:00.000Z", monitor: armarMonitor(null, estadoFixture(), SIN_PROBLEMAS, HOY) });
    pintar();
    expect(within(screen.getByRole("region", { name: "Canales / Ecommerce" })).getByText(/No se pudo leer ms-ventas/)).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Couriers" })).getByText(/No se pudo leer ms-ventas/)).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Pasarelas de pago" })).getByText(/No se pudo leer ms-ventas/)).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Integraciones de partners & apps" })).queryByText(/No se pudo leer/)).not.toBeInTheDocument();
    expect(celdas(filaDe(tabla("Canales / Ecommerce"), "Shopify")).slice(1, 5)).toEqual(["12", "—", "—", "—"]);
    expect(celdas(filaDe(tabla("Integraciones de partners & apps"), "EVA Courier"))[2]).toBe("4");
  });

  it("si cae la ruta entera del monitor, la pantalla lo dice con Reintentar y los servicios y Shopify siguen", () => {
    const refetch = jest.fn();
    mockHooks.monitor = falla(500);
    mockHooks.monitor.refetch = refetch;
    pintar();
    expect(screen.getByText("No se pudo leer el monitor de integraciones")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "Servicios de Powip" })).toBeInTheDocument();
    expect(screen.getByTestId("shopify-card")).toBeInTheDocument();
  });

  it("sin permiso (403) lo dice y no ofrece reintentar", () => {
    mockHooks.monitor = falla(403);
    pintar();
    expect(screen.getByText("Tu cuenta no tiene permiso para ver el monitor de integraciones")).toBeInTheDocument();
  });
});

describe("Servicios de Powip", () => {
  const region = () => screen.getByRole("region", { name: "Servicios de Powip" });

  it("lista cada servicio con su estado en texto y la hora de lo que se está viendo", () => {
    pintar();
    expect(within(region()).getByText("actualizado 10:42")).toBeInTheDocument();
    const lista = within(region()).getByRole("list", { name: "Servicios" });
    const item = (nombre: string) => within(lista).getByText(nombre, { selector: "span" }).closest("li") as HTMLElement;
    expect(item("ventas")).toHaveTextContent("responde · 180 ms");
    expect(item("integraciones")).toHaveTextContent("lento · 2.1 s");
    expect(item("sunat")).toHaveTextContent("NO RESPONDE (3 s)");
    expect(item("gateway")).toHaveTextContent("NO RESPONDE · respondió 503");
    expect(item("courier")).toHaveTextContent("sin configurar");
    expect(within(lista).getAllByRole("listitem")).toHaveLength(10);
  });

  it("problemas abiertos con la regla de cada bloque: SUNAT, Shalom, Olva, Flow y Stock", () => {
    pintar();
    const problemas = within(region()).getByRole("list", { name: "Problemas abiertos" });
    const sunat = within(problemas).getByText("SUNAT", { selector: "span" }).closest("li") as HTMLElement;
    expect(sunat).toHaveTextContent("0 sin enviar en 7 días · 2 rechazados en 7 días (1 en 24 h)");
    expect(sunat).toHaveTextContent("38 más viejos sin cerrar");
    const shalom = within(problemas).getByText("Shalom", { selector: "span" }).closest("li") as HTMLElement;
    expect(shalom).toHaveTextContent("no respondió 3 veces en 24 h (2 empresas)");
    expect(shalom).toHaveTextContent("Desde hace 3 días");
    expect(shalom).toHaveTextContent("rastreo con error: 45 en 7 días (se reintenta solo)");
    const olva = within(problemas).getByText("Olva", { selector: "span" }).closest("li") as HTMLElement;
    expect(olva).toHaveTextContent("0 envíos fallidos en 24 h · 1 en 7 días");
    expect(within(problemas).getByText("Flow", { selector: "span" }).closest("li")).toHaveTextContent("1 aviso en cuarentena");
    expect(within(problemas).getByText("Stock", { selector: "span" }).closest("li")).toHaveTextContent("0 · sin cola");
  });

  it("separadorDecimalUnico: «lento» usa punto como los porcentajes, nunca coma", () => {
    mockHooks.servicios = consulta({
      ...SERVICIOS,
      servicios: [
        { id: "auth", nombre: "auth", estado: "lento", ms: 1501 },
        { id: "ventas", nombre: "ventas", estado: "lento", ms: 12_340 },
      ],
    });
    pintar();
    const lista = within(region()).getByRole("list", { name: "Servicios" });
    expect(lista).toHaveTextContent("lento · 1.5 s");
    expect(lista).toHaveTextContent("lento · 12.3 s");
    expect(lista.textContent).not.toMatch(/\d,\d s/);
  });

  it.each([
    ["SUNAT", /Se mira en ms-sunat: sunat_outbox \(estado FAILED\) y sunat_document \(cdr_status REJECTED\)\./],
    ["Shalom", /Se mira en ms-integrations: avisos shalom\.provider_down de wa_in_app_notifications; el rastreo con error, en shalom_shipments \(sync_error\)\./],
    ["Olva", /Se mira en ms-integrations: olva_shipments con status FAILED\./],
    ["Flow", /Se mira en ms-integrations: flow_processed_event con state QUARANTINED\./],
    ["Stock", /Se mira en ms-ventas: order_stock_outbox; y en ms-logistics: order_stock_state_outbox\./],
  ])("cadaProblemaDiceDondeSeMira: %s lleva su «Se mira en …» junto a lo que es (tanda-3 §4.3)", (bloque, texto) => {
    pintar();
    const problemas = within(region()).getByRole("list", { name: "Problemas abiertos" });
    const fila = within(problemas).getByText(bloque, { selector: "span" }).closest("li") as HTMLElement;
    // Una sola línea: lo que es y dónde se mira van en el mismo párrafo.
    const parrafo = within(fila).getByText(texto);
    expect(parrafo.tagName).toBe("P");
    expect(parrafo.textContent?.split(" Se mira en ")).toHaveLength(2);
  });

  describe("rechazadosDeSunatDicenDesdeCuando", () => {
    const conRechazados = (rechazados: Record<string, unknown>) => {
      const base = SERVICIOS.problemas.sunat;
      if (!base.ok) throw new Error("el dato de prueba de SUNAT debe estar leído");
      mockHooks.servicios = consulta({
        ...SERVICIOS,
        problemas: { ...SERVICIOS.problemas, sunat: { ok: true, data: { ...base.data, rechazados: { ...base.data.rechazados, ...rechazados } } } },
      });
      pintar();
      return within(region()).getByText("SUNAT", { selector: "span" }).closest("li") as HTMLElement;
    };

    it("con `oldest` dice «desde hace X» del más viejo rechazado, como la línea de sin enviar", () => {
      // HOY es 2026-12-09 15:00 UTC.
      const sunat = conRechazados({ oldest: "2026-12-07T15:00:00.000Z" });
      expect(sunat).toHaveTextContent("Lo más viejo rechazado, desde hace 2 días");
      expect(sunat).not.toHaveTextContent("Lo más viejo sin enviar");
    });

    it("con rechazados y sin enviar viejos salen las dos líneas, cada una con lo suyo", () => {
      const base = SERVICIOS.problemas.sunat;
      if (!base.ok) throw new Error("el dato de prueba de SUNAT debe estar leído");
      mockHooks.servicios = consulta({
        ...SERVICIOS,
        problemas: {
          ...SERVICIOS.problemas,
          sunat: {
            ok: true,
            data: {
              ...base.data,
              sinEnviar: { ...base.data.sinEnviar, oldest: "2026-12-08T15:00:00.000Z" },
              rechazados: { ...base.data.rechazados, oldest: "2026-12-05T15:00:00.000Z" },
            },
          },
        },
      });
      pintar();
      const sunat = within(region()).getByText("SUNAT", { selector: "span" }).closest("li") as HTMLElement;
      expect(sunat).toHaveTextContent("Lo más viejo sin enviar, desde hace 1 día");
      expect(sunat).toHaveTextContent("Lo más viejo rechazado, desde hace 4 días");
    });

    it.each([
      ["sin el dato", {}],
      ["en null", { oldest: null }],
      ["con un texto que no es fecha", { oldest: "ayer" }],
    ])("%s: no sale la línea, no hay error y lo demás de SUNAT sigue", (_caso, extra) => {
      const sunat = conRechazados(extra);
      expect(sunat).not.toHaveTextContent("Lo más viejo rechazado");
      expect(sunat).not.toHaveTextContent("NaN");
      expect(sunat).toHaveTextContent("0 sin enviar en 7 días · 2 rechazados en 7 días (1 en 24 h)");
      expect(within(region()).queryByText(/No se pudo leer/)).not.toBeInTheDocument();
    });
  });

  it("el stock con mensajes sin publicar dice cuántos hay en ventas y en logística, y desde cuándo", () => {
    mockHooks.servicios = consulta({
      ...SERVICIOS,
      problemas: {
        ...SERVICIOS.problemas,
        ventasStock: { ok: true, data: { count: 4, oldest: "2026-12-09T14:00:00.000Z" } },
        logisticaStock: { ok: true, data: { count: 1, oldest: "2026-12-09T14:30:00.000Z" } },
      },
    });
    pintar();
    const stock = within(region()).getByText("Stock", { selector: "span" }).closest("li") as HTMLElement;
    expect(stock).toHaveTextContent("ventas 4 · logística 1");
    expect(stock).toHaveTextContent("desde hace 1 h");
  });

  it("bloqueConErrorMuestraReintentar: un bloque de problemas caído dice «No se pudo leer …» con Reintentar y los demás se ven", () => {
    const refetch = jest.fn();
    mockHooks.servicios = consulta(
      { ...SERVICIOS, problemas: { ...SERVICIOS.problemas, sunat: { ok: false }, integraciones: { ok: false } } },
      { refetch },
    );
    pintar();
    const problemas = within(region()).getByRole("list", { name: "Problemas abiertos" });
    const sunat = within(problemas).getByText("SUNAT", { selector: "span" }).closest("li") as HTMLElement;
    expect(sunat).toHaveTextContent("No se pudo leer SUNAT");
    fireEvent.click(within(sunat).getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalledTimes(1);
    // Shalom, Olva y Flow salen de ms-integrations: cae todo ese bloque.
    expect(within(problemas).getByText(/No se pudo leer integraciones/)).toBeInTheDocument();
    // Stock sigue.
    expect(within(problemas).getByText("Stock", { selector: "span" }).closest("li")).toHaveTextContent("0 · sin cola");
    // Y la lista de servicios también.
    expect(within(region()).getByRole("list", { name: "Servicios" })).toBeInTheDocument();
  });

  it("verEmpresasLlevaALaFicha: «Ver empresas» despliega la lista con cuántos casos y cada empresa lleva a su ficha", () => {
    pintar();
    const shalom = within(region()).getByText("Shalom", { selector: "span" }).closest("li") as HTMLElement;
    expect(within(shalom).queryByRole("link")).not.toBeInTheDocument();
    fireEvent.click(within(shalom).getByRole("button", { name: "Ver empresas" }));
    const uno = within(shalom).getByRole("link", { name: "Empresa Uno" });
    expect(uno).toHaveAttribute("href", "/superadmin/clientes?ficha=c-1");
    expect(within(uno.closest("li") as HTMLElement).getByText(/2 en 24 h · 3 en 7 días/)).toBeInTheDocument();
    // Una empresa que no está en la lista de empresas se muestra con un nombre corto, sin inventar uno.
    expect(within(shalom).getByRole("link", { name: "Empresa c-3" })).toHaveAttribute("href", "/superadmin/clientes?ficha=c-3");
    // Se puede volver a cerrar.
    fireEvent.click(within(shalom).getByRole("button", { name: "Ocultar empresas" }));
    expect(within(shalom).queryByRole("link")).not.toBeInTheDocument();
  });

  it("SUNAT despliega las empresas de rechazados y de sin enviar, cada una con lo suyo", () => {
    pintar();
    const sunat = within(region()).getByText("SUNAT", { selector: "span" }).closest("li") as HTMLElement;
    fireEvent.click(within(sunat).getByRole("button", { name: "Ver empresas" }));
    const dos = within(sunat).getByRole("link", { name: "Empresa Dos" });
    expect(dos).toHaveAttribute("href", "/superadmin/clientes?ficha=c-2");
    expect(within(dos.closest("li") as HTMLElement).getByText(/2 rechazados/)).toBeInTheDocument();
  });

  it("un bloque sin empresas no ofrece «Ver empresas»", () => {
    pintar();
    const flow = within(region()).getByText("Flow", { selector: "span" }).closest("li") as HTMLElement;
    expect(within(flow).queryByRole("button", { name: "Ver empresas" })).not.toBeInTheDocument();
  });

  it("si ms-auth no responde, la sección lo dice con el texto de la ruta y ofrece Reintentar; los indicadores siguen", () => {
    const refetch = jest.fn();
    mockHooks.servicios = falla(503, "No se pudo validar la sesión: ms-auth no responde");
    mockHooks.servicios.refetch = refetch;
    pintar();
    expect(within(region()).getByText("No se pudo leer los servicios de Powip")).toBeInTheDocument();
    expect(within(region()).getByText("No se pudo validar la sesión: ms-auth no responde")).toBeInTheDocument();
    fireEvent.click(within(region()).getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "Integraciones activas" })).toBeInTheDocument();
  });
});

describe("avisoDeServiciosVaAlLugar: el Resumen manda a /superadmin/integraciones#servicios", () => {
  const scrollIntoView = jest.fn();
  const original = Element.prototype.scrollIntoView;

  beforeEach(() => {
    scrollIntoView.mockClear();
    Element.prototype.scrollIntoView = scrollIntoView;
  });
  afterEach(() => {
    Element.prototype.scrollIntoView = original;
    window.location.hash = "";
  });

  const pintarConMonitor = (monitor: ReturnType<typeof consulta>) => {
    mockHooks.monitor = monitor;
    return render(
      <TooltipProvider>
        <IntegracionesView now={HOY} />
      </TooltipProvider>,
    );
  };

  it("con #servicios y el monitor ya cargado, baja a la sección de servicios una vez", () => {
    window.location.hash = "#servicios";
    pintar();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole("region", { name: "Servicios de Powip" }));
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });
  });

  it("si el monitor llega después, baja cuando llega (no antes) y no vuelve a bajar con las recargas siguientes", () => {
    window.location.hash = "#servicios";
    const { rerender } = pintarConMonitor(consulta<ReturnType<typeof monitorDe>>(undefined));
    expect(scrollIntoView).not.toHaveBeenCalled();

    const otraVez = (monitor: ReturnType<typeof consulta>) => {
      mockHooks.monitor = monitor;
      rerender(
        <TooltipProvider>
          <IntegracionesView now={HOY} />
        </TooltipProvider>,
      );
    };
    otraVez(consulta(monitorDe()));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole("region", { name: "Servicios de Powip" }));

    // Recargas con datos, y hasta un monitor que se vacía y vuelve: la pantalla no salta otra vez.
    otraVez(consulta(monitorDe(), { isFetching: true }));
    otraVez(consulta<ReturnType<typeof monitorDe>>(undefined));
    otraVez(consulta(monitorDe()));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it.each(["", "#otra-cosa", "#Servicios"])("sin #servicios (hash «%s») no se mueve nada", (hash) => {
    window.location.hash = hash;
    pintar();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});

describe("plataformaRedirige", () => {
  it("el enlace viejo /superadmin/plataforma lleva a /superadmin/integraciones", () => {
    PlataformaPage();
    expect(mockRedirect).toHaveBeenCalledWith("/superadmin/integraciones");
  });
});

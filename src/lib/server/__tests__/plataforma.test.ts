/**
 * @jest-environment node
 *
 * Tests: armado de «Servicios de Powip» (salud y problemas, plan 11 F1) y del monitor de Integraciones (plan 18 F1).
 * Todo con datos inventados; la red y el reloj se inyectan. Las formas de cada respuesta son las de los backends:
 * ms-ventas `integration-volume`, ms-integrations `integration-status` y `problems`, ms-sunat `problems` y las colas
 * de stock de ms-ventas y ms-logistics.
 */
import {
  armarMonitor,
  type Dependencias,
  leerIntegracionesPorEmpresa,
  leerMonitor,
  leerServicios,
  type ProblemasIntegraciones,
} from "../plataforma";
import { estadoFixture, SIN_PROBLEMAS, volumenFixture } from "./fixtures/monitor";

// ---------------------------------------------------------------------------------------------------------------
// Servicios de Powip: salud y problemas
// ---------------------------------------------------------------------------------------------------------------

beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

const ENV = {
  NEXT_PUBLIC_API_USERS: "https://auth.example.test/api/v1",
  NEXT_PUBLIC_API_SUBS: "https://subs.example.test/api/v1",
  NEXT_PUBLIC_API_COMPANY: "https://company.example.test",
  NEXT_PUBLIC_API_VENTAS: "https://ventas.example.test",
  NEXT_PUBLIC_API_INVENTORY: "https://logistics.example.test",
  NEXT_PUBLIC_API_PRODUCTOS: "https://products.example.test",
  NEXT_PUBLIC_API_INTEGRATIONS: "https://integrations.example.test",
  NEXT_PUBLIC_API_COURIER: "https://courier.example.test",
  NEXT_PUBLIC_API_SUNAT: "https://sunat.example.test",
  NEXT_PUBLIC_API_GATEWAY: "https://gateway.example.test",
  INTERNAL_SERVICE_TOKEN: "tok",
} as const;

/** El mismo entorno sin una variable. */
const sinVariable = (nombre: keyof typeof ENV): Record<string, string> =>
  Object.fromEntries(Object.entries(ENV).filter(([clave]) => clave !== nombre));

const SUNAT_PROBLEMAS = {
  sinEnviar: { count7d: 3, oldest: "2026-12-03T10:30:00.000Z", empresas: [{ companyId: "c-1", count: 2 }], masViejos: 38 },
  rechazados: { count24h: 1, count7d: 2, empresas: [{ companyId: "c-2", count: 2 }] },
};
const INTEGRACIONES_PROBLEMAS: ProblemasIntegraciones = {
  shalomNoResponde: {
    count24h: 3,
    count7d: 5,
    oldest: "2026-12-06T09:00:00.000Z",
    empresas: [
      { companyId: "c-1", count24h: 2, count7d: 3 },
      { companyId: "c-3", count24h: 1, count7d: 2 },
    ],
  },
  shalomRastreo: { count7d: 45 },
  olva: { count24h: 0, count7d: 1, oldest: null, empresas: [] },
  flow: { cuarentena: 1, oldest: "2026-12-07T12:00:00.000Z" },
};
const COLA_VACIA = { count: 0, oldest: null };

/** Respuestas por URL; lo que no figura responde 404 (cae como falla). */
function respuestas(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    "https://auth.example.test/health": { status: "ok" },
    "https://subs.example.test/actuator/health": { status: "UP" },
    "https://company.example.test/health": { status: "ok" },
    "https://ventas.example.test/health": { status: "ok" },
    "https://logistics.example.test/health": { status: "ok" },
    "https://products.example.test/health": { status: "ok" },
    "https://integrations.example.test/health": { status: "ok" },
    "https://courier.example.test/health": { status: "ok" },
    "https://sunat.example.test/api/v1/health": { status: "ok" },
    "https://gateway.example.test/actuator/health": { status: "UP" },
    "https://sunat.example.test/api/v1/internal/platform/problems": SUNAT_PROBLEMAS,
    "https://integrations.example.test/internal/platform/problems": INTEGRACIONES_PROBLEMAS,
    "https://ventas.example.test/internal/platform/stock-queue": COLA_VACIA,
    "https://logistics.example.test/internal/platform/stock-queue": COLA_VACIA,
    ...extra,
  };
}

interface Reloj {
  t: number;
}

/** Dependencias con un reloj que se mueve a mano y una red de mentira que cuenta cada llamada. */
function armar(opciones: {
  env?: Record<string, string | undefined>;
  respuestas?: Record<string, unknown>;
  /**
   * Lo que tarda cada URL (ms del reloj inyectado); por omisión 0. El reloj es uno solo y las llamadas salen juntas:
   * una prueba de latencia retrasa una sola URL y mira solo esa.
   */
  tarda?: Record<string, number>;
  cuelga?: string[];
  falla?: Record<string, unknown>;
}) {
  const reloj: Reloj = { t: 1_000_000 };
  const mapa = opciones.respuestas ?? respuestas();
  const llamadas: { url: string; headers?: Record<string, string>; timeoutMs: number }[] = [];
  const leer: Dependencias["leer"] = jest.fn(async (url, { headers, timeoutMs }) => {
    llamadas.push({ url, headers, timeoutMs });
    if (opciones.cuelga?.includes(url)) return new Promise<never>(() => undefined);
    reloj.t += opciones.tarda?.[url] ?? 0;
    if (opciones.falla && url in opciones.falla) throw opciones.falla[url];
    if (!(url in mapa)) throw Object.assign(new Error("Request failed with status code 404"), { response: { status: 404 } });
    return mapa[url];
  });
  const deps: Dependencias = { leer, ahora: () => reloj.t, env: opciones.env ?? { ...ENV }, cache: new Map() };
  return { deps, reloj, llamadas, leer: leer as jest.Mock };
}

describe("leerServicios", () => {
  afterEach(() => jest.useRealTimers());

  it("cada servicio se pregunta en su ruta de salud, a partir de su URL; el token interno solo va a las rutas de problemas", async () => {
    const { deps, llamadas } = armar({});
    await leerServicios(deps);
    const urls = llamadas.map((l) => l.url).sort();
    expect(urls).toEqual(Object.keys(respuestas()).sort());
    // ms-auth y ms-subscription cuelgan de /api/v1 en la URL de la variable; su salud está en la raíz.
    expect(urls).toContain("https://auth.example.test/health");
    expect(urls).toContain("https://subs.example.test/actuator/health");
    expect(urls).toContain("https://gateway.example.test/actuator/health");
    expect(urls).toContain("https://sunat.example.test/api/v1/health");
    for (const l of llamadas) {
      expect(l.timeoutMs).toBe(3000);
      if (l.url.includes("/internal/platform/")) expect(l.headers).toEqual({ "x-internal-token": "tok" });
      else expect(l.headers).toBeUndefined();
    }
  });

  it("devuelve los 10 servicios en orden con su estado, y los problemas de cada bloque", async () => {
    const { deps } = armar({});
    const r = await leerServicios(deps);
    expect(r.servicios.map((s) => [s.id, s.estado])).toEqual([
      ["auth", "ok"],
      ["subscription", "ok"],
      ["company", "ok"],
      ["ventas", "ok"],
      ["logistics", "ok"],
      ["products", "ok"],
      ["integrations", "ok"],
      ["courier", "ok"],
      ["sunat", "ok"],
      ["gateway", "ok"],
    ]);
    expect(r.servicios[3]).toMatchObject({ nombre: "ventas", ms: 0 });
    expect(r.problemas.sunat).toEqual({ ok: true, data: SUNAT_PROBLEMAS });
    expect(r.problemas.integraciones).toEqual({ ok: true, data: INTEGRACIONES_PROBLEMAS });
    expect(r.problemas.ventasStock).toEqual({ ok: true, data: COLA_VACIA });
    expect(r.problemas.logisticaStock).toEqual({ ok: true, data: COLA_VACIA });
  });

  it("servicioQueTardaSeCortaA3sYLosDemasSalen: el que no contesta sale caído a los 3 s y los otros 9 salen bien", async () => {
    jest.useFakeTimers();
    const colgado = "https://ventas.example.test/health";
    const { deps } = armar({ cuelga: [colgado] });
    const pendiente = leerServicios(deps);
    await jest.advanceTimersByTimeAsync(2999);
    let termino = false;
    void pendiente.then(() => {
      termino = true;
    });
    await jest.advanceTimersByTimeAsync(0);
    expect(termino).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    const r = await pendiente;
    const ventas = r.servicios.find((s) => s.id === "ventas");
    expect(ventas).toMatchObject({ estado: "caido", ms: null, detalle: "no respondió en 3 s", causa: "tiempo" });
    expect(r.servicios.filter((s) => s.estado === "ok")).toHaveLength(9);
    // Los problemas de ese mismo servicio (stock de ventas) se piden aparte y también cuelgan solo ese bloque.
    expect(r.problemas.sunat.ok).toBe(true);
  });

  it("un servicio que responde un error sale caído y dice qué respondió", async () => {
    const { deps } = armar({
      falla: {
        "https://sunat.example.test/api/v1/health": Object.assign(new Error("boom"), { response: { status: 503 } }),
        "https://courier.example.test/health": new Error("connect ECONNREFUSED"),
      },
    });
    const r = await leerServicios(deps);
    expect(r.servicios.find((s) => s.id === "sunat")).toMatchObject({ estado: "caido", ms: null, detalle: "respondió 503", causa: "http" });
    expect(r.servicios.find((s) => s.id === "courier")).toMatchObject({ estado: "caido", ms: null, detalle: "sin conexión", causa: "conexion" });
  });

  it.each([
    [1500, "ok"],
    [1501, "lento"],
  ] as const)("lentoSiPasa1500ms: responde en %i ms → %s", async (ms, estado) => {
    const { deps } = armar({ tarda: { "https://products.example.test/health": ms } });
    const r = await leerServicios(deps);
    expect(r.servicios.find((s) => s.id === "products")).toMatchObject({ estado, ms });
  });

  it("urlFaltanteDiceSinConfigurar: sin la variable el servicio sale «sin configurar» y no se llama", async () => {
    const sinCourier = sinVariable("NEXT_PUBLIC_API_COURIER");
    const { deps, llamadas } = armar({ env: sinCourier });
    const r = await leerServicios(deps);
    expect(r.servicios.find((s) => s.id === "courier")).toMatchObject({ estado: "sin-configurar", ms: null });
    expect(llamadas.some((l) => l.url.startsWith("https://courier.example.test"))).toBe(false);
    expect(r.servicios.filter((s) => s.estado === "ok")).toHaveLength(9);
  });

  it("una variable vacía o que no es una URL también sale «sin configurar»", async () => {
    const { deps } = armar({ env: { ...ENV, NEXT_PUBLIC_API_COMPANY: "  ", NEXT_PUBLIC_API_PRODUCTOS: "no-es-url" } });
    const r = await leerServicios(deps);
    expect(r.servicios.find((s) => s.id === "company")?.estado).toBe("sin-configurar");
    expect(r.servicios.find((s) => s.id === "products")?.estado).toBe("sin-configurar");
  });

  it("sin el token interno los cuatro bloques de problemas salen con error, sin llamar, y la salud sigue", async () => {
    const sinToken = sinVariable("INTERNAL_SERVICE_TOKEN");
    const { deps, llamadas } = armar({ env: sinToken });
    const r = await leerServicios(deps);
    expect(r.problemas).toEqual({
      sunat: { ok: false },
      integraciones: { ok: false },
      ventasStock: { ok: false },
      logisticaStock: { ok: false },
    });
    expect(llamadas.some((l) => l.url.includes("/internal/platform/"))).toBe(false);
    expect(r.servicios.filter((s) => s.estado === "ok")).toHaveLength(10);
  });

  it("un bloque de problemas que falla o responde cualquier cosa sale con error y los otros siguen", async () => {
    const { deps } = armar({
      respuestas: respuestas({
        "https://sunat.example.test/api/v1/internal/platform/problems": { algo: "raro" },
        "https://ventas.example.test/internal/platform/stock-queue": "no es un objeto",
      }),
      falla: { "https://logistics.example.test/internal/platform/stock-queue": Object.assign(new Error("x"), { response: { status: 401 } }) },
    });
    const r = await leerServicios(deps);
    expect(r.problemas.sunat).toEqual({ ok: false });
    expect(r.problemas.ventasStock).toEqual({ ok: false });
    expect(r.problemas.logisticaStock).toEqual({ ok: false });
    expect(r.problemas.integraciones.ok).toBe(true);
  });

  it.each([
    ["sin `oldest` (ms-sunat de antes)", undefined],
    ["con `oldest` en null", null],
    ["con `oldest` ISO", "2026-12-05T12:00:00.000Z"],
    ["con `oldest` que no es una fecha (no tumba el bloque: es solo una línea de texto)", "ayer"],
  ])("guardDeSunatAceptaRechazadosOldest: %s → el bloque sale bien y el dato llega tal cual", async (_caso, oldest) => {
    const rechazados: Record<string, unknown> = { ...SUNAT_PROBLEMAS.rechazados };
    if (oldest !== undefined) rechazados.oldest = oldest;
    const cuerpo = { ...SUNAT_PROBLEMAS, rechazados };
    const { deps } = armar({ respuestas: respuestas({ "https://sunat.example.test/api/v1/internal/platform/problems": cuerpo }) });
    const r = await leerServicios(deps);
    expect(r.problemas.sunat).toEqual({ ok: true, data: cuerpo });
  });

  it("cacheDe30s: dos lecturas dentro de 30 s hacen una sola ronda de llamadas; pasados los 30 s, otra", async () => {
    const { deps, reloj, leer } = armar({});
    const a = await leerServicios(deps);
    const llamadasPrimera = leer.mock.calls.length;
    expect(llamadasPrimera).toBe(14);
    reloj.t += 29_000;
    const b = await leerServicios(deps);
    expect(leer).toHaveBeenCalledTimes(14);
    expect(b).toEqual(a);
    reloj.t += 2_000;
    await leerServicios(deps);
    expect(leer).toHaveBeenCalledTimes(28);
  });

  it("una falla no se guarda: la lectura siguiente vuelve a pedir solo lo que falló", async () => {
    const colgada = "https://logistics.example.test/internal/platform/stock-queue";
    const mapa = respuestas();
    delete mapa[colgada];
    const { deps, leer, llamadas } = armar({ respuestas: mapa });
    const primera = await leerServicios(deps);
    expect(primera.problemas.logisticaStock).toEqual({ ok: false });
    leer.mockClear();
    llamadas.length = 0;
    mapa[colgada] = { count: 4, oldest: "2026-12-09T10:00:00.000Z" };
    const segunda = await leerServicios(deps);
    expect(llamadas.map((l) => l.url)).toEqual([colgada]);
    expect(segunda.problemas.logisticaStock).toEqual({ ok: true, data: { count: 4, oldest: "2026-12-09T10:00:00.000Z" } });
  });

  it("generadoEn es la hora del dato más viejo que se usó", async () => {
    const { deps, reloj } = armar({});
    const primera = reloj.t;
    const a = await leerServicios(deps);
    expect(new Date(a.generadoEn).getTime()).toBe(primera);
    reloj.t += 20_000;
    const b = await leerServicios(deps);
    expect(new Date(b.generadoEn).getTime()).toBe(primera);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Monitor de Integraciones
// ---------------------------------------------------------------------------------------------------------------

const HOY = new Date("2026-12-09T15:00:00Z");
const fila = <T extends { codigo: string }>(filas: T[], codigo: string): T => {
  const f = filas.find((x) => x.codigo === codigo);
  if (!f) throw new Error(`falta la fila ${codigo}`);
  return f;
};

describe("armarMonitor", () => {
  it("ubica los números de cada fila sin calcularlos: canales con su volumen, tiendas, ticket y uptime", () => {
    const m = armarMonitor(volumenFixture(), estadoFixture(), SIN_PROBLEMAS, HOY);
    expect(m.canales.error).toBe(false);
    expect(m.canales.filas.map((f) => f.codigo)).toEqual(["shopify", "tiktok", "whatsapp", "mercadolibre", "meta", "live", "yavendio", "google_sheets"]);
    expect(fila(m.canales.filas, "shopify")).toMatchObject({
      nombre: "Shopify",
      emoji: "🛍️",
      tiendas: 12,
      pedidos: 420,
      leads: 12,
      gmv: 105000,
      ticket: 250,
      uptime: { fraccion: 0.9981, medidoDesde: null },
      estado: "OPERATIVO",
    });
    expect(fila(m.canales.filas, "whatsapp")).toMatchObject({ tiendas: 22, pedidos: 200, gmv: 50000, leads: 9 });
    expect(fila(m.canales.filas, "meta")).toMatchObject({ tiendas: 8, pedidos: 40, gmv: 8000 });
    expect(fila(m.canales.filas, "live")).toMatchObject({ tiendas: 6, pedidos: 60, gmv: 9000, uptime: null, estado: "OPERATIVO" });
    expect(fila(m.canales.filas, "yavendio")).toMatchObject({ tiendas: 3, pedidos: 30, estado: "OPERATIVO" });
    expect(fila(m.canales.filas, "google_sheets")).toMatchObject({ tiendas: 5, pedidos: 0, gmv: 0, ticket: null });
  });

  it("WhatsApp API y Meta comparten el uptime del proveedor `meta` y lo dicen", () => {
    const m = armarMonitor(volumenFixture(), estadoFixture({}, { meta: { uptime30d: 0.9876 } }), SIN_PROBLEMAS, HOY);
    expect(fila(m.canales.filas, "whatsapp")).toMatchObject({ uptime: { fraccion: 0.9876 }, comparteMeta: true });
    expect(fila(m.canales.filas, "meta")).toMatchObject({ uptime: { fraccion: 0.9876 }, comparteMeta: true });
    expect(fila(m.canales.filas, "shopify").comparteMeta).toBe(false);
  });

  it("proximamente: todo en null, sin uptime, y el estado sale del catálogo", () => {
    const m = armarMonitor(volumenFixture(), estadoFixture(), SIN_PROBLEMAS, HOY);
    expect(fila(m.canales.filas, "tiktok")).toEqual({
      codigo: "tiktok",
      nombre: "TikTok Shop",
      emoji: "🎵",
      estado: "PROXIMAMENTE",
      motivosFallas: [],
      tiendas: null,
      pedidos: null,
      leads: null,
      gmv: null,
      ticket: null,
      uptime: null,
      comparteMeta: false,
    });
    expect(fila(m.couriers.filas, "indriver")).toMatchObject({ estado: "PROXIMAMENTE", tiendas: null, envios: null, entregados: null, devoluciones: null });
    expect(fila(m.pagos.filas, "culqi")).toMatchObject({ estado: "PROXIMAMENTE", transacciones: null, monto: null, comision: null, uptime: null });
    expect(fila(m.apps.filas, "klaviyo")).toMatchObject({ estado: "PROXIMAMENTE", queHace: "Email & SMS marketing", negocios: null });
  });

  it("couriers: envíos, tiendas y los porcentajes tal como llegan; sin envíos terminados da null", () => {
    const m = armarMonitor(volumenFixture(), estadoFixture(), SIN_PROBLEMAS, HOY);
    expect(m.couriers.filas.map((f) => f.codigo)).toEqual(["shalom", "olva", "mercourier", "dinsides", "aliclik", "indriver"]);
    expect(fila(m.couriers.filas, "shalom")).toMatchObject({ tiendas: 7, envios: 420, entregados: 0.9, devoluciones: 0.075 });
    expect(fila(m.couriers.filas, "aliclik")).toMatchObject({ tiendas: 0, envios: 0, entregados: null, devoluciones: null });
  });

  it("pagos: Mercado Pago de ms-ventas con su uptime; Yape de ms-integrations con el uptime de `gmoney` y comisión null", () => {
    const m = armarMonitor(volumenFixture(), estadoFixture({}, { gmoney: { uptime30d: 0.9, measuringSince: "2026-12-01" } }), SIN_PROBLEMAS, HOY);
    expect(fila(m.pagos.filas, "mercadopago")).toMatchObject({
      transacciones: 120,
      monto: 30000,
      comision: 150.75,
      uptime: { fraccion: 0.9996, medidoDesde: null },
    });
    expect(fila(m.pagos.filas, "yape")).toMatchObject({
      transacciones: 30,
      monto: 1250.5,
      comision: null,
      uptime: { fraccion: 0.9, medidoDesde: "2026-12-01" },
    });
  });

  it("apps: EVA con los negocios conectados; las demás en «Próximamente»", () => {
    const m = armarMonitor(volumenFixture(), estadoFixture(), SIN_PROBLEMAS, HOY);
    expect(fila(m.apps.filas, "eva")).toMatchObject({ queHace: "Courier partner (same-day Lima)", negocios: 4, estado: "OPERATIVO" });
    expect(m.apps.filas.map((f) => f.estado)).toEqual(["PROXIMAMENTE", "PROXIMAMENTE", "OPERATIVO", "PROXIMAMENTE"]);
  });

  describe("estado de cada fila", () => {
    it("nuevoMenosDe30Dias: integrada hace menos de 30 días (en días de Lima) es Nuevo; con 30 o más, Operativo", () => {
      const m = armarMonitor(volumenFixture(), estadoFixture(), SIN_PROBLEMAS, HOY);
      // Hoy es 2026-12-09: Dinsides (12-04), Mercourier (11-30) y Yape (11-27) son nuevos; Olva (11-04) ya no.
      expect(fila(m.couriers.filas, "dinsides").estado).toBe("NUEVO");
      expect(fila(m.couriers.filas, "mercourier").estado).toBe("NUEVO");
      expect(fila(m.pagos.filas, "yape").estado).toBe("NUEVO");
      expect(fila(m.couriers.filas, "olva").estado).toBe("OPERATIVO");
      expect(fila(m.couriers.filas, "shalom").estado).toBe("OPERATIVO");
      // Olva se integró el 11-04: el 12-03 (Lima) lleva 29 días y el 12-04 lleva 30.
      const dia29 = new Date("2026-12-04T03:00:00Z"); // 12-03 22:00 en Lima, pero 12-04 en UTC
      const dia30 = new Date("2026-12-04T15:00:00Z");
      expect(fila(armarMonitor(volumenFixture(), estadoFixture(), SIN_PROBLEMAS, dia29).couriers.filas, "olva").estado).toBe("NUEVO");
      expect(fila(armarMonitor(volumenFixture(), estadoFixture(), SIN_PROBLEMAS, dia30).couriers.filas, "olva").estado).toBe("OPERATIVO");
    });

    it("conFallasPorProblemaOPorUptimeYTapaANuevo: Con fallas gana a Nuevo y a Operativo y dice qué regla la marcó", () => {
      const problemas: ProblemasIntegraciones = {
        ...SIN_PROBLEMAS,
        shalomNoResponde: { ...SIN_PROBLEMAS.shalomNoResponde, count24h: 3 },
        olva: { ...SIN_PROBLEMAS.olva, count24h: 1 },
      };
      const estado = estadoFixture({}, { dinsides: { degraded24h: true, calls24h: 40 }, shopify: { degraded24h: true, calls24h: 25 } });
      const m = armarMonitor(volumenFixture(), estado, problemas, HOY);
      const shalom = fila(m.couriers.filas, "shalom");
      expect(shalom.estado).toBe("CON_FALLAS");
      expect(shalom.motivosFallas).toEqual(["Shalom no respondió 3 veces en las últimas 24 h"]);
      expect(fila(m.couriers.filas, "olva")).toMatchObject({ estado: "CON_FALLAS", motivosFallas: ["1 envío de Olva falló en las últimas 24 h"] });
      // Dinsides es Nuevo, pero el uptime de 24 h lo tapa.
      expect(fila(m.couriers.filas, "dinsides")).toMatchObject({
        estado: "CON_FALLAS",
        motivosFallas: ["Uptime de las últimas 24 h menor que 95 % (40 llamadas)"],
      });
      expect(fila(m.canales.filas, "shopify")).toMatchObject({ estado: "CON_FALLAS" });
      // El resto sigue como estaba.
      expect(fila(m.couriers.filas, "mercourier").estado).toBe("NUEVO");
      expect(fila(m.canales.filas, "yavendio").estado).toBe("OPERATIVO");
    });

    it("si una fila cumple las dos reglas, el InfoTip dice las dos", () => {
      const problemas: ProblemasIntegraciones = { ...SIN_PROBLEMAS, shalomNoResponde: { ...SIN_PROBLEMAS.shalomNoResponde, count24h: 1 } };
      const m = armarMonitor(volumenFixture(), estadoFixture({}, { shalom: { degraded24h: true, calls24h: 22 } }), problemas, HOY);
      expect(fila(m.couriers.filas, "shalom").motivosFallas).toEqual([
        "Shalom no respondió 1 vez en las últimas 24 h",
        "Uptime de las últimas 24 h menor que 95 % (22 llamadas)",
      ]);
    });

    it("el uptime de Mercado Pago sale de ms-ventas y marca Con fallas a su fila", () => {
      const volumen = volumenFixture({ mercadoPagoUptime: { calls30d: 500, uptime30d: 0.91, measuringSince: null, calls24h: 30, degraded24h: true } });
      const m = armarMonitor(volumen, estadoFixture(), SIN_PROBLEMAS, HOY);
      expect(fila(m.pagos.filas, "mercadopago")).toMatchObject({ estado: "CON_FALLAS", uptime: { fraccion: 0.91 } });
    });

    it("sin el bloque que decide el estado, la fila no afirma nada: estado null (se ve «—»)", () => {
      const sinEstado = armarMonitor(volumenFixture(), null, SIN_PROBLEMAS, HOY);
      expect(fila(sinEstado.canales.filas, "shopify").estado).toBeNull();
      // Powip Live no mide ningún proveedor: su estado sale solo del catálogo.
      expect(fila(sinEstado.canales.filas, "live").estado).toBe("OPERATIVO");
      expect(fila(sinEstado.canales.filas, "tiktok").estado).toBe("PROXIMAMENTE");
      // Mercado Pago se mide en ms-ventas: no depende de ms-integrations.
      expect(fila(sinEstado.pagos.filas, "mercadopago").estado).toBe("OPERATIVO");
      const sinProblemas = armarMonitor(volumenFixture(), estadoFixture(), null, HOY);
      expect(fila(sinProblemas.couriers.filas, "shalom").estado).toBeNull();
      expect(fila(sinProblemas.couriers.filas, "olva").estado).toBeNull();
      // Mercourier no tiene problemas del plan 11: solo necesita el uptime.
      expect(fila(sinProblemas.couriers.filas, "mercourier").estado).toBe("NUEVO");
    });
  });

  describe("uptime", () => {
    it("sinUptimeMuestraGuion (armado): con menos de 20 llamadas el uptime llega null; sin proveedor no hay celda", () => {
      const estado = estadoFixture({}, { shopify: { uptime30d: null, calls30d: 12 }, gmoney: { uptime30d: null, calls30d: 3 } });
      const m = armarMonitor(volumenFixture(), estado, SIN_PROBLEMAS, HOY);
      expect(fila(m.canales.filas, "shopify").uptime).toEqual({ fraccion: null, medidoDesde: null });
      expect(fila(m.pagos.filas, "yape").uptime).toEqual({ fraccion: null, medidoDesde: null });
      expect(fila(m.canales.filas, "live").uptime).toBeNull();
    });

    it("lleva «midiendo desde» cuando el backend lo manda", () => {
      const m = armarMonitor(volumenFixture(), estadoFixture({}, { yavendio: { measuringSince: "2026-12-05" } }), SIN_PROBLEMAS, HOY);
      expect(fila(m.canales.filas, "yavendio").uptime).toEqual({ fraccion: 0.9981, medidoDesde: "2026-12-05" });
    });
  });

  describe("kpis", () => {
    it("integraciones activas: las filas de canales, couriers y pagos que no están en Próximamente", () => {
      const m = armarMonitor(volumenFixture(), estadoFixture(), SIN_PROBLEMAS, HOY);
      // Canales 6 + couriers 5 + pagos 2. Las apps no cuentan.
      expect(m.kpis.integracionesActivas).toBe(13);
    });

    it("toda la red: pedidos, GMV y ticket promedio de ms-ventas", () => {
      const m = armarMonitor(volumenFixture(), estadoFixture(), SIN_PROBLEMAS, HOY);
      expect(m.kpis).toMatchObject({ pedidos: 1000, gmv: 250000, ticket: 250 });
    });

    it("kpisSumanLasDosPasarelas: transacciones = Mercado Pago + Yape; comisión = la de Mercado Pago más la de Yape si existe", () => {
      const sinComisionYape = armarMonitor(volumenFixture(), estadoFixture(), SIN_PROBLEMAS, HOY);
      expect(sinComisionYape.kpis.transacciones).toBe(150);
      expect(sinComisionYape.kpis.comision).toBe(150.75);
      const conComisionYape = armarMonitor(
        volumenFixture(),
        estadoFixture({ yape: { payments: 30, amount: 1250.5, commission: 4.25 } }),
        SIN_PROBLEMAS,
        HOY,
      );
      expect(conComisionYape.kpis.comision).toBe(155);
    });

    it("sin uno de los dos bloques, lo que depende de él sale null y lo demás se muestra", () => {
      const sinEstado = armarMonitor(volumenFixture(), null, SIN_PROBLEMAS, HOY);
      expect(sinEstado.kpis).toMatchObject({ integracionesActivas: 13, pedidos: 1000, gmv: 250000, ticket: 250, transacciones: null, comision: null });
      const sinVolumen = armarMonitor(null, estadoFixture(), SIN_PROBLEMAS, HOY);
      expect(sinVolumen.kpis).toMatchObject({ integracionesActivas: 13, pedidos: null, gmv: null, ticket: null, transacciones: null, comision: null });
    });
  });

  describe("bloqueCaidoNoTapaLosDemas", () => {
    it("ms-integrations caído: sus celdas en null y las secciones que lo usan con error; lo de ms-ventas sigue", () => {
      const m = armarMonitor(volumenFixture(), null, null, HOY);
      expect(m.canales).toMatchObject({ error: true, faltan: ["ms-integrations"] });
      expect(m.couriers).toMatchObject({ error: true, faltan: ["ms-integrations"] });
      expect(m.pagos).toMatchObject({ error: true, faltan: ["ms-integrations"] });
      expect(m.apps).toMatchObject({ error: true, faltan: ["ms-integrations"] });
      // Lo que viene de ms-ventas se ve.
      expect(fila(m.canales.filas, "shopify")).toMatchObject({ tiendas: null, pedidos: 420, gmv: 105000, uptime: null });
      expect(fila(m.canales.filas, "whatsapp")).toMatchObject({ tiendas: 22, pedidos: 200 });
      expect(fila(m.couriers.filas, "shalom")).toMatchObject({ envios: 420, tiendas: 7 });
      expect(fila(m.pagos.filas, "mercadopago")).toMatchObject({ transacciones: 120, monto: 30000, comision: 150.75 });
      // Lo que viene de ms-integrations queda en «—».
      expect(fila(m.pagos.filas, "yape")).toMatchObject({ transacciones: null, monto: null, comision: null, uptime: null });
      expect(fila(m.apps.filas, "eva").negocios).toBeNull();
      expect(fila(m.canales.filas, "google_sheets")).toMatchObject({ tiendas: null, pedidos: 0 });
    });

    it("ms-ventas caído: sus celdas en null y sus secciones con error; lo de ms-integrations sigue, y las apps quedan sin error", () => {
      const m = armarMonitor(null, estadoFixture(), SIN_PROBLEMAS, HOY);
      expect(m.canales).toMatchObject({ error: true, faltan: ["ms-ventas"] });
      expect(m.couriers).toMatchObject({ error: true, faltan: ["ms-ventas"] });
      expect(m.pagos).toMatchObject({ error: true, faltan: ["ms-ventas"] });
      expect(m.apps).toMatchObject({ error: false, faltan: [] });
      expect(fila(m.canales.filas, "shopify")).toMatchObject({ tiendas: 12, pedidos: null, gmv: null, ticket: null, leads: null, uptime: { fraccion: 0.9981 } });
      expect(fila(m.canales.filas, "whatsapp")).toMatchObject({ tiendas: null, pedidos: null });
      expect(fila(m.canales.filas, "google_sheets")).toMatchObject({ tiendas: 5, pedidos: null });
      expect(fila(m.couriers.filas, "shalom")).toMatchObject({ envios: null, tiendas: null, entregados: null, devoluciones: null, estado: "OPERATIVO" });
      expect(fila(m.pagos.filas, "yape")).toMatchObject({ transacciones: 30, monto: 1250.5 });
      expect(fila(m.pagos.filas, "mercadopago")).toMatchObject({ transacciones: null, uptime: null, estado: null });
      expect(fila(m.apps.filas, "eva").negocios).toBe(4);
    });

    it("los dos caídos: cada sección dice cuáles faltan, sin repetir", () => {
      const m = armarMonitor(null, null, null, HOY);
      expect(m.canales.faltan).toEqual(["ms-ventas", "ms-integrations"]);
      expect(m.apps.faltan).toEqual(["ms-integrations"]);
      expect(m.kpis).toMatchObject({ integracionesActivas: 13, pedidos: null, gmv: null, ticket: null, transacciones: null, comision: null });
    });

    it("con todo en su lugar ninguna sección lleva error", () => {
      const m = armarMonitor(volumenFixture(), estadoFixture(), SIN_PROBLEMAS, HOY);
      for (const s of [m.canales, m.couriers, m.pagos, m.apps]) expect(s).toMatchObject({ error: false, faltan: [] });
    });
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Lectura del monitor
// ---------------------------------------------------------------------------------------------------------------

const URL_VOLUMEN = "https://ventas.example.test/internal/platform/integration-volume";
const URL_ESTADO = "https://integrations.example.test/internal/platform/integration-status";
const URL_PROBLEMAS = "https://integrations.example.test/internal/platform/problems";

describe("leerMonitor", () => {
  const completo = () => respuestas({ [URL_VOLUMEN]: volumenFixture(), [URL_ESTADO]: estadoFixture() });

  it("pide ms-ventas y ms-integrations con el token interno y 3 s cada uno, y arma el monitor", async () => {
    const { deps, llamadas } = armar({ respuestas: completo() });
    const r = await leerMonitor(deps, HOY);
    expect(llamadas.map((l) => l.url).sort()).toEqual([URL_ESTADO, URL_PROBLEMAS, URL_VOLUMEN].sort());
    for (const l of llamadas) expect(l).toMatchObject({ headers: { "x-internal-token": "tok" }, timeoutMs: 3000 });
    expect(r.monitor.kpis).toMatchObject({ integracionesActivas: 13, pedidos: 1000, transacciones: 150 });
    expect(typeof r.generadoEn).toBe("string");
  });

  it("cacheDe30s: dos lecturas seguidas hacen una sola ronda", async () => {
    const { deps, reloj, leer } = armar({ respuestas: completo() });
    await leerMonitor(deps, HOY);
    reloj.t += 29_000;
    await leerMonitor(deps, HOY);
    expect(leer).toHaveBeenCalledTimes(3);
    reloj.t += 2_000;
    await leerMonitor(deps, HOY);
    expect(leer).toHaveBeenCalledTimes(6);
  });

  it("comparte con «Servicios» la lectura de los problemas de ms-integrations", async () => {
    const { deps, leer } = armar({ respuestas: completo() });
    await leerServicios(deps);
    leer.mockClear();
    await leerMonitor(deps, HOY);
    expect(leer.mock.calls.map((c) => c[0]).sort()).toEqual([URL_ESTADO, URL_VOLUMEN].sort());
  });

  it("bloqueCaidoNoTapaLosDemas: si ms-ventas da 500 o se cuelga, las otras partes llegan y su sección lleva error", async () => {
    jest.useFakeTimers();
    try {
      const { deps } = armar({ respuestas: completo(), cuelga: [URL_VOLUMEN] });
      const pendiente = leerMonitor(deps, HOY);
      await jest.advanceTimersByTimeAsync(3000);
      const r = await pendiente;
      expect(r.monitor.canales).toMatchObject({ error: true, faltan: ["ms-ventas"] });
      expect(fila(r.monitor.canales.filas, "shopify").tiendas).toBe(12);
      expect(r.monitor.apps.error).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it("un bloque con una forma que no es la del backend cuenta como caído", async () => {
    const { deps } = armar({ respuestas: respuestas({ [URL_VOLUMEN]: { network: null }, [URL_ESTADO]: estadoFixture() }) });
    const r = await leerMonitor(deps, HOY);
    expect(r.monitor.canales.faltan).toEqual(["ms-ventas"]);
  });

  describe("elementoMalFormadoNoDa500: un null o un dato sin forma dentro de una lista vuelve ese bloque un error, no una excepción", () => {
    const malVolumen: Array<[string, unknown]> = [
      ["un null dentro de couriers", { ...volumenFixture(), couriers: [null, ...volumenFixture().couriers] }],
      ["un null dentro de sources", { ...volumenFixture(), sources: [null, ...volumenFixture().sources] }],
      ["un courier sin código", { ...volumenFixture(), couriers: [{ stores: 1 }] }],
      ["una fuente que no es un objeto", { ...volumenFixture(), sources: ["shopify"] }],
    ];
    it.each(malVolumen)("ms-ventas con %s: Canales, Couriers y Pasarelas dicen que falta ms-ventas y Apps sigue", async (_caso, cuerpo) => {
      const { deps } = armar({ respuestas: respuestas({ [URL_VOLUMEN]: cuerpo, [URL_ESTADO]: estadoFixture() }) });
      const r = await leerMonitor(deps, HOY);
      expect(r.monitor.couriers).toMatchObject({ error: true, faltan: ["ms-ventas"] });
      expect(r.monitor.canales).toMatchObject({ error: true, faltan: ["ms-ventas"] });
      expect(r.monitor.pagos).toMatchObject({ error: true, faltan: ["ms-ventas"] });
      expect(r.monitor.apps.error).toBe(false);
      // Lo que sale de ms-integrations se arma igual.
      expect(fila(r.monitor.canales.filas, "shopify").tiendas).toBe(12);
      expect(fila(r.monitor.pagos.filas, "yape").transacciones).toBe(30);
      expect(r.monitor.kpis.pedidos).toBeNull();
    });

    const malEstado: Array<[string, unknown]> = [
      ["un null dentro de uptime", { ...estadoFixture(), uptime: [null, ...estadoFixture().uptime] }],
      ["un proveedor sin nombre", { ...estadoFixture(), uptime: [{ calls30d: 5 }] }],
    ];
    it.each(malEstado)("ms-integrations con %s: sus secciones dicen que falta ms-integrations y lo de ms-ventas se ve", async (_caso, cuerpo) => {
      const { deps } = armar({ respuestas: respuestas({ [URL_VOLUMEN]: volumenFixture(), [URL_ESTADO]: cuerpo }) });
      const r = await leerMonitor(deps, HOY);
      expect(r.monitor.canales).toMatchObject({ error: true, faltan: ["ms-integrations"] });
      expect(r.monitor.couriers).toMatchObject({ error: true, faltan: ["ms-integrations"] });
      expect(fila(r.monitor.canales.filas, "shopify").pedidos).toBe(420);
      expect(r.monitor.kpis.pedidos).toBe(1000);
    });

    it("un null dentro de las empresas de un bloque de problemas lo da por caído, y los demás bloques de «Servicios» se leen", async () => {
      const conNull = { ...SUNAT_PROBLEMAS, rechazados: { ...SUNAT_PROBLEMAS.rechazados, empresas: [null] } };
      const { deps } = armar({
        respuestas: respuestas({
          "https://sunat.example.test/api/v1/internal/platform/problems": conNull,
          "https://integrations.example.test/internal/platform/problems": {
            ...INTEGRACIONES_PROBLEMAS,
            olva: { ...INTEGRACIONES_PROBLEMAS.olva, empresas: [{ companyId: 7 }] },
          },
        }),
      });
      const r = await leerServicios(deps);
      expect(r.problemas.sunat).toEqual({ ok: false });
      expect(r.problemas.integraciones).toEqual({ ok: false });
      expect(r.problemas.ventasStock.ok).toBe(true);
    });
  });

  it("sin la URL o el token, los bloques salen caídos y no se llama a nadie", async () => {
    const sinToken = sinVariable("INTERNAL_SERVICE_TOKEN");
    const { deps, llamadas } = armar({ env: sinToken, respuestas: completo() });
    const r = await leerMonitor(deps, HOY);
    expect(llamadas).toEqual([]);
    expect(r.monitor.canales.faltan).toEqual(["ms-ventas", "ms-integrations"]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Integraciones por empresa (plan 18 F2)
// ---------------------------------------------------------------------------------------------------------------

describe("leerIntegracionesPorEmpresa", () => {
  const URL_INTEGRACIONES = "https://integrations.example.test/internal/platform/integrations";
  // La forma de ms-integrations `GET /internal/platform/integrations` (task I1): una fila por empresa con lo conectado.
  const FILAS = [
    {
      companyId: "c-1",
      conectadas: [
        { codigo: "shopify", grupo: "CORTE", ultimaActividad: "2026-12-08T10:00:00.000Z" },
        { codigo: "olva", grupo: "INFO", ultimaActividad: null },
      ],
      guias30d: 4,
    },
    { companyId: "c-2", conectadas: [], guias30d: 2 },
  ];

  it("pide la ruta con el token interno y 3 s, y devuelve las filas dentro de un bloque ok", async () => {
    const { deps, llamadas } = armar({ respuestas: respuestas({ [URL_INTEGRACIONES]: FILAS }) });
    const r = await leerIntegracionesPorEmpresa(deps);
    expect(r).toEqual({ ok: true, data: FILAS });
    expect(llamadas).toEqual([{ url: URL_INTEGRACIONES, headers: { "x-internal-token": "tok" }, timeoutMs: 3000 }]);
  });

  it("cacheDe30s: dos lecturas dentro de 30 s hacen una sola llamada; pasados los 30 s, otra", async () => {
    const { deps, reloj, leer } = armar({ respuestas: respuestas({ [URL_INTEGRACIONES]: FILAS }) });
    await leerIntegracionesPorEmpresa(deps);
    reloj.t += 29_000;
    await leerIntegracionesPorEmpresa(deps);
    expect(leer).toHaveBeenCalledTimes(1);
    reloj.t += 2_000;
    await leerIntegracionesPorEmpresa(deps);
    expect(leer).toHaveBeenCalledTimes(2);
  });

  it("un servicio que no responde en 3 s sale ok:false y no cuelga la lectura", async () => {
    jest.useFakeTimers();
    try {
      const { deps } = armar({ respuestas: respuestas({ [URL_INTEGRACIONES]: FILAS }), cuelga: [URL_INTEGRACIONES] });
      const pendiente = leerIntegracionesPorEmpresa(deps);
      await jest.advanceTimersByTimeAsync(3000);
      expect(await pendiente).toEqual({ ok: false });
    } finally {
      jest.useRealTimers();
    }
  });

  it("un error del servicio sale ok:false y no se guarda: la lectura siguiente vuelve a pedir", async () => {
    const { deps, leer } = armar({
      respuestas: respuestas({ [URL_INTEGRACIONES]: FILAS }),
      falla: { [URL_INTEGRACIONES]: Object.assign(new Error("boom"), { response: { status: 500 } }) },
    });
    expect(await leerIntegracionesPorEmpresa(deps)).toEqual({ ok: false });
    expect(await leerIntegracionesPorEmpresa(deps)).toEqual({ ok: false });
    expect(leer).toHaveBeenCalledTimes(2);
  });

  it("sin la URL o sin el token interno, ok:false y no se llama a nadie", async () => {
    for (const env of [sinVariable("NEXT_PUBLIC_API_INTEGRATIONS"), sinVariable("INTERNAL_SERVICE_TOKEN")]) {
      const { deps, llamadas } = armar({ env, respuestas: respuestas({ [URL_INTEGRACIONES]: FILAS }) });
      expect(await leerIntegracionesPorEmpresa(deps)).toEqual({ ok: false });
      expect(llamadas).toEqual([]);
    }
  });

  const malFormadas: Array<[string, unknown]> = [
    ["algo que no es una lista", { companyId: "c-1" }],
    ["un null dentro de la lista", [null, ...FILAS]],
    ["una fila sin companyId", [{ conectadas: [] }]],
    ["una fila con companyId numérico", [{ companyId: 7, conectadas: [] }]],
    ["una fila sin la lista conectadas", [{ companyId: "c-1" }]],
    ["un null dentro de conectadas", [{ companyId: "c-1", conectadas: [null] }]],
    ["una integración sin código", [{ companyId: "c-1", conectadas: [{ ultimaActividad: null }] }]],
    ["una última actividad que no es fecha", [{ companyId: "c-1", conectadas: [{ codigo: "shopify", ultimaActividad: "ayer" }] }]],
    ["una última actividad numérica", [{ companyId: "c-1", conectadas: [{ codigo: "shopify", ultimaActividad: 5 }] }]],
  ];
  it.each(malFormadas)("elementoMalFormadoNoDa500: %s → ok:false, sin excepción y sin guardar", async (_caso, cuerpo) => {
    const { deps, leer } = armar({ respuestas: respuestas({ [URL_INTEGRACIONES]: cuerpo }) });
    expect(await leerIntegracionesPorEmpresa(deps)).toEqual({ ok: false });
    await leerIntegracionesPorEmpresa(deps);
    expect(leer).toHaveBeenCalledTimes(2);
  });

  it("el grupo no es obligatorio: sin él (un servicio más viejo) la fila es buena y el panel usa su copia de la lista del corte", async () => {
    const sinGrupo = [{ companyId: "c-1", conectadas: [{ codigo: "shopify", ultimaActividad: null }, { codigo: "olva", ultimaActividad: null }] }];
    const { deps } = armar({ respuestas: respuestas({ [URL_INTEGRACIONES]: sinGrupo }) });
    expect(await leerIntegracionesPorEmpresa(deps)).toEqual({ ok: true, data: sinGrupo });
  });

  it("una lista vacía es una respuesta buena: ninguna empresa tiene nada conectado", async () => {
    const { deps } = armar({ respuestas: respuestas({ [URL_INTEGRACIONES]: [] }) });
    expect(await leerIntegracionesPorEmpresa(deps)).toEqual({ ok: true, data: [] });
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Aviso de configuración que falta (revisión final del plan 18)
// ---------------------------------------------------------------------------------------------------------------

describe("avisoDeConfiguracionFaltante: sin la URL o el token el bloque sale caído, y el log dice qué variable", () => {
  /** Un módulo nuevo: el «ya se avisó» vive en el módulo, y cada prueba arranca sin haber avisado nada. */
  const moduloNuevo = () => {
    let modulo!: typeof import("../plataforma");
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      modulo = require("../plataforma") as typeof import("../plataforma");
    });
    return modulo;
  };
  const avisos = () =>
    (console.error as jest.Mock).mock.calls
      .map((args) => args.map(String).join(" "))
      .filter((linea) => linea.includes("falta "));

  it("sin el token interno: una sola línea con su nombre, aunque se lean los cuatro bloques y se vuelva a leer", async () => {
    const { leerServicios: leer } = moduloNuevo();
    await leer(armar({ env: sinVariable("INTERNAL_SERVICE_TOKEN") }).deps);
    await leer(armar({ env: sinVariable("INTERNAL_SERVICE_TOKEN") }).deps);
    expect(avisos()).toHaveLength(1);
    expect(avisos()[0]).toContain("INTERNAL_SERVICE_TOKEN");
  });

  it("sin la URL de un servicio: una línea con el nombre de esa variable, una sola vez, y nunca el valor de ninguna", async () => {
    const SECRETO = "valor-secreto-de-prueba-123";
    const { leerServicios: leer } = moduloNuevo();
    const env = { ...sinVariable("NEXT_PUBLIC_API_SUNAT"), INTERNAL_SERVICE_TOKEN: SECRETO };
    await leer(armar({ env }).deps);
    await leer(armar({ env }).deps);
    expect(avisos()).toHaveLength(1);
    expect(avisos()[0]).toContain("NEXT_PUBLIC_API_SUNAT");
    const todo = JSON.stringify((console.error as jest.Mock).mock.calls);
    expect(todo).not.toContain(SECRETO);
    expect(todo).not.toContain("example.test");
  });

  it("la lectura del monitor y la de integraciones por empresa también avisan, cada variable una vez", async () => {
    const { leerMonitor: leerM, leerIntegracionesPorEmpresa: leerI } = moduloNuevo();
    const env = sinVariable("NEXT_PUBLIC_API_INTEGRATIONS");
    await leerM(armar({ env }).deps, HOY);
    await leerI(armar({ env }).deps);
    expect(avisos()).toHaveLength(1);
    expect(avisos()[0]).toContain("NEXT_PUBLIC_API_INTEGRATIONS");
  });

  it("con todo configurado no hay aviso de falta", async () => {
    const { leerServicios: leer } = moduloNuevo();
    await leer(armar({}).deps);
    expect(avisos()).toEqual([]);
  });
});

/**
 * @jest-environment node
 *
 * Tests: GET /api/superadmin/plataforma (FEAT-37 T4-2 `uso-addons`; T4-3 `servicios`, `monitor` e `integraciones`; T5-4
 * `comprobantes`)
 * El token interno solo se usa si ms-auth confirma que el JWT es de un superadmin. Si ms-sunat falla, el bloque
 * cae solo: 200 con `sunat.ok false`.
 */
import axios from "axios";

import { resolveSuperadminSession } from "@/lib/server/superadminSession";

jest.mock("axios");
// Solo se simula la consulta a ms-auth: el texto del 503 es el real, el mismo que ve la pantalla.
jest.mock("@/lib/server/superadminSession", () => ({
  ...jest.requireActual("@/lib/server/superadminSession"),
  resolveSuperadminSession: jest.fn(),
}));
const mockedAxios = axios as jest.Mocked<typeof axios>;
const resolveSession = resolveSuperadminSession as jest.MockedFunction<typeof resolveSuperadminSession>;

const req = (auth?: string, parte: string | null = "uso-addons") =>
  new Request(`http://localhost/api/superadmin/plataforma${parte === null ? "" : `?parte=${parte}`}`, {
    headers: auth ? { Authorization: auth } : {},
  });

const SUPERADMIN = { ok: true, userId: "7a7a7a7a-0000-4000-8000-000000000002" } as const;
const EMITIDOS = {
  from: "2026-11-09",
  to: "2026-12-08",
  rows: [
    { companyId: "c-1", count: 12 },
    { companyId: "c-2", count: 0 },
  ],
};

describe("GET /api/superadmin/plataforma", () => {
  let GET: (r: Request) => Promise<Response>;
  let ahora = 0;

  beforeAll(async () => {
    process.env.NEXT_PUBLIC_API_SUNAT = "http://sunat";
    process.env.NEXT_PUBLIC_API_USERS = "http://auth/api/v1";
    process.env.INTERNAL_SERVICE_TOKEN = "tok";
    ({ GET } = await import("../route"));
  });

  beforeEach(() => {
    jest.resetAllMocks();
    jest.restoreAllMocks();
    // La caché del módulo dura 30 s: cada prueba arranca con el reloj 60 s más adelante, así no se ven entre sí.
    ahora += 60_000;
    jest.spyOn(Date, "now").mockImplementation(() => ahora);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterAll(() => jest.restoreAllMocks());

  it("sin Authorization → 401 y no llama a nadie", async () => {
    const res = await GET(req());
    expect(res.status).toBe(401);
    expect(resolveSession).not.toHaveBeenCalled();
    expect(mockedAxios.get).not.toHaveBeenCalled();
  });

  it.each([401, 403, 503] as const)(
    "si resolveSuperadminSession dice %s, responde eso y no usa el token interno",
    async (status) => {
      resolveSession.mockResolvedValueOnce({ ok: false, status });
      const res = await GET(req("Bearer real"));
      expect(res.status).toBe(status);
      expect(resolveSession).toHaveBeenCalledWith("Bearer real");
      expect(mockedAxios.get).not.toHaveBeenCalled();
    },
  );

  it("ok: manda el token interno a ms-sunat y devuelve las filas", async () => {
    resolveSession.mockResolvedValueOnce(SUPERADMIN);
    mockedAxios.get.mockResolvedValueOnce({ data: EMITIDOS });
    const res = await GET(req("Bearer real"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sunat: { ok: true, from: "2026-11-09", to: "2026-12-08", rows: EMITIDOS.rows } });
    expect(mockedAxios.get.mock.calls).toEqual([
      ["http://sunat/api/v1/internal/platform/emitted", { headers: { "x-internal-token": "tok" }, timeout: 3000 }],
    ]);
  });

  it("ms-sunat con error 500 → 200 con sunat.ok false", async () => {
    resolveSession.mockResolvedValueOnce(SUPERADMIN);
    mockedAxios.get.mockRejectedValueOnce({ response: { status: 500 }, message: "boom" });
    const res = await GET(req("Bearer real"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sunat: { ok: false } });
  });

  it("ms-sunat responde algo que no son filas → sunat.ok false", async () => {
    resolveSession.mockResolvedValueOnce(SUPERADMIN);
    mockedAxios.get.mockResolvedValueOnce({ data: { from: "2026-11-09", to: "2026-12-08", rows: null } });
    const res = await GET(req("Bearer real"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sunat: { ok: false } });
  });

  it("parte distinto o ausente → 400 y no llama a ms-sunat", async () => {
    resolveSession.mockResolvedValue(SUPERADMIN);
    const otra = await GET(req("Bearer real", "otra"));
    const ninguna = await GET(req("Bearer real", null));
    expect(otra.status).toBe(400);
    expect(ninguna.status).toBe(400);
    expect(mockedAxios.get).not.toHaveBeenCalled();
  });

  it("dos pedidos seguidos → una sola llamada a ms-sunat (caché de 30 s), y cada uno vuelve a validar la sesión", async () => {
    resolveSession.mockResolvedValue(SUPERADMIN);
    mockedAxios.get.mockResolvedValue({ data: EMITIDOS });
    const a = await GET(req("Bearer real"));
    ahora += 29_000;
    const b = await GET(req("Bearer real"));
    expect(await a.json()).toEqual(await b.json());
    expect(mockedAxios.get).toHaveBeenCalledTimes(1);
    expect(resolveSession).toHaveBeenCalledTimes(2);
  });

  it("pasados los 30 s vuelve a preguntarle a ms-sunat", async () => {
    resolveSession.mockResolvedValue(SUPERADMIN);
    mockedAxios.get.mockResolvedValue({ data: EMITIDOS });
    await GET(req("Bearer real"));
    ahora += 31_000;
    await GET(req("Bearer real"));
    expect(mockedAxios.get).toHaveBeenCalledTimes(2);
  });

  it("la caché no se salta la sesión: con la respuesta guardada, un token que no es superadmin sigue recibiendo 403", async () => {
    resolveSession.mockResolvedValueOnce(SUPERADMIN).mockResolvedValueOnce({ ok: false, status: 403 });
    mockedAxios.get.mockResolvedValue({ data: EMITIDOS });
    await GET(req("Bearer real"));
    const res = await GET(req("Bearer otro"));
    expect(res.status).toBe(403);
    expect(mockedAxios.get).toHaveBeenCalledTimes(1);
  });

  it("una falla no se guarda: el pedido siguiente vuelve a intentar", async () => {
    resolveSession.mockResolvedValue(SUPERADMIN);
    mockedAxios.get.mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce({ data: EMITIDOS });
    const falla = await GET(req("Bearer real"));
    const ok = await GET(req("Bearer real"));
    expect(await falla.json()).toEqual({ sunat: { ok: false } });
    expect((await ok.json()).sunat.ok).toBe(true);
    expect(mockedAxios.get).toHaveBeenCalledTimes(2);
  });

  describe("sin variables de entorno", () => {
    // Se guardan en beforeEach (el beforeAll de arriba ya puso las variables) y un valor ausente se borra: asignar
    // `undefined` a process.env deja el texto «undefined».
    let original: { sunat: string | undefined; token: string | undefined };
    const restaurar = (nombre: string, valor: string | undefined) => {
      if (valor === undefined) delete process.env[nombre];
      else process.env[nombre] = valor;
    };
    beforeEach(() => {
      original = { sunat: process.env.NEXT_PUBLIC_API_SUNAT, token: process.env.INTERNAL_SERVICE_TOKEN };
    });
    afterEach(() => {
      restaurar("NEXT_PUBLIC_API_SUNAT", original.sunat);
      restaurar("INTERNAL_SERVICE_TOKEN", original.token);
    });

    it("→ sunat.ok false sin llamar a ms-sunat, y el console.error sale una sola vez", async () => {
      resolveSession.mockResolvedValue(SUPERADMIN);
      delete process.env.INTERNAL_SERVICE_TOKEN;
      const a = await GET(req("Bearer real"));
      const b = await GET(req("Bearer real"));
      expect(await a.json()).toEqual({ sunat: { ok: false } });
      expect(await b.json()).toEqual({ sunat: { ok: false } });
      expect(mockedAxios.get).not.toHaveBeenCalled();
      expect(console.error).toHaveBeenCalledTimes(1);
    });
  });

  describe("parte=servicios y parte=monitor", () => {
    const VARIABLES = {
      NEXT_PUBLIC_API_SUBS: "http://subs/api/v1",
      NEXT_PUBLIC_API_COMPANY: "http://company",
      NEXT_PUBLIC_API_VENTAS: "http://ventas",
      NEXT_PUBLIC_API_INVENTORY: "http://logistics",
      NEXT_PUBLIC_API_PRODUCTOS: "http://products",
      NEXT_PUBLIC_API_INTEGRATIONS: "http://integrations",
      NEXT_PUBLIC_API_COURIER: "http://courier",
      NEXT_PUBLIC_API_GATEWAY: "http://gateway",
    } as const;
    let antes: Record<string, string | undefined>;
    beforeAll(() => {
      antes = Object.fromEntries(Object.keys(VARIABLES).map((k) => [k, process.env[k]]));
      Object.assign(process.env, VARIABLES);
    });
    afterAll(() => {
      for (const [k, v] of Object.entries(antes)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    });

    /** Una red de mentira: lo que no figura responde 404. */
    const red = (extra: Record<string, unknown> = {}) => {
      const mapa: Record<string, unknown> = {
        "http://sunat/api/v1/internal/platform/problems": {
          sinEnviar: { count7d: 0, oldest: null, empresas: [], masViejos: 0 },
          rechazados: { count24h: 0, count7d: 0, empresas: [] },
        },
        "http://integrations/internal/platform/problems": {
          shalomNoResponde: { count24h: 0, count7d: 0, oldest: null, empresas: [] },
          shalomRastreo: { count7d: 0 },
          olva: { count24h: 0, count7d: 0, oldest: null, empresas: [] },
          flow: { cuarentena: 0, oldest: null },
        },
        "http://ventas/internal/platform/stock-queue": { count: 0, oldest: null },
        "http://logistics/internal/platform/stock-queue": { count: 0, oldest: null },
        ...extra,
      };
      mockedAxios.get.mockImplementation(async (url: string) => {
        if (url.endsWith("/health")) return { data: { status: "ok" } };
        if (url in mapa) return { data: mapa[url] };
        throw Object.assign(new Error("404"), { response: { status: 404 } });
      });
      return mapa;
    };

    it.each(["servicios", "monitor"])("authCaidoNoLlamaALasInternas (%s): ms-auth no responde → 503 con su texto y ninguna llamada", async (parte) => {
      resolveSession.mockResolvedValueOnce({ ok: false, status: 503 });
      const res = await GET(req("Bearer real", parte));
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: "No se pudo validar la sesión: ms-auth no responde" });
      expect(mockedAxios.get).not.toHaveBeenCalled();
    });

    it.each(["servicios", "monitor"])("%s: sin Authorization → 401 y sin llamadas", async (parte) => {
      const res = await GET(req(undefined, parte));
      expect(res.status).toBe(401);
      expect(mockedAxios.get).not.toHaveBeenCalled();
    });

    it.each([
      [401, "servicios"],
      [403, "servicios"],
      [403, "monitor"],
    ] as const)("sesión %i en %s → ese estado y sin llamadas", async (status, parte) => {
      resolveSession.mockResolvedValueOnce({ ok: false, status });
      const res = await GET(req("Bearer real", parte));
      expect(res.status).toBe(status);
      expect(mockedAxios.get).not.toHaveBeenCalled();
    });

    it("servicios: devuelve la salud de los 10 servicios y los 4 bloques de problemas, con el token interno solo en las rutas internas", async () => {
      resolveSession.mockResolvedValueOnce(SUPERADMIN);
      red();
      const res = await GET(req("Bearer real", "servicios"));
      expect(res.status).toBe(200);
      const cuerpo = await res.json();
      expect(cuerpo.servicios.map((s: { id: string }) => s.id)).toEqual([
        "auth",
        "subscription",
        "company",
        "ventas",
        "logistics",
        "products",
        "integrations",
        "courier",
        "sunat",
        "gateway",
      ]);
      expect(cuerpo.problemas.sunat.ok).toBe(true);
      expect(cuerpo.problemas.logisticaStock).toEqual({ ok: true, data: { count: 0, oldest: null } });
      expect(typeof cuerpo.generadoEn).toBe("string");
      const urls = mockedAxios.get.mock.calls.map((c) => c[0]);
      expect(urls).toContain("http://auth/health");
      expect(urls).toContain("http://subs/actuator/health");
      expect(urls).toContain("http://sunat/api/v1/health");
      for (const [url, opciones] of mockedAxios.get.mock.calls) {
        const interna = String(url).includes("/internal/platform/");
        expect((opciones as { headers?: unknown })?.headers).toEqual(interna ? { "x-internal-token": "tok" } : undefined);
        expect((opciones as { timeout?: number })?.timeout).toBe(3000);
      }
    });

    const totales = { orders: 10, gmv: 1000, ticket: 100, leads: 1 };
    const uptime = { calls30d: 0, uptime30d: null, measuringSince: null, calls24h: 0, degraded24h: false };
    const VOLUMEN = {
      from: "2026-11-09T05:00:00.000Z",
      to: "2026-12-09T15:00:00.000Z",
      network: totales,
      sources: [],
      channels: { whatsapp: { companies: 1, ...totales }, meta: { companies: 1, ...totales } },
      couriers: [],
      mercadoPago: { payments: 5, amount: 500, powipCommission: 2.5 },
      mercadoPagoUptime: uptime,
    };
    const ESTADO = {
      generatedAt: "2026-12-09T15:00:00.000Z",
      from: "2026-11-09T05:00:00.000Z",
      to: "2026-12-09T15:00:00.000Z",
      connected: { shopify: 3, yavendio: 0, google: 0, eva: 1, shalom: 0, mercourier: 0, dinsides: 0, aliclik: 0 },
      yape: { payments: 2, amount: 40, commission: null },
      uptime: [],
    };

    it("monitor: pide ms-ventas y ms-integrations con el token interno y devuelve el monitor armado", async () => {
      resolveSession.mockResolvedValueOnce(SUPERADMIN);
      red({
        "http://ventas/internal/platform/integration-volume": VOLUMEN,
        "http://integrations/internal/platform/integration-status": ESTADO,
      });
      const res = await GET(req("Bearer real", "monitor"));
      expect(res.status).toBe(200);
      const cuerpo = await res.json();
      expect(cuerpo.monitor.kpis).toMatchObject({ integracionesActivas: 13, pedidos: 10, transacciones: 7, comision: 2.5 });
      expect(cuerpo.monitor.canales).toMatchObject({ error: false, faltan: [] });
      expect(typeof cuerpo.generadoEn).toBe("string");
      expect(mockedAxios.get.mock.calls.map((c) => c[0]).sort()).toEqual([
        "http://integrations/internal/platform/integration-status",
        "http://integrations/internal/platform/problems",
        "http://ventas/internal/platform/integration-volume",
      ]);
      for (const [, opciones] of mockedAxios.get.mock.calls) {
        expect(opciones).toMatchObject({ headers: { "x-internal-token": "tok" }, timeout: 3000 });
      }
    });

    it("monitor: si ms-ventas no responde, llega igual con esa sección en error y lo de ms-integrations a la vista", async () => {
      resolveSession.mockResolvedValueOnce(SUPERADMIN);
      red({ "http://integrations/internal/platform/integration-status": ESTADO });
      const res = await GET(req("Bearer real", "monitor"));
      expect(res.status).toBe(200);
      const { monitor } = await res.json();
      expect(monitor.canales).toMatchObject({ error: true, faltan: ["ms-ventas"] });
      expect(monitor.apps.error).toBe(false);
    });

    it("elementoMalFormadoNoDa500: un null dentro de couriers responde 200 con esos bloques en error y apps a la vista", async () => {
      resolveSession.mockResolvedValueOnce(SUPERADMIN);
      red({
        "http://ventas/internal/platform/integration-volume": { ...VOLUMEN, couriers: [null, ...VOLUMEN.couriers] },
        "http://integrations/internal/platform/integration-status": ESTADO,
      });
      const res = await GET(req("Bearer real", "monitor"));
      expect(res.status).toBe(200);
      const { monitor } = await res.json();
      expect(monitor.couriers).toMatchObject({ error: true, faltan: ["ms-ventas"] });
      expect(monitor.apps.error).toBe(false);
    });

    it("servicios: un servicio caído y un bloque caído no tumban la respuesta (200)", async () => {
      resolveSession.mockResolvedValueOnce(SUPERADMIN);
      red();
      mockedAxios.get.mockImplementationOnce(async () => {
        throw Object.assign(new Error("x"), { response: { status: 503 } });
      });
      const res = await GET(req("Bearer real", "servicios"));
      expect(res.status).toBe(200);
      const cuerpo = await res.json();
      expect(cuerpo.servicios.filter((s: { estado: string }) => s.estado === "caido")).toHaveLength(1);
    });
  });

  describe("parte=integraciones (plan 18 F2)", () => {
    const URL_INTEGRACIONES = "http://integrations/internal/platform/integrations";
    const FILAS = [
      { companyId: "c-1", conectadas: [{ codigo: "shopify", grupo: "CORTE", ultimaActividad: "2026-12-08T10:00:00.000Z" }], guias30d: 0 },
    ];
    let antes: string | undefined;
    beforeAll(() => {
      antes = process.env.NEXT_PUBLIC_API_INTEGRATIONS;
      process.env.NEXT_PUBLIC_API_INTEGRATIONS = "http://integrations";
    });
    afterAll(() => {
      if (antes === undefined) delete process.env.NEXT_PUBLIC_API_INTEGRATIONS;
      else process.env.NEXT_PUBLIC_API_INTEGRATIONS = antes;
    });

    it("authCaidoNoLlamaALasInternas: ms-auth no responde → 503 con su texto y ninguna llamada", async () => {
      resolveSession.mockResolvedValueOnce({ ok: false, status: 503 });
      const res = await GET(req("Bearer real", "integraciones"));
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: "No se pudo validar la sesión: ms-auth no responde" });
      expect(mockedAxios.get).not.toHaveBeenCalled();
    });

    it("sin Authorization → 401, y con una sesión que no es superadmin → 403, sin llamadas", async () => {
      expect((await GET(req(undefined, "integraciones"))).status).toBe(401);
      resolveSession.mockResolvedValueOnce({ ok: false, status: 403 });
      expect((await GET(req("Bearer otro", "integraciones"))).status).toBe(403);
      expect(mockedAxios.get).not.toHaveBeenCalled();
    });

    it("ok: pide la ruta de ms-integrations con el token interno y 3 s, y devuelve el bloque", async () => {
      resolveSession.mockResolvedValueOnce(SUPERADMIN);
      mockedAxios.get.mockResolvedValueOnce({ data: FILAS });
      const res = await GET(req("Bearer real", "integraciones"));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true, data: FILAS });
      expect(mockedAxios.get).toHaveBeenCalledTimes(1);
      expect(mockedAxios.get.mock.calls[0][0]).toBe(URL_INTEGRACIONES);
      expect(mockedAxios.get.mock.calls[0][1]).toMatchObject({ headers: { "x-internal-token": "tok" }, timeout: 3000 });
    });

    it("ms-integrations con error 500 → 200 con ok:false (la pantalla no se cae)", async () => {
      resolveSession.mockResolvedValueOnce(SUPERADMIN);
      mockedAxios.get.mockRejectedValueOnce({ response: { status: 500 }, message: "boom" });
      const res = await GET(req("Bearer real", "integraciones"));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: false });
    });

    it("una fila mal formada responde 200 con ok:false, no 500", async () => {
      resolveSession.mockResolvedValueOnce(SUPERADMIN);
      mockedAxios.get.mockResolvedValueOnce({ data: [null] });
      const res = await GET(req("Bearer real", "integraciones"));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: false });
    });
  });

  describe("parte=comprobantes (T5-4, Perfil 360)", () => {
    const EMPRESA = "0a0a0a0a-1111-4222-8333-444444444444";
    const URL_SUNAT = `http://sunat/api/v1/internal/platform/companies/${EMPRESA}/documents?days=30`;
    const fila = (tipo: string, nombre: string, guia = false) => ({
      tipo,
      nombre,
      emitidos: 0,
      aceptados: 0,
      pendientes: 0,
      rechazados: 0,
      anulados: 0,
      montoAceptado: guia ? null : 0,
      montoAceptadoUsd: guia ? null : 0,
    });
    const DOCUMENTOS = {
      companyId: EMPRESA,
      from: "2026-11-11",
      to: "2026-12-10",
      days: 30,
      porTipo: [
        { ...fila("01", "Factura"), emitidos: 3, aceptados: 2, pendientes: 1, montoAceptado: 236, montoAceptadoUsd: 50 },
        fila("03", "Boleta"),
        fila("07", "Nota de crédito"),
        fila("08", "Nota de débito"),
        fila("09", "Guía de remisión", true),
      ],
      totales: { emitidos: 3, aceptados: 2, pendientes: 1, rechazados: 0, anulados: 0, montoAceptadoNeto: 236, montoAceptadoNetoUsd: 50 },
      ultimos: [{ serieNumero: "F001-00000003", tipo: "01", monto: 118, moneda: "PEN", estado: "aceptado", fecha: "2026-12-10" }],
    };
    const conEmpresa = (companyId: string | null) =>
      new Request(`http://localhost/api/superadmin/plataforma?parte=comprobantes${companyId === null ? "" : `&companyId=${encodeURIComponent(companyId)}`}`, {
        headers: { Authorization: "Bearer real" },
      });

    it("sin Authorization → 401, sin llamar a ms-auth ni a ms-sunat", async () => {
      const res = await GET(new Request(`http://localhost/api/superadmin/plataforma?parte=comprobantes&companyId=${EMPRESA}`));
      expect(res.status).toBe(401);
      expect(resolveSession).not.toHaveBeenCalled();
      expect(mockedAxios.get).not.toHaveBeenCalled();
    });

    it.each([401, 403, 503] as const)("sesión %i → ese estado y el token interno no sale", async (status) => {
      resolveSession.mockResolvedValueOnce({ ok: false, status });
      const res = await GET(conEmpresa(EMPRESA));
      expect(res.status).toBe(status);
      expect(mockedAxios.get).not.toHaveBeenCalled();
    });

    it.each([null, "", "c-1", "../emitted", `${EMPRESA}/../../problems`, `${EMPRESA}?days=90`, "0a0a0a0a11114222833344444444444"])(
      "companyId «%s» no es un uuid → 400 y no llama a ms-sunat",
      async (companyId) => {
        resolveSession.mockResolvedValueOnce(SUPERADMIN);
        const res = await GET(conEmpresa(companyId));
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ error: "companyId no válido" });
        expect(mockedAxios.get).not.toHaveBeenCalled();
      },
    );

    it("ok: pide los 30 días de esa empresa a ms-sunat con el token interno y 3 s, y devuelve el bloque", async () => {
      resolveSession.mockResolvedValueOnce(SUPERADMIN);
      mockedAxios.get.mockResolvedValueOnce({ data: DOCUMENTOS });
      const res = await GET(conEmpresa(EMPRESA));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true, data: DOCUMENTOS });
      expect(mockedAxios.get).toHaveBeenCalledTimes(1);
      expect(mockedAxios.get.mock.calls[0][0]).toBe(URL_SUNAT);
      expect(mockedAxios.get.mock.calls[0][1]).toMatchObject({ headers: { "x-internal-token": "tok" }, timeout: 3000 });
    });

    it("la caché es por empresa: otra empresa vuelve a preguntar, la misma no (30 s)", async () => {
      const OTRA = "0b0b0b0b-1111-4222-8333-444444444444";
      resolveSession.mockResolvedValue(SUPERADMIN);
      mockedAxios.get.mockResolvedValue({ data: DOCUMENTOS });
      await GET(conEmpresa(EMPRESA));
      await GET(conEmpresa(EMPRESA.toUpperCase()));
      await GET(conEmpresa(OTRA));
      expect(mockedAxios.get.mock.calls.map((c) => c[0])).toEqual([URL_SUNAT, `http://sunat/api/v1/internal/platform/companies/${OTRA}/documents?days=30`]);
    });

    it("ms-sunat con error → 200 con ok:false (la ficha no se cae) y la falla no se guarda", async () => {
      resolveSession.mockResolvedValue(SUPERADMIN);
      mockedAxios.get.mockRejectedValueOnce({ response: { status: 500 }, message: "boom" }).mockResolvedValueOnce({ data: DOCUMENTOS });
      const falla = await GET(conEmpresa(EMPRESA));
      expect(falla.status).toBe(200);
      expect(await falla.json()).toEqual({ ok: false });
      expect((await (await GET(conEmpresa(EMPRESA))).json()).ok).toBe(true);
      expect(mockedAxios.get).toHaveBeenCalledTimes(2);
    });

    it("una respuesta con otra forma → 200 con ok:false, no 500", async () => {
      resolveSession.mockResolvedValueOnce(SUPERADMIN);
      mockedAxios.get.mockResolvedValueOnce({ data: { ...DOCUMENTOS, porTipo: [null] } });
      const res = await GET(conEmpresa(EMPRESA));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: false });
    });
  });

  it("las variables que quitó el bloque anterior vuelven como estaban, no como el texto «undefined»", () => {
    expect(process.env.NEXT_PUBLIC_API_SUNAT).toBe("http://sunat");
    expect(process.env.INTERNAL_SERVICE_TOKEN).toBe("tok");
  });
});

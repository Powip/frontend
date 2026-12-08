/**
 * @jest-environment node
 *
 * Tests: GET /api/superadmin/plataforma?parte=uso-addons (FEAT-37 T4-2)
 * El token interno solo se usa si ms-auth confirma que el JWT es de un superadmin. Si ms-sunat falla, el bloque
 * cae solo: 200 con `sunat.ok false`.
 */
import axios from "axios";

import { resolveSuperadminSession } from "@/lib/server/superadminSession";

jest.mock("axios");
jest.mock("@/lib/server/superadminSession", () => ({ resolveSuperadminSession: jest.fn() }));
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

  it("las variables que quitó el bloque anterior vuelven como estaban, no como el texto «undefined»", () => {
    expect(process.env.NEXT_PUBLIC_API_SUNAT).toBe("http://sunat");
    expect(process.env.INTERNAL_SERVICE_TOKEN).toBe("tok");
  });
});

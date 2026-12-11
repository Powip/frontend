/**
 * @jest-environment node
 *
 * Tests: GET /api/superadmin/shopify-health (FEAT-22 M3)
 * El token interno solo se usa si ms-auth confirma que el JWT es válido y de un superadmin.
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

const req = (auth?: string) =>
  new Request("http://localhost/api/superadmin/shopify-health", {
    headers: auth ? { Authorization: auth } : {},
  });

describe("GET /api/superadmin/shopify-health", () => {
  let GET: (r: Request) => Promise<Response>;

  beforeAll(async () => {
    process.env.NEXT_PUBLIC_API_INTEGRATIONS = "http://integrations";
    process.env.NEXT_PUBLIC_API_USERS = "http://auth/api/v1";
    process.env.INTERNAL_SERVICE_TOKEN = "tok";
    ({ GET } = await import("../route"));
  });
  beforeEach(() => jest.resetAllMocks());

  it("sin Authorization → 401 y no llama a nadie", async () => {
    const res = await GET(req());
    expect(res.status).toBe(401);
    expect(mockedAxios.get).not.toHaveBeenCalled();
    expect(resolveSession).not.toHaveBeenCalled();
  });

  it.each([401, 403, 503] as const)(
    "shopifyHealthUsaLaMismaValidacion: si resolveSuperadminSession dice %s, responde eso y no usa el token interno",
    async (status) => {
      resolveSession.mockResolvedValueOnce({ ok: false, status });
      const res = await GET(req("Bearer real"));
      expect(res.status).toBe(status);
      expect(resolveSession).toHaveBeenCalledWith("Bearer real");
      expect(mockedAxios.get).not.toHaveBeenCalled();
    },
  );

  it("shopifyHealthDiceQueMsAuthNoResponde: el 503 lleva el mismo texto que el middleware y la ruta de plataforma", async () => {
    resolveSession.mockResolvedValueOnce({ ok: false, status: 503 });
    const res = await GET(req("Bearer real"));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "No se pudo validar la sesión: ms-auth no responde" });
  });

  it("superadmin confirmado por ms-auth → consulta ms-integrations con el token interno", async () => {
    resolveSession.mockResolvedValueOnce({ ok: true, userId: "7a7a7a7a-0000-4000-8000-000000000002" });
    mockedAxios.get.mockResolvedValueOnce({ data: { summary: { ok: 1 } } });
    const res = await GET(req("Bearer real"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ summary: { ok: 1 } });
    expect(mockedAxios.get.mock.calls).toEqual([
      ["http://integrations/shopify/health", { headers: { "x-internal-token": "tok" }, timeout: 10000 }],
    ]);
  });
});

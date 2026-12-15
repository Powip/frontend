/**
 * @jest-environment node
 *
 * /api/superadmin/* solo pasa si ms-auth confirma la sesión de un superadmin.
 */
import { NextRequest, type NextFetchEvent } from "next/server";
import { middleware } from "@/middleware";
import { resolveSuperadminSession } from "@/lib/server/superadminSession";
import { logSuperadminAccess } from "@/lib/server/superadminAccessLog";

// Solo se simula la consulta a ms-auth: el texto del 503 es el real, el mismo que ve la pantalla.
jest.mock("@/lib/server/superadminSession", () => ({
  ...jest.requireActual("@/lib/server/superadminSession"),
  resolveSuperadminSession: jest.fn(),
}));
jest.mock("@/lib/server/superadminAccessLog", () => ({ logSuperadminAccess: jest.fn().mockResolvedValue(undefined) }));
const accessLog = logSuperadminAccess as jest.MockedFunction<typeof logSuperadminAccess>;
const resolveSession = resolveSuperadminSession as jest.MockedFunction<typeof resolveSuperadminSession>;

const SUPERADMIN = "root@powip.test";
const VALID_EXP = () => Math.floor(Date.now() / 1000) + 3600;
const b64url = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const testToken = (payload: object) => `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url(payload)}.firma`;

const superadminRequest = (authorization?: string) =>
  new NextRequest("https://app.powip.lat/api/superadmin/leads", {
    headers: authorization ? { Authorization: authorization } : {},
  });

const passedThrough = (response: Response) => response.headers.get("x-middleware-next") === "1";

describe("middleware /api/superadmin", () => {
  beforeEach(() => resolveSession.mockReset());

  it("ms-auth rechaza la sesión → 401", async () => {
    resolveSession.mockResolvedValue({ ok: false, status: 401 });
    const auth = `Bearer ${testToken({ email: SUPERADMIN, exp: VALID_EXP(), platformAdmin: true })}`;
    const response = await middleware(superadminRequest(auth));
    expect(response.status).toBe(401);
    expect(passedThrough(response)).toBe(false);
    expect(resolveSession).toHaveBeenCalledWith(auth);
  });

  it("ms-auth confirma un email que no es de superadmin → 403", async () => {
    resolveSession.mockResolvedValue({ ok: false, status: 403 });
    const response = await middleware(superadminRequest(`Bearer ${testToken({ email: SUPERADMIN, exp: VALID_EXP(), platformAdmin: true })}`));
    expect(response.status).toBe(403);
    expect(passedThrough(response)).toBe(false);
  });

  it("ms-auth no responde → 503, nunca deja pasar", async () => {
    resolveSession.mockResolvedValue({ ok: false, status: 503 });
    const response = await middleware(superadminRequest(`Bearer ${testToken({ email: SUPERADMIN, exp: VALID_EXP(), platformAdmin: true })}`));
    expect(response.status).toBe(503);
    expect(passedThrough(response)).toBe(false);
  });

  it("middlewareDiceQueMsAuthNoResponde: el 503 lleva el texto de la spec (tanda-3 §5.2), que es el que sale en la pantalla", async () => {
    resolveSession.mockResolvedValue({ ok: false, status: 503 });
    const response = await middleware(superadminRequest(`Bearer ${testToken({ email: SUPERADMIN, exp: VALID_EXP(), platformAdmin: true })}`));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "No se pudo validar la sesión: ms-auth no responde" });
  });

  it("los textos de 401 y 403 no cambian", async () => {
    const auth = `Bearer ${testToken({ email: SUPERADMIN, exp: VALID_EXP(), platformAdmin: true })}`;
    resolveSession.mockResolvedValueOnce({ ok: false, status: 401 });
    expect(await (await middleware(superadminRequest(auth))).json()).toEqual({ error: "Unauthorized" });
    resolveSession.mockResolvedValueOnce({ ok: false, status: 403 });
    expect(await (await middleware(superadminRequest(auth))).json()).toEqual({ error: "Forbidden: Superadmin access required" });
  });

  it("superadmin real confirmado por ms-auth → pasa", async () => {
    resolveSession.mockResolvedValue({ ok: true, userId: "11111111-1111-4111-8111-111111111111" });
    const response = await middleware(superadminRequest(`Bearer ${testToken({ email: SUPERADMIN, exp: VALID_EXP(), platformAdmin: true })}`));
    expect(passedThrough(response)).toBe(true);
    expect(resolveSession).toHaveBeenCalledTimes(1);
  });

  it("ya no filtra por correo: con la pista platformAdmin, cualquier correo lo decide ms-auth (FEAT-37 T3-1)", async () => {
    resolveSession.mockResolvedValue({ ok: false, status: 403 });
    const auth = `Bearer ${testToken({ email: "vendedora@tienda.test", exp: VALID_EXP(), platformAdmin: true })}`;
    const response = await middleware(superadminRequest(auth));
    expect(response.status).toBe(403);
    expect(resolveSession).toHaveBeenCalledWith(auth);
  });

  it.each([
    ["sin el dato", {}],
    ["en false", { platformAdmin: false }],
    ["como texto", { platformAdmin: "true" }],
  ])("token vigente %s → 403 sin consultar a ms-auth", async (_case, extra) => {
    const response = await middleware(superadminRequest(`Bearer ${testToken({ email: SUPERADMIN, exp: VALID_EXP(), ...extra })}`));
    expect(response.status).toBe(403);
    expect(passedThrough(response)).toBe(false);
    expect(resolveSession).not.toHaveBeenCalled();
  });

  it.each([
    ["vencido", { email: SUPERADMIN, platformAdmin: true, exp: Math.floor(Date.now() / 1000) - 60 }],
    ["sin vencimiento", { email: SUPERADMIN, platformAdmin: true }],
  ])("middlewareConTokenVencidoNoEntra (%s) → 401 sin consultar a ms-auth", async (_case, payload) => {
    const response = await middleware(superadminRequest(`Bearer ${testToken(payload)}`));
    expect(response.status).toBe(401);
    expect(passedThrough(response)).toBe(false);
    expect(resolveSession).not.toHaveBeenCalled();
  });

  it("un token mal formado → 401 sin consultar a ms-auth", async () => {
    const response = await middleware(superadminRequest("Bearer no-es-un-jwt"));
    expect(response.status).toBe(401);
    expect(resolveSession).not.toHaveBeenCalled();
  });

  it("sin Authorization → 401 sin consultar a ms-auth", async () => {
    const response = await middleware(superadminRequest());
    expect(response.status).toBe(401);
    expect(resolveSession).not.toHaveBeenCalled();
  });

  it.each(["/api/%73uperadmin/leads", "/API/superadmin/leads", "/api/superadmin%2Fleads"])(
    "ruta normalizada (%s) sin Authorization → 401",
    async (path) => {
      const response = await middleware(new NextRequest(`https://app.powip.lat${path}`));
      expect(response.status).toBe(401);
    },
  );

  it("/live en el subdominio de una tienda sigue reescribiéndose sin pasar por ms-auth", async () => {
    const response = await middleware(new NextRequest("https://mitienda.powip.lat/live"));
    expect(response.headers.get("x-middleware-rewrite")).toContain("/live/mitienda");
    expect(resolveSession).not.toHaveBeenCalled();
  });
});

describe("registro de accesos de /api/superadmin (FEAT-23 T9)", () => {
  const USER = "7a7a7a7a-0000-4000-8000-000000000001";
  const auth = `Bearer ${testToken({ email: SUPERADMIN, exp: VALID_EXP(), platformAdmin: true })}`;
  const waitUntil = jest.fn();
  const event = { waitUntil } as unknown as NextFetchEvent;

  beforeEach(() => {
    resolveSession.mockReset();
    waitUntil.mockReset();
    accessLog.mockClear();
  });

  it("un acceso permitido queda con el id que confirmó ms-auth, sin la query", async () => {
    resolveSession.mockResolvedValue({ ok: true, userId: USER });
    const request = new NextRequest("https://app.powip.lat/api/superadmin/leads?search=ana@correo.test", {
      method: "PATCH",
      headers: { Authorization: auth, "x-forwarded-for": "200.1.2.3, 10.0.0.1", "user-agent": "Mozilla/5.0" },
    });
    const response = await middleware(request, event);
    expect(passedThrough(response)).toBe(true);
    expect(accessLog).toHaveBeenCalledWith({
      userId: USER,
      method: "PATCH",
      path: "/api/superadmin/leads",
      outcome: "allowed",
      status: 200,
      ip: "200.1.2.3",
      userAgent: "Mozilla/5.0",
    });
    expect(waitUntil).toHaveBeenCalledTimes(1);
  });

  it.each([401, 403, 503] as const)("un token que dice ser de superadmin y ms-auth responde %s queda como rechazado", async (status) => {
    resolveSession.mockResolvedValue({ ok: false, status });
    const response = await middleware(superadminRequest(auth), event);
    expect(response.status).toBe(status);
    expect(accessLog).toHaveBeenCalledWith(expect.objectContaining({ userId: null, outcome: "denied", status }));
  });

  it("lo que no pasa el filtro previo no se registra (un bot no llena la tabla)", async () => {
    await middleware(superadminRequest(), event);
    await middleware(superadminRequest("Bearer no-es-un-jwt"), event);
    await middleware(superadminRequest(`Bearer ${testToken({ email: "vendedora@tienda.test", exp: 1 })}`), event);
    await middleware(superadminRequest(`Bearer ${testToken({ exp: VALID_EXP() })}`), event);
    expect(accessLog).not.toHaveBeenCalled();
  });

  it("el registro no demora ni cambia la respuesta", async () => {
    resolveSession.mockResolvedValue({ ok: true, userId: USER });
    accessLog.mockReturnValueOnce(new Promise(() => undefined));
    const response = await middleware(superadminRequest(auth), event);
    expect(passedThrough(response)).toBe(true);
  });
});

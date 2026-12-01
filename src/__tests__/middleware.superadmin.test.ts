/**
 * @jest-environment node
 *
 * /api/superadmin/* solo pasa si ms-auth confirma la sesión de un superadmin.
 */
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";
import { resolveSuperadminSession } from "@/lib/server/superadminSession";
import { SUPERADMIN_EMAILS } from "@/config/permissions.config";

jest.mock("@/lib/server/superadminSession", () => ({ resolveSuperadminSession: jest.fn() }));
const resolveSession = resolveSuperadminSession as jest.MockedFunction<typeof resolveSuperadminSession>;

const SUPERADMIN = SUPERADMIN_EMAILS[0];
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
    const auth = `Bearer ${testToken({ email: SUPERADMIN })}`;
    const response = await middleware(superadminRequest(auth));
    expect(response.status).toBe(401);
    expect(passedThrough(response)).toBe(false);
    expect(resolveSession).toHaveBeenCalledWith(auth);
  });

  it("ms-auth confirma un email que no es de superadmin → 403", async () => {
    resolveSession.mockResolvedValue({ ok: false, status: 403 });
    const response = await middleware(superadminRequest(`Bearer ${testToken({ email: SUPERADMIN })}`));
    expect(response.status).toBe(403);
    expect(passedThrough(response)).toBe(false);
  });

  it("ms-auth no responde → 503, nunca deja pasar", async () => {
    resolveSession.mockResolvedValue({ ok: false, status: 503 });
    const response = await middleware(superadminRequest(`Bearer ${testToken({ email: SUPERADMIN })}`));
    expect(response.status).toBe(503);
    expect(passedThrough(response)).toBe(false);
  });

  it("superadmin real confirmado por ms-auth → pasa", async () => {
    resolveSession.mockResolvedValue({ ok: true, userId: "11111111-1111-4111-8111-111111111111" });
    const response = await middleware(superadminRequest(`Bearer ${testToken({ email: SUPERADMIN })}`));
    expect(passedThrough(response)).toBe(true);
    expect(resolveSession).toHaveBeenCalledTimes(1);
  });

  it("payload con un email que no es de superadmin → 403 sin consultar a ms-auth", async () => {
    const response = await middleware(superadminRequest(`Bearer ${testToken({ email: "vendedora@tienda.test" })}`));
    expect(response.status).toBe(403);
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

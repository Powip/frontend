/**
 * @jest-environment node
 *
 * La sesión de superadmin la confirma ms-auth (/auth/user/me).
 */
import { resolveSuperadminSession } from "../superadminSession";

const BASE = "http://auth/api/v1";
const ADMIN_ID = "44444444-4444-4444-8444-444444444444";
const ADMINS = [ADMIN_ID];

const respond = (status: number, body: unknown = {}) =>
  jest.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));

describe("resolveSuperadminSession", () => {
  it("ms-auth confirma un usuario cuyo id está en la lista → ok", async () => {
    const fetcher = respond(200, { id: ADMIN_ID, email: "admin@empresa.test" });
    const result = await resolveSuperadminSession("Bearer t", { fetcher, usersBaseUrl: BASE, superadminUserIds: ADMINS });
    expect(result).toEqual({ ok: true, userId: ADMIN_ID });
  });

  it("el id se compara sin importar mayúsculas (es un UUID)", async () => {
    const fetcher = respond(200, { id: ADMIN_ID.toUpperCase() });
    const result = await resolveSuperadminSession("Bearer t", { fetcher, usersBaseUrl: BASE, superadminUserIds: ADMINS });
    expect(result).toEqual({ ok: true, userId: ADMIN_ID });
  });

  it("mismo email con otras mayúsculas y otro id → 403", async () => {
    const fetcher = respond(200, { id: "11111111-1111-4111-8111-111111111111", email: "Admin@empresa.test" });
    const result = await resolveSuperadminSession("Bearer t", { fetcher, usersBaseUrl: BASE, superadminUserIds: ADMINS });
    expect(result).toEqual({ ok: false, status: 403 });
  });

  it("otro email y otro id → 403", async () => {
    const fetcher = respond(200, { id: "22222222-2222-4222-8222-222222222222", email: "otra@empresa.test" });
    const result = await resolveSuperadminSession("Bearer t", { fetcher, usersBaseUrl: BASE, superadminUserIds: ADMINS });
    expect(result).toEqual({ ok: false, status: 403 });
  });

  it("llama a /auth/user/me con el mismo Authorization, sin cache y con un signal de timeout", async () => {
    const fetcher = respond(200, { id: ADMIN_ID });
    await resolveSuperadminSession("Bearer abc", { fetcher, usersBaseUrl: BASE, superadminUserIds: ADMINS });
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe(`${BASE}/auth/user/me`);
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer abc");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.cache).toBe("no-store");
  });

  it("ms-auth devuelve un usuario que no está en la lista → 403", async () => {
    const fetcher = respond(200, { id: "33333333-3333-4333-8333-333333333333", email: "vendedora@tienda.test" });
    const result = await resolveSuperadminSession("Bearer t", { fetcher, usersBaseUrl: BASE, superadminUserIds: ADMINS });
    expect(result).toEqual({ ok: false, status: 403 });
  });

  it("ms-auth responde 200 sin id → 403", async () => {
    const fetcher = respond(200, { email: "admin@empresa.test" });
    const result = await resolveSuperadminSession("Bearer t", { fetcher, usersBaseUrl: BASE, superadminUserIds: ADMINS });
    expect(result).toEqual({ ok: false, status: 403 });
  });

  it.each([401, 403])("ms-auth rechaza el token (%i) → 401", async (status) => {
    const fetcher = respond(status);
    const result = await resolveSuperadminSession("Bearer t", { fetcher, usersBaseUrl: BASE, superadminUserIds: ADMINS });
    expect(result).toEqual({ ok: false, status: 401 });
  });

  it("ms-auth con error 500 → 503 (nunca deja pasar)", async () => {
    const fetcher = respond(500);
    const result = await resolveSuperadminSession("Bearer t", { fetcher, usersBaseUrl: BASE, superadminUserIds: ADMINS });
    expect(result).toEqual({ ok: false, status: 503 });
  });

  it.each([
    ["timeout", Object.assign(new Error("timeout"), { name: "TimeoutError" })],
    ["red caída", new TypeError("fetch failed")],
  ])("ms-auth no responde (%s) → 503", async (_case, error) => {
    const fetcher = jest.fn().mockRejectedValue(error);
    const result = await resolveSuperadminSession("Bearer t", { fetcher, usersBaseUrl: BASE, superadminUserIds: ADMINS });
    expect(result).toEqual({ ok: false, status: 503 });
  });

  it("respuesta 200 que no es JSON → 503", async () => {
    const fetcher = jest.fn().mockResolvedValue(new Response("<html>", { status: 200 }));
    const result = await resolveSuperadminSession("Bearer t", { fetcher, usersBaseUrl: BASE, superadminUserIds: ADMINS });
    expect(result).toEqual({ ok: false, status: 503 });
  });

  it("sin URL de ms-auth configurada → 503 sin llamar a nadie, con log de configuración", async () => {
    const logged = jest.spyOn(console, "error").mockImplementation(() => {});
    const fetcher = respond(200, { id: ADMIN_ID });
    const result = await resolveSuperadminSession("Bearer t", { fetcher, usersBaseUrl: "", superadminUserIds: ADMINS });
    expect(result).toEqual({ ok: false, status: 503 });
    expect(fetcher).not.toHaveBeenCalled();
    expect(logged).toHaveBeenCalledWith(expect.stringContaining("NEXT_PUBLIC_API_USERS"));
    logged.mockRestore();
  });
});

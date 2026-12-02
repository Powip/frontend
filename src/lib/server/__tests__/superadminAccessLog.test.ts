/**
 * @jest-environment node
 *
 * FEAT-23 T9 — registro de accesos al panel superadmin: quién, cuándo, qué ruta y con qué resultado.
 */
import { logSuperadminAccess } from "@/lib/server/superadminAccessLog";

const ENV = { supabaseUrl: "https://proyecto.supabase.co", serviceRoleKey: "clave-de-servicio" };
const entry = {
  userId: "72b70fd2-d67d-4b7f-89bd-6331ac2e8689",
  method: "GET",
  path: "/api/superadmin/leads",
  outcome: "allowed" as const,
  status: 200,
  ip: "200.1.2.3",
  userAgent: "Mozilla/5.0",
};
const ok = () => jest.fn().mockResolvedValue(new Response(null, { status: 201 }));

describe("logSuperadminAccess", () => {
  let error: jest.SpyInstance;
  beforeEach(() => {
    error = jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => error.mockRestore());

  it("inserta la fila con la service role y sin pedir la fila de vuelta", async () => {
    const fetcher = ok();
    await logSuperadminAccess(entry, { ...ENV, fetcher });
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe("https://proyecto.supabase.co/rest/v1/superadmin_access_log");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      apikey: "clave-de-servicio",
      Authorization: "Bearer clave-de-servicio",
      Prefer: "return=minimal",
    });
    expect(JSON.parse(init.body)).toEqual({
      user_id: entry.userId,
      method: "GET",
      path: "/api/superadmin/leads",
      outcome: "allowed",
      status: 200,
      ip: "200.1.2.3",
      user_agent: "Mozilla/5.0",
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("recorta ruta y user-agent largos y guarda null donde no hay dato", async () => {
    const fetcher = ok();
    await logSuperadminAccess(
      { ...entry, userId: null, ip: null, userAgent: "x".repeat(1000), path: `/api/superadmin/${"a".repeat(1000)}` },
      { ...ENV, fetcher },
    );
    const body = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(body.user_id).toBeNull();
    expect(body.ip).toBeNull();
    expect(body.user_agent).toHaveLength(300);
    expect(body.path).toHaveLength(500);
  });

  it.each([
    ["la base rechaza", jest.fn().mockResolvedValue(new Response("no existe la tabla", { status: 404 }))],
    ["no hay red", jest.fn().mockRejectedValue(new TypeError("fetch failed"))],
  ])("si %s, no lanza: queda una línea en el log sin la clave", async (_caso, fetcher) => {
    await expect(logSuperadminAccess(entry, { ...ENV, fetcher })).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledTimes(1);
    const linea = JSON.stringify(error.mock.calls[0]);
    expect(linea).toContain("SUPERADMIN_ACCESS_LOG_FAIL");
    expect(linea).toContain("/api/superadmin/leads");
    expect(linea).not.toContain("clave-de-servicio");
  });

  it("sin URL o sin service role no llama a la base y lo deja en el log", async () => {
    const fetcher = ok();
    await logSuperadminAccess(entry, { supabaseUrl: "", serviceRoleKey: "", fetcher });
    expect(fetcher).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(1);
  });
});

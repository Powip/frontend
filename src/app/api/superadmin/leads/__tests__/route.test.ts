/**
 * @jest-environment node
 *
 * Tests: GET /api/superadmin/leads (la lista de leads del CRM). Si no se puede leer `leads` o `landing_leads` responde 502,
 * nunca una lista vacía con 200: Adquisición mostraría «Demos hoy 0» y «No hay leads sin abordar» como reales (FEAT-37 T6-2b).
 * Datos inventados.
 */
import { createAdminClient } from "@/utils/supabase/admin";

jest.mock("@/utils/supabase/admin", () => ({ createAdminClient: jest.fn() }));

type Respuesta = { data: unknown; error: unknown };

/** Un cliente de Supabase cuyo `from(tabla).select().…order()` resuelve con lo que se le pasa para esa tabla. */
const clienteCon = (porTabla: Record<string, Respuesta>) => ({
  from: (tabla: string) => {
    const constructor: Record<string, unknown> = {};
    constructor.select = () => constructor;
    constructor.eq = () => constructor;
    constructor.or = () => constructor;
    constructor.order = () => Promise.resolve(porTabla[tabla]);
    return constructor;
  },
});

const leadDe = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  contact_name: `Contacto ${id}`,
  business_name: `Negocio ${id}`,
  phone_whatsapp: null,
  source: "instagram",
  pipeline_stage: "contactado",
  created_at: "2026-12-01T10:00:00Z",
  ...over,
});

describe("GET /api/superadmin/leads", () => {
  let GET: (request: Request) => Promise<Response>;
  let consola: jest.SpyInstance;
  beforeAll(async () => {
    ({ GET } = await import("../route"));
  });
  beforeEach(() => {
    jest.resetAllMocks();
    consola = jest.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => consola.mockRestore());

  const pedir = (query = "") => GET(new Request(`http://localhost/api/superadmin/leads${query}`));

  it("si la base de leads responde con error, 502 y sin lista (no un 200 con «[]»)", async () => {
    (createAdminClient as jest.Mock).mockReturnValue(
      clienteCon({ leads: { data: null, error: { message: "caída" } }, landing_leads: { data: [], error: null } }),
    );
    const res = await pedir();
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body).toEqual({ error: "No se pudo leer los leads del CRM" });
    expect(body).not.toHaveProperty("data");
    expect(consola).toHaveBeenCalled();
  });

  it("si falla `landing_leads` también es un error: no devuelve una lista parcial como si estuviera completa", async () => {
    (createAdminClient as jest.Mock).mockReturnValue(
      clienteCon({
        leads: { data: [leadDe("l1")], error: null },
        landing_leads: { data: null, error: { message: "caída" } },
      }),
    );
    const res = await pedir();
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body).toEqual({ error: "No se pudo leer los leads del CRM" });
    expect(body).not.toHaveProperty("data");
    expect(consola).toHaveBeenCalled();
  });

  it("si algo se rompe al leer, 502 y sin lista", async () => {
    (createAdminClient as jest.Mock).mockImplementation(() => {
      throw new Error("sin conexión");
    });
    const res = await pedir();
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body).toEqual({ error: "No se pudo leer los leads del CRM" });
    expect(body).not.toHaveProperty("data");
    expect(consola).toHaveBeenCalled();
  });

  it("con las dos tablas leídas devuelve los leads y los de la landing juntos, sin repetir por teléfono", async () => {
    (createAdminClient as jest.Mock).mockReturnValue(
      clienteCon({
        leads: {
          data: [leadDe("l1", { phone_whatsapp: "+51 900 000 001", created_at: "2026-12-02T10:00:00Z" })],
          error: null,
        },
        landing_leads: {
          data: [
            { id: "w1", full_name: "Ana Pérez", company: "Kunca", phone: "+51 900 000 001", created_at: "2026-11-30T10:00:00Z" },
            { id: "w2", full_name: "Luis Gómez", company: "Livii", phone: "+51 900 000 002", created_at: "2026-12-01T10:00:00Z" },
          ],
          error: null,
        },
      }),
    );
    const res = await pedir();
    expect(res.status).toBe(200);
    const body = await res.json();
    // El de la landing con el mismo teléfono que uno del CRM (y más viejo) no se repite: queda el del CRM.
    expect(body.data.map((l: { id: string }) => l.id)).toEqual(["l1", "w2"]);
    expect(body.pagination.total).toBe(2);
    expect(body.data[1]).toMatchObject({ contact_name: "Luis Gómez", business_name: "Livii", source: "landing", pipeline_stage: "nuevo" });
  });

  it("sin leads en ninguna tabla es una lista vacía con 200 (eso sí es un «no hay»)", async () => {
    (createAdminClient as jest.Mock).mockReturnValue(
      clienteCon({ leads: { data: [], error: null }, landing_leads: { data: [], error: null } }),
    );
    const res = await pedir();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toEqual([]);
    expect(body.pagination.total).toBe(0);
  });

  it("con un filtro que no aplica a la landing no la lee, así que su caída no cuenta", async () => {
    (createAdminClient as jest.Mock).mockReturnValue(
      clienteCon({
        leads: { data: [leadDe("l1")], error: null },
        landing_leads: { data: null, error: { message: "caída" } },
      }),
    );
    const res = await pedir("?stage=contactado");
    expect(res.status).toBe(200);
    expect((await res.json()).data.map((l: { id: string }) => l.id)).toEqual(["l1"]);
  });
});

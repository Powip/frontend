/**
 * @jest-environment node
 *
 * Tests: GET /api/superadmin/pipeline/summary (resumen del CRM). Si no se puede leer la base responde 502, nunca un
 * resumen en cero: el embudo del Dashboard y los KPIs del CRM lo mostrarían como real (FEAT-37 T6-2a). Datos inventados.
 */
import { createAdminClient } from "@/utils/supabase/admin";

jest.mock("@/utils/supabase/admin", () => ({ createAdminClient: jest.fn() }));

/** Un cliente de Supabase cuyo `from("leads").select(...)` resuelve con lo que se le pasa. */
const clienteCon = (respuesta: { data: unknown; error: unknown }) => ({
  from: () => ({ select: () => Promise.resolve(respuesta) }),
});

describe("GET /api/superadmin/pipeline/summary", () => {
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

  const pedir = () => GET(new Request("http://localhost/api/superadmin/pipeline/summary"));

  it("si la base responde con error, 502 sin ceros", async () => {
    (createAdminClient as jest.Mock).mockReturnValue(clienteCon({ data: null, error: { message: "caída" } }));
    const res = await pedir();
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body).toEqual({ error: "No se pudo leer el CRM" });
    expect(body).not.toHaveProperty("states_count");
    expect(body).not.toHaveProperty("effectiveness");
    expect(consola).toHaveBeenCalled();
  });

  it("si algo se rompe al leer, 502 sin ceros", async () => {
    (createAdminClient as jest.Mock).mockImplementation(() => {
      throw new Error("sin conexión");
    });
    const res = await pedir();
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "No se pudo leer el CRM" });
    expect(consola).toHaveBeenCalled();
  });

  it("con la base leída cuenta los leads por etapa (las 12, en 0 las que no tienen) y la efectividad", async () => {
    (createAdminClient as jest.Mock).mockReturnValue(
      clienteCon({
        data: [
          { id: "l1", pipeline_stage: "nuevo", assigned_to: null, created_at: "2020-01-01T00:00:00Z" },
          { id: "l2", pipeline_stage: "contactado", assigned_to: "Ana Pérez", created_at: "2020-01-01T00:00:00Z" },
          { id: "l3", pipeline_stage: "cerrado", assigned_to: "Ana Pérez", created_at: "2020-01-01T00:00:00Z" },
          { id: "l4", pipeline_stage: "demo_agendada", assigned_to: "Luis Gómez", created_at: "2020-01-01T00:00:00Z" },
        ],
        error: null,
      }),
    );
    const res = await pedir();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.states_count).toEqual({
      nuevo: 1,
      contactado: 1,
      respondio: 0,
      demo_pendiente: 0,
      demo_agendada: 1,
      demo_realizada: 0,
      pendiente_decision: 0,
      pendiente_pago: 0,
      pago_recibido: 0,
      cerrado: 1,
      perdido: 0,
      cancelado: 0,
    });
    // 1 cerrado de 3 contactados (todos menos «nuevo»).
    expect(body.effectiveness).toBe(33.3);
  });
});

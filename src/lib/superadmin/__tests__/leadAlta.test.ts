/**
 * Tests: «Dar de alta» del CRM (FEAT-37 E2, F8): qué datos del lead pasan al alta y qué se le escribe al lead después.
 * Datos inventados.
 */
import { actualizarLeadTrasAlta, prefillDeLead } from "../leadAlta";

const mockFetch = jest.fn();
const respuesta = (ok: boolean, cuerpo: unknown = {}, statusText = "") => ({ ok, status: ok ? 200 : 500, statusText, json: async () => cuerpo });

beforeEach(() => {
  mockFetch.mockReset().mockResolvedValue(respuesta(true));
  global.fetch = mockFetch as unknown as typeof fetch;
});

describe("prefillDeLead", () => {
  it("toma correo, nombre, teléfono y empresa del lead", () => {
    expect(
      prefillDeLead({
        contact_name: "Lia Prueba Lead",
        email: "lia@ejemplo.test",
        phone_whatsapp: "999222333",
        business_name: "Tienda de prueba",
        plan_interest: "basic",
        orders_per_day: 40,
      }),
    ).toEqual({ email: "lia@ejemplo.test", nombre: "Lia", apellido: "Prueba Lead", telefono: "999222333", empresa: "Tienda de prueba" });
  });

  it("un solo nombre no inventa apellido y lo que falta queda sin definir", () => {
    expect(prefillDeLead({ contact_name: "  Lia  ", email: "  ", business_name: "" })).toEqual({
      email: undefined,
      nombre: "Lia",
      apellido: undefined,
      telefono: undefined,
      empresa: undefined,
    });
  });

  it("una activación con su lead adentro usa los datos del lead", () => {
    expect(prefillDeLead({ id: "a1", lead: { contact_name: "Lia Prueba", email: "lia@ejemplo.test", phone_whatsapp: "999", business_name: "Tienda" } })).toEqual({
      email: "lia@ejemplo.test",
      nombre: "Lia",
      apellido: "Prueba",
      telefono: "999",
      empresa: "Tienda",
    });
  });
});

/** Un servidor de mentira: lee y crea activaciones y acepta el resto. `existentes` son las filas que ya hay. */
function servidor(opciones: { existentes?: Array<Record<string, unknown>>; alCrear?: () => ReturnType<typeof respuesta> } = {}) {
  const existentes = opciones.existentes ?? [];
  mockFetch.mockImplementation(async (url: string, init?: { method?: string }) => {
    if (url === ACTIVACIONES && (init?.method ?? "GET") === "GET") return respuesta(true, { data: existentes });
    if (url === ACTIVACIONES && init?.method === "POST") return opciones.alCrear ? opciones.alCrear() : respuesta(true, { data: { id: "act-nueva" } });
    return respuesta(true);
  });
}
const ACTIVACIONES = "/api/superadmin/leads/activations";
const urls = () => mockFetch.mock.calls.map(([url, init]) => `${init?.method ?? "GET"} ${url}`);

describe("actualizarLeadTrasAlta", () => {
  it("leadSinActivacionLaCreaYLaCierra", async () => {
    servidor({ existentes: [{ id: "act-otra", lead_id: "lead-2" }] });
    await actualizarLeadTrasAlta({
      lead: { id: "lead-1", business_name: "Tienda de prueba", contact_name: "Lia Prueba", plan_interest: "basic", assigned_to: "asesor-1", email: "lia@ejemplo.test" },
      businessId: "c-1",
      token: "t",
    });
    expect(urls()).toEqual([
      "POST /api/superadmin/businesses/c-1/onboarding",
      `GET ${ACTIVACIONES}`,
      `POST ${ACTIVACIONES}`,
      `PATCH ${ACTIVACIONES}/act-nueva`,
      "PATCH /api/superadmin/leads/lead-1",
    ]);
    // La lectura y la creación van con la sesión.
    expect(mockFetch.mock.calls[1][1].headers).toEqual({ Authorization: "Bearer t" });
    expect(mockFetch.mock.calls[2][1].headers).toEqual({ "Content-Type": "application/json", Authorization: "Bearer t" });
    expect(JSON.parse(mockFetch.mock.calls[2][1].body)).toEqual({
      lead_id: "lead-1",
      business_name: "Tienda de prueba",
      contact_name: "Lia Prueba",
      plan: "basic",
      assigned_to: "asesor-1",
    });
    // Después se cierra igual que antes.
    expect(JSON.parse(mockFetch.mock.calls[3][1].body)).toEqual({
      activation_status: "alta_completa",
      activation_date: expect.any(String),
      business_id: "c-1",
    });
    expect(JSON.parse(mockFetch.mock.calls[4][1].body)).toEqual({ pipeline_stage: "cerrado", business_id: "c-1" });
  });

  it("leadConActivacionUsaLaQueYaExiste", async () => {
    servidor({ existentes: [{ id: "act-otra", lead_id: "lead-2" }, { id: "act-7", lead_id: "lead-1" }] });
    await actualizarLeadTrasAlta({ lead: { id: "lead-1" }, businessId: "c-1", token: "t" });
    expect(urls()).toEqual([
      "POST /api/superadmin/businesses/c-1/onboarding",
      `GET ${ACTIVACIONES}`,
      `PATCH ${ACTIVACIONES}/act-7`,
      "PATCH /api/superadmin/leads/lead-1",
    ]);
  });

  it("filaDeActivacionUsaSuId", async () => {
    servidor();
    await actualizarLeadTrasAlta({ lead: { id: "act-1", lead: { id: "lead-9" }, lead_id: "lead-8" }, businessId: "c-1", token: "t" });
    // Una fila de activación ya trae su id y el de su lead: no se lee ni se crea nada.
    expect(urls()).toEqual([
      "POST /api/superadmin/businesses/c-1/onboarding",
      `PATCH ${ACTIVACIONES}/act-1`,
      "PATCH /api/superadmin/leads/lead-9",
    ]);

    mockFetch.mockClear();
    await actualizarLeadTrasAlta({ lead: { id: "act-2", lead_id: "lead-8" }, businessId: "c-1", token: "t" });
    expect(urls()).toEqual([
      "POST /api/superadmin/businesses/c-1/onboarding",
      `PATCH ${ACTIVACIONES}/act-2`,
      "PATCH /api/superadmin/leads/lead-8",
    ]);
  });

  it("activacionDuplicada409RecuperaLaExistente", async () => {
    // La primera lectura no la ve; otra pestaña la crea justo antes del POST y el servidor contesta 409.
    let lecturas = 0;
    mockFetch.mockImplementation(async (url: string, init?: { method?: string }) => {
      if (url === ACTIVACIONES && (init?.method ?? "GET") === "GET") return respuesta(true, { data: ++lecturas === 1 ? [] : [{ id: "act-5", lead_id: "lead-1" }] });
      if (url === ACTIVACIONES && init?.method === "POST") return { ...respuesta(false, { error: "Activation already exists for this lead" }), status: 409 };
      return respuesta(true);
    });
    await actualizarLeadTrasAlta({ lead: { id: "lead-1" }, businessId: "c-1", token: "t" });
    expect(urls()).toEqual([
      "POST /api/superadmin/businesses/c-1/onboarding",
      `GET ${ACTIVACIONES}`,
      `POST ${ACTIVACIONES}`,
      `GET ${ACTIVACIONES}`,
      `PATCH ${ACTIVACIONES}/act-5`,
      "PATCH /api/superadmin/leads/lead-1",
    ]);
  });

  it("un 409 que no deja ver la activación es un error y no sigue", async () => {
    servidor({ alCrear: () => ({ ...respuesta(false, { error: "Activation already exists for this lead" }), status: 409 }) });
    await expect(actualizarLeadTrasAlta({ lead: { id: "lead-1" }, businessId: "c-1", token: "t" })).rejects.toThrow(
      "Error al crear la activación: Activation already exists for this lead",
    );
    expect(urls().some((u) => u.startsWith("PATCH"))).toBe(false);
  });

  it("si no se puede leer o crear la activación lanza el error y no toca el lead", async () => {
    mockFetch.mockImplementation(async (url: string, init?: { method?: string }) =>
      url === ACTIVACIONES && (init?.method ?? "GET") === "GET" ? respuesta(false, { error: "sin acceso" }, "Forbidden") : respuesta(true),
    );
    await expect(actualizarLeadTrasAlta({ lead: { id: "lead-1" }, businessId: "c-1", token: "t" })).rejects.toThrow(
      "Error al leer las activaciones: sin acceso",
    );
    expect(urls().some((u) => u.startsWith("PATCH"))).toBe(false);

    servidor({ alCrear: () => respuesta(false, { error: "falló el insert" }) });
    await expect(actualizarLeadTrasAlta({ lead: { id: "lead-1" }, businessId: "c-1", token: "t" })).rejects.toThrow(
      "Error al crear la activación: falló el insert",
    );
  });

  it("sin token solo intenta el onboarding y no toca el estado del lead", async () => {
    servidor();
    await actualizarLeadTrasAlta({ lead: { id: "lead-1" }, businessId: "c-1" });
    expect(urls()).toEqual(["POST /api/superadmin/businesses/c-1/onboarding"]);
  });

  it("si la activación no se guarda lanza el error del servidor y no sigue con el lead", async () => {
    mockFetch.mockImplementation(async (url: string, init?: { method?: string }) => {
      if (url === `${ACTIVACIONES}/act-1`) return respuesta(false, { error: "no hay fila" }, "Internal Server Error");
      return init?.method === undefined && url === ACTIVACIONES ? respuesta(true, { data: [] }) : respuesta(true);
    });
    await expect(actualizarLeadTrasAlta({ lead: { id: "act-1", lead_id: "lead-1" }, businessId: "c-1", token: "t" })).rejects.toThrow(
      "Error al actualizar activación: no hay fila",
    );
    expect(urls()).toEqual(["POST /api/superadmin/businesses/c-1/onboarding", `PATCH ${ACTIVACIONES}/act-1`]);
  });

  it("si el lead no se cierra lanza el error: el alta ya está hecha pero el lead quedó sin su empresa", async () => {
    mockFetch.mockImplementation(async (url: string, init?: { method?: string }) => {
      if (url === "/api/superadmin/leads/lead-1") return respuesta(false, { error: "x" });
      if (url === ACTIVACIONES && init?.method === undefined) return respuesta(true, { data: [{ id: "act-1", lead_id: "lead-1" }] });
      return respuesta(true);
    });
    await expect(actualizarLeadTrasAlta({ lead: { id: "lead-1" }, businessId: "c-1", token: "t" })).rejects.toThrow("Error al cerrar el lead: x");
    // La activación sí se cerró antes: nada se deshace.
    expect(urls()).toContain(`PATCH ${ACTIVACIONES}/act-1`);
    expect(urls().some((u) => u.startsWith("DELETE"))).toBe(false);
  });
});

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

describe("actualizarLeadTrasAlta", () => {
  it("la activación va por el id de la fila y el lead por lead.lead.id, lead_id o la fila", async () => {
    await actualizarLeadTrasAlta({ lead: { id: "act-1", lead: { id: "lead-9" }, lead_id: "lead-8" }, businessId: "c-1", token: "t" });
    expect(mockFetch.mock.calls.map(([url]) => url)).toEqual([
      "/api/superadmin/businesses/c-1/onboarding",
      "/api/superadmin/leads/activations/act-1",
      "/api/superadmin/leads/lead-9",
    ]);

    mockFetch.mockClear();
    await actualizarLeadTrasAlta({ lead: { id: "act-2", lead_id: "lead-8" }, businessId: "c-1", token: "t" });
    expect(mockFetch.mock.calls[2][0]).toBe("/api/superadmin/leads/lead-8");

    mockFetch.mockClear();
    await actualizarLeadTrasAlta({ lead: { id: "lead-1" }, businessId: "c-1", token: "t" });
    expect(mockFetch.mock.calls[1][0]).toBe("/api/superadmin/leads/activations/lead-1");
    expect(mockFetch.mock.calls[2][0]).toBe("/api/superadmin/leads/lead-1");
  });

  it("sin token solo intenta el onboarding y no toca el estado del lead", async () => {
    await actualizarLeadTrasAlta({ lead: { id: "lead-1" }, businessId: "c-1" });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][0]).toBe("/api/superadmin/businesses/c-1/onboarding");
  });

  it("si la activación no se guarda lanza el error del servidor y no sigue con el lead", async () => {
    mockFetch.mockImplementation(async (url: string) =>
      url.includes("/activations/") ? respuesta(false, { error: "no hay fila" }, "Internal Server Error") : respuesta(true),
    );
    await expect(actualizarLeadTrasAlta({ lead: { id: "lead-1" }, businessId: "c-1", token: "t" })).rejects.toThrow(
      "Error al actualizar activación: no hay fila",
    );
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("si el lead no se cierra solo avisa en la consola y termina", async () => {
    const aviso = jest.spyOn(console, "warn").mockImplementation(() => {});
    mockFetch.mockImplementation(async (url: string) => (url === "/api/superadmin/leads/lead-1" ? respuesta(false, { error: "x" }) : respuesta(true)));
    await expect(actualizarLeadTrasAlta({ lead: { id: "lead-1" }, businessId: "c-1", token: "t" })).resolves.toBeUndefined();
    expect(aviso).toHaveBeenCalledWith("[LeadAlta] No se pudo cerrar el lead:", "x");
    aviso.mockRestore();
  });
});

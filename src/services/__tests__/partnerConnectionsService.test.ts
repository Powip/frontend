/**
 * Tests: servicio de conexiones con partners (FEAT-38 T1). Datos inventados.
 */
import axiosAuth from "@/lib/axiosAuth";
import {
  acceptConsent,
  adminCreateConnection,
  adminGenerateKey,
  adminListConnections,
  adminRevokeKey,
  adminSetConnectionState,
  disconnectMyConnection,
  listMyConnections,
  mensajeErrorPartner,
  PARTNER_CONSENT_VERSION,
} from "../partnerConnectionsService";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));

const BASE = "https://integrations.test";
const get = axiosAuth.get as jest.Mock;
const post = axiosAuth.post as jest.Mock;
const vista = { id: "c1", status: "active", keys: [] };

let base: string | undefined;
beforeAll(() => {
  base = process.env.NEXT_PUBLIC_API_INTEGRATIONS;
  process.env.NEXT_PUBLIC_API_INTEGRATIONS = BASE;
});
afterAll(() => {
  if (base === undefined) delete process.env.NEXT_PUBLIC_API_INTEGRATIONS;
  else process.env.NEXT_PUBLIC_API_INTEGRATIONS = base;
});
beforeEach(() => {
  get.mockReset().mockResolvedValue({ data: [vista] });
  post.mockReset().mockResolvedValue({ data: vista });
});

it("generar una clave llama a la URL exacta de la conexión y devuelve la clave y la conexión", async () => {
  post.mockResolvedValue({ data: { key: "pwp_live_abc", connection: vista } });
  const r = await adminGenerateKey("c1");
  expect(post).toHaveBeenCalledWith(`${BASE}/partner-admin/connections/c1/keys`, {});
  expect(r).toEqual({ key: "pwp_live_abc", connection: vista });
});

it("generar una clave con nombre lo manda en el cuerpo", async () => {
  post.mockResolvedValue({ data: { key: "pwp_live_abc", connection: vista } });
  await adminGenerateKey("c1", "Wizybot producción");
  expect(post).toHaveBeenCalledWith(`${BASE}/partner-admin/connections/c1/keys`, { name: "Wizybot producción" });
});

it("lista las conexiones de una empresa con companyId", async () => {
  expect(await adminListConnections("co1")).toEqual([vista]);
  expect(get).toHaveBeenCalledWith(`${BASE}/partner-admin/connections`, { params: { companyId: "co1" } });
});

it("crea una conexión con empresa, partner y tienda", async () => {
  expect(await adminCreateConnection({ companyId: "co1", partner: "wizybot", storeId: "s1" })).toEqual(vista);
  expect(post).toHaveBeenCalledWith(`${BASE}/partner-admin/connections`, { companyId: "co1", partner: "wizybot", storeId: "s1" });
});

it("revoca una clave y cambia el estado de una conexión por su ruta", async () => {
  await adminRevokeKey("c1", "k1");
  expect(post).toHaveBeenLastCalledWith(`${BASE}/partner-admin/connections/c1/keys/k1/revoke`);
  for (const accion of ["suspend", "reactivate", "disconnect"] as const) {
    expect(await adminSetConnectionState("c1", accion)).toEqual(vista);
    expect(post).toHaveBeenLastCalledWith(`${BASE}/partner-admin/connections/c1/${accion}`);
  }
});

it("las rutas del comerciante: listar, aceptar el texto y desconectar", async () => {
  expect(await listMyConnections()).toEqual([vista]);
  expect(get).toHaveBeenCalledWith(`${BASE}/partner-connections`);
  await acceptConsent("c1", PARTNER_CONSENT_VERSION);
  expect(post).toHaveBeenLastCalledWith(`${BASE}/partner-connections/c1/consent`, { version: "2026-12-v1" });
  await disconnectMyConnection("c1");
  expect(post).toHaveBeenLastCalledWith(`${BASE}/partner-connections/c1/disconnect`);
});

it("la versión del texto de consentimiento es la del backend", () => {
  expect(PARTNER_CONSENT_VERSION).toBe("2026-12-v1");
});

it("el mensaje de error es el del backend; si es una lista, se une; si no hay, uno genérico", () => {
  const conMensaje = (message: unknown) => ({ response: { status: 409, data: { message } } });
  expect(mensajeErrorPartner(conMensaje("Esa tienda ya tiene una conexión con Wizybot."))).toBe("Esa tienda ya tiene una conexión con Wizybot.");
  expect(mensajeErrorPartner(conMensaje(["storeId must be a UUID", "partner inválido"]))).toBe("storeId must be a UUID. partner inválido");
  expect(mensajeErrorPartner({ response: { status: 500, data: {} } })).toBe("No se pudo completar la acción. Intenta de nuevo.");
  expect(mensajeErrorPartner(new Error("Network Error"))).toBe("No se pudo conectar. Intenta de nuevo.");
});

/**
 * Tests: servicio de conexiones con partners (FEAT-38 T1). Datos inventados.
 */
import axiosAuth from "@/lib/axiosAuth";
import {
  acceptConsent,
  actorLabel,
  adminCreateConnection,
  adminGenerateKey,
  adminGetWebhook,
  adminListConnections,
  adminListWebhookDeliveries,
  adminResendWebhookDelivery,
  adminRevokeKey,
  adminRotateWebhookSecret,
  adminSetConnectionState,
  adminSetReadScope,
  adminSetWebhookActive,
  adminTestWebhook,
  adminUpsertWebhook,
  consentVersionFor,
  disconnectMyConnection,
  listMyConnections,
  mensajeErrorPartner,
  PARTNER_CONSENT_VERSIONS,
  PARTNER_READ_SCOPE_LABEL,
} from "../partnerConnectionsService";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), put: jest.fn() } }));

const BASE = "https://integrations.test";
const get = axiosAuth.get as jest.Mock;
const post = axiosAuth.post as jest.Mock;
const put = axiosAuth.put as jest.Mock;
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
  put.mockReset().mockResolvedValue({ data: {} });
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

it("crea una conexión con empresa, partner, tienda y alcance", async () => {
  expect(await adminCreateConnection({ companyId: "co1", partner: "wizybot", storeId: "s1", readScope: "all_store_orders" })).toEqual(vista);
  expect(post).toHaveBeenCalledWith(`${BASE}/partner-admin/connections`, {
    companyId: "co1",
    partner: "wizybot",
    storeId: "s1",
    readScope: "all_store_orders",
  });
});

it("cambia el alcance por su ruta exacta", async () => {
  expect(await adminSetReadScope("c1", "partner_orders")).toEqual(vista);
  expect(post).toHaveBeenLastCalledWith(`${BASE}/partner-admin/connections/c1/read-scope`, { readScope: "partner_orders" });
  await adminSetReadScope("c/1", "all_store_orders");
  expect(post).toHaveBeenLastCalledWith(`${BASE}/partner-admin/connections/c%2F1/read-scope`, { readScope: "all_store_orders" });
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
  await acceptConsent("c1", consentVersionFor("partner_orders"));
  expect(post).toHaveBeenLastCalledWith(`${BASE}/partner-connections/c1/consent`, { version: "2026-12-v2-partner_orders" });
  await disconnectMyConnection("c1");
  expect(post).toHaveBeenLastCalledWith(`${BASE}/partner-connections/c1/disconnect`);
});

it("las versiones del texto son '2026-12-v2-partner_orders' y '2026-12-v2-all_store_orders' (las del backend)", () => {
  expect(PARTNER_CONSENT_VERSIONS).toEqual({
    partner_orders: "2026-12-v2-partner_orders",
    all_store_orders: "2026-12-v2-all_store_orders",
  });
  expect(consentVersionFor("partner_orders")).toBe("2026-12-v2-partner_orders");
  expect(consentVersionFor("all_store_orders")).toBe("2026-12-v2-all_store_orders");
});

it("cada alcance tiene su etiqueta en español", () => {
  expect(PARTNER_READ_SCOPE_LABEL).toEqual({
    partner_orders: "Solo los pedidos que cierre Wizybot",
    all_store_orders: "Todos los pedidos de la tienda",
  });
});

it("el mensaje de error es el del backend; si es una lista, se une; si no hay, uno genérico", () => {
  const conMensaje = (message: unknown) => ({ response: { status: 409, data: { message } } });
  expect(mensajeErrorPartner(conMensaje("Esa tienda ya tiene una conexión con Wizybot."))).toBe("Esa tienda ya tiene una conexión con Wizybot.");
  expect(mensajeErrorPartner(conMensaje(["storeId must be a UUID", "partner inválido"]))).toBe("storeId must be a UUID. partner inválido");
  expect(mensajeErrorPartner({ response: { status: 500, data: {} } })).toBe("No se pudo completar la acción. Intenta de nuevo.");
  expect(mensajeErrorPartner(new Error("Network Error"))).toBe("No se pudo conectar. Intenta de nuevo.");
});

describe("webhook de una conexión (FEAT-38 T3)", () => {
  const RUTA = `${BASE}/partner-admin/connections/c1/webhook`;
  const config = { url: "https://hooks.wizybot.example/powip", authHeaderName: null, statuses: [], active: true };

  it("lee la configuración por su ruta exacta", async () => {
    get.mockResolvedValue({ data: config });
    expect(await adminGetWebhook("c1")).toEqual(config);
    expect(get).toHaveBeenCalledWith(RUTA);
    await adminGetWebhook("c/1");
    expect(get).toHaveBeenLastCalledWith(`${BASE}/partner-admin/connections/c%2F1/webhook`);
  });

  it("un 404 es «sin webhook» (null); cualquier otro error se propaga", async () => {
    get.mockRejectedValueOnce({ response: { status: 404, data: { message: "No hay un webhook configurado para esta conexión." } } });
    expect(await adminGetWebhook("c1")).toBeNull();
    const caido = { response: { status: 500, data: {} } };
    get.mockRejectedValueOnce(caido);
    await expect(adminGetWebhook("c1")).rejects.toBe(caido);
    const sinRed = new Error("Network Error");
    get.mockRejectedValueOnce(sinRed);
    await expect(adminGetWebhook("c1")).rejects.toBe(sinRed);
  });

  it("crear o actualizar es un PUT; el secreto de firma se separa de la vista, y sin secreto es null", async () => {
    const entrada = { url: config.url, authHeaderName: "X-Token", authHeaderValue: "abc", statuses: ["ENTREGADO"] };
    put.mockResolvedValueOnce({ data: { ...config, signingSecret: "whsec_abc" } });
    const creado = await adminUpsertWebhook("c1", entrada);
    expect(put).toHaveBeenLastCalledWith(RUTA, entrada);
    expect(creado).toEqual({ webhook: config, signingSecret: "whsec_abc" });
    expect(creado.webhook).not.toHaveProperty("signingSecret");

    put.mockResolvedValueOnce({ data: config });
    expect(await adminUpsertWebhook("c1", { url: config.url })).toEqual({ webhook: config, signingSecret: null });
  });

  it("rotar devuelve solo el secreto nuevo", async () => {
    post.mockResolvedValue({ data: { signingSecret: "whsec_nuevo" } });
    expect(await adminRotateWebhookSecret("c1")).toBe("whsec_nuevo");
    expect(post).toHaveBeenCalledWith(`${RUTA}/rotate-secret`);
  });

  it("activar y pausar llaman a enable y a disable", async () => {
    post.mockResolvedValue({ data: config });
    expect(await adminSetWebhookActive("c1", true)).toEqual(config);
    expect(post).toHaveBeenLastCalledWith(`${RUTA}/enable`);
    await adminSetWebhookActive("c1", false);
    expect(post).toHaveBeenLastCalledWith(`${RUTA}/disable`);
  });

  it("la prueba devuelve lo que responde el backend", async () => {
    post.mockResolvedValue({ data: { ok: true, status: 200, latencyMs: 143 } });
    expect(await adminTestWebhook("c1")).toEqual({ ok: true, status: 200, latencyMs: 143 });
    expect(post).toHaveBeenCalledWith(`${RUTA}/test`);
  });

  it("las entregas piden hasta 50 y devuelven la lista (también si viene en items)", async () => {
    get.mockResolvedValueOnce({ data: [{ id: "d1" }] });
    expect(await adminListWebhookDeliveries("c1")).toEqual([{ id: "d1" }]);
    expect(get).toHaveBeenLastCalledWith(`${RUTA}/deliveries`, { params: { limit: 50 } });
    get.mockResolvedValueOnce({ data: { items: [{ id: "d2" }] } });
    expect(await adminListWebhookDeliveries("c1", 10)).toEqual([{ id: "d2" }]);
    expect(get).toHaveBeenLastCalledWith(`${RUTA}/deliveries`, { params: { limit: 10 } });
  });

  it("reenviar una entrega llama a su ruta exacta", async () => {
    await adminResendWebhookDelivery("c1", "d/9");
    expect(post).toHaveBeenCalledWith(`${RUTA}/deliveries/d%2F9/resend`);
  });

  it("actorLabel: sin usuario o del sistema es «Powip (automático)»; con usuario, el nombre o el id", () => {
    expect(actorLabel("system", null)).toBe("Powip (automático)");
    expect(actorLabel("company_admin", null)).toBe("Powip (automático)");
    expect(actorLabel("platform_admin", "u1", "Ana")).toBe("Ana");
    expect(actorLabel("platform_admin", "u1")).toBe("u1");
  });
});

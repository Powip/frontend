import axiosAuth from "@/lib/axiosAuth";

// FEAT-38 T1 — conexiones con partners (Wizybot) en ms-integrations. Las rutas `/partner-admin/*` son del superadmin
// (conectar una tienda, emitir y revocar claves, suspender); las de `/partner-connections/*`, del comerciante
// (aceptar el texto y desconectar). Los tipos son los del backend, en camelCase. Cada conexión tiene un alcance de
// lectura (`readScope`): qué pedidos de la tienda puede ver el partner (T2).

/** Se lee al llamar (no al importar), como los demás servicios de integraciones. */
const base = () => (process.env.NEXT_PUBLIC_API_INTEGRATIONS || "http://localhost:3004").replace(/\/$/, "");

export type PartnerSlug = "wizybot";
/** Qué pedidos de la tienda puede ver el partner: solo los que él cierra, o todos (y entonces manda el teléfono del cliente). */
export type PartnerReadScope = "partner_orders" | "all_store_orders";
export type PartnerConnectionStatus = "pending_consent" | "active" | "suspended" | "disconnected";

export const PARTNER_READ_SCOPE_LABEL: Record<PartnerReadScope, string> = {
  partner_orders: "Solo los pedidos que cierre Wizybot",
  all_store_orders: "Todos los pedidos de la tienda",
};

/**
 * Versión del texto de consentimiento que el comerciante acepta, una por alcance (el texto dice qué pedidos se comparten).
 * Tienen que ser las mismas que acepta el backend (`CONSENT_VERSIONS` de ms-integrations): si cambia una palabra del
 * texto, cambia la versión en los dos lados.
 */
export const PARTNER_CONSENT_VERSIONS: Record<PartnerReadScope, string> = {
  partner_orders: "2026-12-v2-partner_orders",
  all_store_orders: "2026-12-v2-all_store_orders",
};

export const consentVersionFor = (scope: PartnerReadScope): string => PARTNER_CONSENT_VERSIONS[scope];

export interface PartnerApiKey {
  id: string;
  name: string | null;
  /** Primeros 13 caracteres de la clave. */
  prefix: string;
  last4: string;
  scopes: string[];
  status: "active" | "revoked";
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface PartnerConnection {
  id: string;
  companyId: string;
  partner: PartnerSlug;
  partnerLabel: string;
  storeId: string;
  storeName: string | null;
  status: PartnerConnectionStatus;
  readScope: PartnerReadScope;
  consent: { version: string; acceptedBy: string; acceptedAt: string } | null;
  createdAt: string;
  /** Incluye las revocadas. */
  keys: PartnerApiKey[];
}

export type PartnerConnectionAction = "suspend" | "reactivate" | "disconnect";

const segmento = encodeURIComponent;

// ─── Superadmin ─────────────────────────────────────────

/** Todas las conexiones de la empresa, también las desconectadas. */
export async function adminListConnections(companyId: string): Promise<PartnerConnection[]> {
  const { data } = await axiosAuth.get(`${base()}/partner-admin/connections`, { params: { companyId } });
  return data;
}

/** 409 con `errorCode: 'CONNECTION_EXISTS'` si la tienda ya tiene una conexión viva. */
export async function adminCreateConnection(input: {
  companyId: string;
  partner: PartnerSlug;
  storeId: string;
  readScope: PartnerReadScope;
}): Promise<PartnerConnection> {
  const { data } = await axiosAuth.post(`${base()}/partner-admin/connections`, input);
  return data;
}

/**
 * Cambia qué pedidos ve el partner. Ampliar deja la conexión esperando que el cliente autorice el texto nuevo (las claves
 * responden 403 hasta entonces); achicar no pide nada.
 */
export async function adminSetReadScope(connectionId: string, readScope: PartnerReadScope): Promise<PartnerConnection> {
  const { data } = await axiosAuth.post(`${base()}/partner-admin/connections/${segmento(connectionId)}/read-scope`, { readScope });
  return data;
}

/** La única respuesta que trae la clave completa: quien la llame no debe guardarla (ni en la caché de React Query). */
export async function adminGenerateKey(connectionId: string, name?: string): Promise<{ key: string; connection: PartnerConnection }> {
  const { data } = await axiosAuth.post(`${base()}/partner-admin/connections/${segmento(connectionId)}/keys`, name ? { name } : {});
  return data;
}

export async function adminRevokeKey(connectionId: string, keyId: string): Promise<PartnerConnection> {
  const { data } = await axiosAuth.post(`${base()}/partner-admin/connections/${segmento(connectionId)}/keys/${segmento(keyId)}/revoke`);
  return data;
}

export async function adminSetConnectionState(connectionId: string, action: PartnerConnectionAction): Promise<PartnerConnection> {
  const { data } = await axiosAuth.post(`${base()}/partner-admin/connections/${segmento(connectionId)}/${action}`);
  return data;
}

// ─── Webhook de una conexión (FEAT-38 T3) ───────────────

/** Por qué el webhook no está activo: lo pausó Powip a mano, la URL respondió 410 o falló durante 24 h seguidas. */
export type PartnerWebhookDisabledReason = "manual" | "gone" | "failing";

/**
 * El webhook tal como lo ve el superadmin. Nunca trae el secreto de firma ni el valor del header (solo el nombre y, si el
 * valor tiene 12 caracteres o más, los últimos 4), ni `events`: en la v1 son siempre los 2 tipos y no se eligen.
 */
export interface PartnerWebhook {
  url: string;
  authHeaderName: string | null;
  authHeaderLast4: string | null;
  /** Estados de pedido que se avisan; vacío = todos. */
  statuses: string[];
  active: boolean;
  disabledReason: PartnerWebhookDisabledReason | null;
  disabledAt: string | null;
  consecutiveFailures: number;
  lastSuccessAt: string | null;
  /** Lo que ocurrió antes de esta hora no se avisa (lo ocurrido mientras estuvo pausado no se manda). */
  deliverFrom: string;
}

export interface PartnerWebhookInput {
  url: string;
  /** Un nombre distinto del que ya hay exige mandar también el valor (400 si no). */
  authHeaderName?: string | null;
  /** Sin la clave: no se cambia. `null`: se borra el header. */
  authHeaderValue?: string | null;
  /** Sin la clave: no se cambian. `[]`: todos los estados. */
  statuses?: string[];
}

export type PartnerWebhookDeliveryState = "pending" | "sending" | "succeeded" | "failed" | "dead" | "skipped";

/** Una entrega del historial. Sin el cuerpo del aviso (`payload`) ni columnas cifradas. */
export interface PartnerWebhookDelivery {
  id: string;
  eventId: string;
  /** `order.created` u `order.status_changed`. */
  eventType: string;
  /** Estado del pedido en el aviso; puede faltar (columna nula). */
  status: string | null;
  previousStatus: string | null;
  /** Estado de la entrega. */
  state: PartnerWebhookDeliveryState;
  attempts: number;
  lastStatusCode: number | null;
  /** Motivo en código (`awaiting_confirmation`, `lead_not_confirmed`, `connection_inactive`, …). */
  lastError: string | null;
  /**
   * Diferida: espera a que se confirme el pedido (falla, sin cuerpo y con diferimientos). La calcula el backend; una
   * respuesta de un backend anterior no la trae, y entonces la pantalla se guía por `lastError`.
   */
  deferred?: boolean;
  lastAttemptAt: string | null;
  nextAttemptAt: string | null;
  succeededAt: string | null;
  expiresAt: string;
}

export interface PartnerWebhookTestResult {
  ok: boolean;
  /** Código HTTP, si el servidor llegó a responder. */
  status?: number | null;
  /** Tiempo que tardó; 0 si no se llegó a enviar nada (`decrypt_failed`, `header_invalid`). */
  latencyMs: number;
  /** Motivo en código si no hubo respuesta (`network_error`, `timeout`, `ssrf_blocked`, `decrypt_failed`, `header_invalid`, …). */
  error?: string;
}

const rutaWebhook = (connectionId: string) => `${base()}/partner-admin/connections/${segmento(connectionId)}/webhook`;

const statusHttp = (error: unknown): number | undefined => (error as { response?: { status?: number } } | null)?.response?.status;

/** La configuración del webhook, o `null` si la conexión todavía no tiene (el backend responde 404). */
export async function adminGetWebhook(connectionId: string): Promise<PartnerWebhook | null> {
  try {
    const { data } = await axiosAuth.get(rutaWebhook(connectionId));
    return data;
  } catch (error) {
    if (statusHttp(error) === 404) return null;
    throw error;
  }
}

/**
 * Crea o actualiza el webhook. Al crear, el backend trae `signingSecret` en la misma respuesta: se separa de la vista y
 * se entrega aparte (`null` si no hay), para que quien la llame no lo guarde ni en la caché de React Query.
 */
export async function adminUpsertWebhook(
  connectionId: string,
  input: PartnerWebhookInput,
): Promise<{ webhook: PartnerWebhook; signingSecret: string | null }> {
  const { data } = await axiosAuth.put(rutaWebhook(connectionId), input);
  const { signingSecret, ...webhook } = data;
  return { webhook, signingSecret: typeof signingSecret === "string" && signingSecret ? signingSecret : null };
}

/** La única respuesta, junto con la de crear, que trae el secreto de firma: quien la llame no debe guardarlo en la caché. */
export async function adminRotateWebhookSecret(connectionId: string): Promise<string> {
  const { data } = await axiosAuth.post(`${rutaWebhook(connectionId)}/rotate-secret`);
  return data.signingSecret;
}

/** Activar limpia las fallas y avisa desde ahora; pausar es manual. Activar una conexión desconectada da 409. */
export async function adminSetWebhookActive(connectionId: string, active: boolean): Promise<PartnerWebhook> {
  const { data } = await axiosAuth.post(`${rutaWebhook(connectionId)}/${active ? "enable" : "disable"}`);
  return data;
}

/** Manda un `ping` en el momento (no se guarda como entrega). 409 si la conexión no está activa; 429 pasadas 10 por minuto. */
export async function adminTestWebhook(connectionId: string): Promise<PartnerWebhookTestResult> {
  const { data } = await axiosAuth.post(`${rutaWebhook(connectionId)}/test`);
  return data;
}

/** Las últimas entregas (hasta 50), de la más nueva a la más vieja. */
export async function adminListWebhookDeliveries(connectionId: string, limit = 50): Promise<PartnerWebhookDelivery[]> {
  const { data } = await axiosAuth.get(`${rutaWebhook(connectionId)}/deliveries`, { params: { limit } });
  return data;
}

/** Solo `dead`, `failed` y `skipped`; el resto responde 409 con su motivo. Responde 200 `{ ok: true }`: no se usa el cuerpo. */
export async function adminResendWebhookDelivery(connectionId: string, deliveryId: string): Promise<void> {
  await axiosAuth.post(`${rutaWebhook(connectionId)}/deliveries/${segmento(deliveryId)}/resend`);
}

/**
 * Quién hizo un cambio, para mostrarlo en una bitácora. Una acción del sistema (el webhook que se desactiva solo) no
 * tiene usuario: sale «Powip (automático)», nunca vacío. Con usuario, el nombre; si no se conoce, su id.
 */
export function actorLabel(kind: "platform_admin" | "company_admin" | "system", userId: string | null, name?: string): string {
  if (kind === "system" || !userId) return "Powip (automático)";
  return name?.trim() || userId;
}

// ─── Comerciante ────────────────────────────────────────

export async function listMyConnections(): Promise<PartnerConnection[]> {
  const { data } = await axiosAuth.get(`${base()}/partner-connections`);
  return data;
}

export async function acceptConsent(connectionId: string, version: string): Promise<PartnerConnection> {
  const { data } = await axiosAuth.post(`${base()}/partner-connections/${segmento(connectionId)}/consent`, { version });
  return data;
}

export async function disconnectMyConnection(connectionId: string): Promise<PartnerConnection> {
  const { data } = await axiosAuth.post(`${base()}/partner-connections/${segmento(connectionId)}/disconnect`);
  return data;
}

// ─── Errores ────────────────────────────────────────────

/**
 * Texto en español del backend (`response.data.message`). Si es una lista (errores de validación de Nest), se une.
 * Sin respuesta (red caída) o sin mensaje, uno genérico.
 */
export function mensajeErrorPartner(error: unknown): string {
  const response = (error as { response?: { data?: { message?: unknown } } } | null)?.response;
  if (!response) return "No se pudo conectar. Intenta de nuevo.";
  const message = response.data?.message;
  if (typeof message === "string" && message.trim()) return message;
  if (Array.isArray(message)) {
    const textos = message.filter((m): m is string => typeof m === "string" && m.trim() !== "");
    if (textos.length > 0) return textos.join(". ");
  }
  return "No se pudo completar la acción. Intenta de nuevo.";
}

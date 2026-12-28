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

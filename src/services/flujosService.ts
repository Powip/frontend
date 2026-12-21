import axios from "axios";

/**
 * Flujos Inteligentes (FEAT-41): conexión de la empresa con su cuenta de Flujos.
 *
 * Todas las rutas son de `ms-integrations` (`integrations/flujos`) y piden la sesión de un
 * administrador: la empresa sale siempre del token, nunca se manda. El backend NUNCA devuelve el
 * token de Flujos: solo sus últimos 4 caracteres (`tokenLast4`). El token que escribe el usuario
 * sale de aquí hacia el servidor y no se guarda, ni se registra, en ningún otro lado.
 */

const API_INTEGRATIONS = (
  process.env.NEXT_PUBLIC_API_INTEGRATIONS || "http://localhost:3004"
).replace(/\/$/, "");

const BASE = `${API_INTEGRATIONS}/integrations/flujos`;

const headers = (token: string) => ({ Authorization: `Bearer ${token}` });

// ─── TIPOS ──────────────────────────────────────────────

/**
 * - `NEEDS_SETUP`: sin conexión (o desconectada).
 * - `OK`: el token sirve.
 * - `TOKEN_INVALID`: el token venció o Flujos lo rechazó; hay que pegar uno nuevo.
 * - `IP_NOT_ALLOWED`: Flujos rechazó la conexión desde Powip (no debería pasar).
 * - `UNAVAILABLE`: Flujos no respondió en la última consulta.
 */
export type FlujosConnectionStatus =
  | "NEEDS_SETUP"
  | "OK"
  | "TOKEN_INVALID"
  | "IP_NOT_ALLOWED"
  | "UNAVAILABLE";

/** Resultado del último ciclo: encontrados, nuevos, incompletos, ya existían, descartados y con error. */
export interface FlujosRunSummary {
  found: number;
  created: number;
  drafts: number;
  duplicates: number;
  skipped: number;
  failed: number;
  /** Pedidos de Flujos vinculados a su pedido de Shopify. La pantalla lo suma al resumen si es > 0; falta en resúmenes viejos. */
  linked?: number;
  /** Pedidos que esperan a que el de Shopify llegue a Powip. La pantalla lo suma al resumen si es > 0; falta en resúmenes viejos. */
  waiting?: number;
}

export interface FlujosConnectionView {
  /**
   * `false`: Flujos Inteligentes todavía no está habilitado para la empresa. Es lo único que el
   * backend contesta en esa ruta; todas las demás responden 403. El hub no muestra la tarjeta y la
   * página muestra solo el aviso.
   */
  enabled: boolean;
  connected: boolean;
  /** Últimos 4 caracteres del token guardado. El token completo nunca viaja. */
  tokenLast4: string | null;
  storeId: string | null;
  inventoryId: string | null;
  isActive: boolean;
  status: FlujosConnectionStatus;
  connectedAt: string | null;
  lastRunAt: string | null;
  lastRunStatus: string | null;
  lastRunSummary: FlujosRunSummary | null;
  /** Mensaje en español para el usuario (p. ej. el del token vencido). */
  lastError: string | null;
  /**
   * `true`: Powip retiene la importación de esta empresa (no entra ningún pedido, ni con «Consultar
   * ahora»). Es una decisión de Powip, distinta de la «Pausa» del comerciante. Ausente = `false`.
   */
  held?: boolean;
}

export type FlujosTestCode =
  | "ok"
  | "unauthorized"
  | "origin_not_allowed"
  | "rate_limited"
  | "unavailable"
  | "no_token";

export interface FlujosTestResult {
  ok: boolean;
  code: FlujosTestCode;
  /** Texto listo para mostrar al usuario. */
  message: string;
}

export interface SaveFlujosConnectionPayload {
  /** Solo si el usuario pegó uno nuevo; sin él se conserva el guardado. */
  token?: string;
  storeId: string;
  inventoryId: string;
}

export interface FlujosFailedOrder {
  flujosOrderId: string;
  customerName: string;
  flujosCreatedAt: string;
  reason: string;
  attempts: number;
  lastSeenAt: string;
  /**
   * Número del pedido de otro canal (p. ej. `ORD-123`) al que se parece este: mismo celular y algún
   * producto en común en las últimas 24 h. Con él, el pedido no se creó y se ofrece «Traer igual».
   */
  possibleDuplicateOf: string | null;
}

/**
 * - `created`: el pedido entró a Powip.
 * - `duplicate`: ya estaba en Powip.
 * - `rejected`: Powip lo rechazó (`message` explica por qué).
 * - `held`: sigue pareciéndose a un pedido de otro canal y no se creó (`message` y `possibleDuplicateOf`).
 */
export interface FlujosRetryResult {
  outcome: "created" | "duplicate" | "rejected" | "held";
  message?: string;
  possibleDuplicateOf?: string;
}

export interface RetryFlujosFailedOrderOptions {
  /** Crear el pedido aunque se parezca a uno de otro canal («Traer igual»). */
  allowPossibleDuplicate?: boolean;
}

// ─── SERVICIOS ──────────────────────────────────────────

export const getFlujosConnection = async (token: string): Promise<FlujosConnectionView> => {
  const res = await axios.get<FlujosConnectionView>(BASE, { headers: headers(token) });
  return res.data;
};

/**
 * Prueba la conexión con una consulta de 1 pedido. Con `flujosToken` prueba el que el usuario acaba
 * de escribir; sin él, el guardado. Un token malo NO rechaza: responde `{ ok: false, code, message }`.
 */
export const testFlujosConnection = async (
  token: string,
  flujosToken?: string,
): Promise<FlujosTestResult> => {
  const res = await axios.post<FlujosTestResult>(
    `${BASE}/test`,
    flujosToken ? { token: flujosToken } : {},
    { headers: headers(token) },
  );
  return res.data;
};

/**
 * Guarda y activa la conexión. Con `token` nuevo el backend lo prueba primero y, si no sirve, responde
 * 400 con el mensaje que ve el usuario (nada queda guardado).
 */
export const saveFlujosConnection = async (
  token: string,
  payload: SaveFlujosConnectionPayload,
): Promise<FlujosConnectionView> => {
  const res = await axios.put<FlujosConnectionView>(BASE, payload, { headers: headers(token) });
  return res.data;
};

export const pauseFlujos = async (token: string): Promise<FlujosConnectionView> => {
  const res = await axios.post<FlujosConnectionView>(`${BASE}/pause`, {}, { headers: headers(token) });
  return res.data;
};

export const resumeFlujos = async (token: string): Promise<FlujosConnectionView> => {
  const res = await axios.post<FlujosConnectionView>(`${BASE}/resume`, {}, { headers: headers(token) });
  return res.data;
};

/** Borra el token y las fechas de conexión: reconectar empieza sin historial. Los pedidos ya creados no se tocan. */
export const disconnectFlujos = async (token: string): Promise<FlujosConnectionView> => {
  const res = await axios.delete<FlujosConnectionView>(BASE, { headers: headers(token) });
  return res.data;
};

/** Pide una consulta ya, sin esperar al ciclo de 10 minutos. Corre en segundo plano. */
export const syncFlujosNow = async (token: string): Promise<{ started: true }> => {
  const res = await axios.post<{ started: true }>(`${BASE}/sync`, {}, { headers: headers(token) });
  return res.data;
};

export const getFlujosFailedOrders = async (token: string): Promise<{ items: FlujosFailedOrder[] }> => {
  const res = await axios.get<{ items: FlujosFailedOrder[] }>(`${BASE}/failed-orders`, {
    headers: headers(token),
  });
  return res.data;
};

/**
 * Vuelve a mandar a Powip un pedido que no entró. Sin opciones el cuerpo es `{}`; solo con
 * `allowPossibleDuplicate: true` va `{ allowPossibleDuplicate: true }`.
 */
export const retryFlujosFailedOrder = async (
  token: string,
  flujosOrderId: string,
  options?: RetryFlujosFailedOrderOptions,
): Promise<FlujosRetryResult> => {
  const res = await axios.post<FlujosRetryResult>(
    `${BASE}/failed-orders/${encodeURIComponent(flujosOrderId)}/retry`,
    options?.allowPossibleDuplicate === true ? { allowPossibleDuplicate: true } : {},
    { headers: headers(token) },
  );
  return res.data;
};

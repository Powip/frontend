/**
 * Token secreto del link de rastreo del cliente. ms-ventas lo manda como `trackingToken` en cada pedido; aquí se
 * guarda por número de pedido para que cualquier lugar que arme el link (WhatsApp, copiar link, Excel) agregue
 * `?t=`. Con token el cliente ve su clave de envío; sin él el rastreo se ve pero sin clave.
 */
import axios, { type AxiosInstance } from "axios";

const MAX_TOKENS = 5000;
const MAX_NODES = 20000;
const MAX_DEPTH = 8;
const tokens = new Map<string, string>();

export function rememberTrackingToken(orderNumber: unknown, token: unknown): void {
  if (typeof orderNumber !== "string" || !orderNumber || typeof token !== "string" || !token) return;
  tokens.delete(orderNumber);
  tokens.set(orderNumber, token);
  if (tokens.size > MAX_TOKENS) {
    const oldest = tokens.keys().next().value;
    if (oldest !== undefined) tokens.delete(oldest);
  }
}

/** Recorre una respuesta de la API (acotado) y guarda los `trackingToken` de los pedidos que trae. */
export function rememberTrackingTokens(data: unknown): void {
  let nodes = 0;
  const walk = (value: unknown, depth: number) => {
    if (value === null || typeof value !== "object" || depth > MAX_DEPTH || nodes > MAX_NODES) return;
    nodes += 1;
    if (Array.isArray(value)) {
      for (const item of value) walk(item, depth + 1);
      return;
    }
    const record = value as Record<string, unknown>;
    if (typeof record.trackingToken === "string") rememberTrackingToken(record.orderNumber, record.trackingToken);
    for (const child of Object.values(record)) walk(child, depth + 1);
  };
  walk(data, 0);
}

export function trackingTokenFor(orderNumber: string | null | undefined): string | null {
  return (orderNumber && tokens.get(orderNumber)) || null;
}

/** Link público de rastreo del cliente; lleva `?t=` si ya se conoce el token del pedido. */
export function buildTrackingUrl(
  orderNumber: string,
  base: string | undefined = process.env.NEXT_PUBLIC_LANDING_URL,
  token?: string | null,
): string {
  const url = `${base}/rastreo/${orderNumber}`;
  const t = token ?? trackingTokenFor(orderNumber);
  return t ? `${url}?t=${encodeURIComponent(t)}` : url;
}

export function resetTrackingTokens(): void {
  tokens.clear();
}

const captured = new WeakSet<object>();

/**
 * Guarda los `trackingToken` de cada respuesta de `instance`. Muchas pantallas cargan pedidos con el `axios` global
 * (no con `axiosAuth`): sin esto el link de rastreo salía sin `?t=` y el cliente no veía su clave aunque estuviera
 * pagado. Idempotente por instancia.
 */
export function installTrackingTokenCapture(instance: AxiosInstance | undefined = axios): void {
  if (!instance || typeof instance.interceptors?.response?.use !== "function" || captured.has(instance)) return;
  captured.add(instance);
  instance.interceptors.response.use((response) => {
    rememberTrackingTokens(response.data);
    return response;
  });
}

installTrackingTokenCapture();

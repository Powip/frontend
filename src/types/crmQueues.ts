/** Colas de la Bandeja (CRM v16, capítulo 6). La conversación vive en una sola cola. */
export type ChatQueue = "venta" | "rescate" | "atencion" | "cod";

export const CHAT_QUEUES: readonly ChatQueue[] = ["venta", "rescate", "atencion", "cod"];

/** Nombre y ayuda de cada cola, como en el mockup v16. */
export const QUEUE_LABELS: Record<ChatQueue, { name: string; hint: string }> = {
  venta: { name: "Ventas", hint: "Leads nuevos · Pau primero" },
  rescate: { name: "Rescate", hint: "Lo que Pau no cerró" },
  atencion: { name: "Atención al cliente", hint: "Pedido abierto, reclamos, cambios" },
  cod: { name: "Confirmación COD", hint: "Shopify · adelanto por WhatsApp" },
};

export function isChatQueue(v: unknown): v is ChatQueue {
  return typeof v === "string" && (CHAT_QUEUES as readonly string[]).includes(v);
}

/** Contador de una cola que el usuario puede ver (las demás no vienen: se muestran con candado). */
export interface QueueCount {
  queue: ChatQueue;
  name: string;
  hint: string;
  count: number;
}

/** Chats abiertos por tienda en la cola elegida (null = canal sin tienda). */
export interface StoreCount {
  storeId: string | null;
  count: number;
}

/** «Equipo y colas»: matriz persona × tiendas × colas. */
export interface TeamScopeMember {
  userId: string;
  userName: string | null;
  /** Vacío = todas las tiendas. */
  storeIds: string[];
  queues: ChatQueue[];
  /** false = aún sin colas elegidas (usa Ventas, Rescate y Atención). */
  configured: boolean;
}

export interface TeamScope {
  queuesEnabled: boolean;
  codMax: number;
  stores: Array<{ id: string; name: string }>;
  members: TeamScopeMember[];
}

export interface UserScopeInput {
  storeIds: string[];
  queues: ChatQueue[];
}

/** Colores fijos por tienda (mockup v16: KUNCA, LIVII, MEBS); el resto toma uno de la paleta. */
const KNOWN_STORE_COLORS: Record<string, string> = {
  KUNCA: "#B45309",
  LIVII: "#7C3AED",
  MEBS: "#0E7490",
};
const STORE_PALETTE = ["#0F766E", "#BE185D", "#1D4ED8", "#A16207", "#4D7C0F", "#9333EA", "#C2410C"];

export function storeColor(name: string | null | undefined): string {
  const key = (name ?? "").trim().toUpperCase();
  if (!key) return "#6B7280";
  if (KNOWN_STORE_COLORS[key]) return KNOWN_STORE_COLORS[key];
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return STORE_PALETTE[h % STORE_PALETTE.length];
}

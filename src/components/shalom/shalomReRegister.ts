/**
 * «Volver a registrar en Shalom»: cuándo se ofrece crear una guía nueva para un pedido que ya tiene una.
 * Solo si el paquete no se dejó: pasaron 24 h desde el registro y Shalom no lo movió. «En origen» no
 * prueba que llegó (aparece a los minutos de registrar).
 */
export const SHALOM_RE_REGISTER_WAIT_MS = 24 * 60 * 60 * 1000;
/** Antigüedad máxima del estado al confirmar. */
const FRESH_MS = 15 * 60 * 1000;

const NOT_MOVED = new Set(["registrado", "origen", "cancelado"]);
const MOVED = new Set(["transito", "destino", "reparto", "entregado", "devuelto"]);

/** Lo que devuelve ms-integrations al rastrear una guía. */
export interface ShalomTrackSnapshot {
  statusKey?: string;
  registeredAt?: string;
  syncedAt?: string;
  search?: { success?: boolean } | null;
}

export type ReRegisterDecision =
  | { kind: "offer" }
  | { kind: "wait"; availableAt: Date }
  | { kind: "moved" }
  | { kind: "unknown" };

/** Filtro con lo que ya está en pantalla: solo estos pedidos se consultan a Shalom. */
export function canCheckReRegister(
  guide: { courierName?: string | null; status?: string | null },
  order: {
    status?: string | null;
    shalomStatus?: string | null;
    externalTrackingNumber?: string | null;
    shippingCode?: string | null;
  },
): boolean {
  return (
    !!guide.courierName?.toLowerCase().includes("shalom") &&
    guide.status !== "ENTREGADA" &&
    guide.status !== "CANCELADA" &&
    order.status !== "ENTREGADO" &&
    order.status !== "ANULADO" &&
    order.shalomStatus !== "FALLIDO" &&
    !!order.externalTrackingNumber &&
    !!order.shippingCode
  );
}

export function decideReRegister(
  snapshot: ShalomTrackSnapshot | null | undefined,
  now: number,
  { requireFresh = false }: { requireFresh?: boolean } = {},
): ReRegisterDecision {
  const statusKey = snapshot?.statusKey ?? "";
  if (MOVED.has(statusKey)) return { kind: "moved" };
  if (!snapshot || !NOT_MOVED.has(statusKey) || snapshot.search?.success === false) return { kind: "unknown" };

  const registeredAt = Date.parse(snapshot.registeredAt ?? "");
  if (Number.isNaN(registeredAt)) return { kind: "unknown" };
  const availableAt = registeredAt + SHALOM_RE_REGISTER_WAIT_MS;
  if (now < availableAt) return { kind: "wait", availableAt: new Date(availableAt) };

  // Una guía anulada es final: ms-integrations ya no la vuelve a pedir a Shalom.
  if (requireFresh && statusKey !== "cancelado") {
    const syncedAt = Date.parse(snapshot.syncedAt ?? "");
    if (Number.isNaN(syncedAt) || now - syncedAt > FRESH_MS) return { kind: "unknown" };
  }
  return { kind: "offer" };
}

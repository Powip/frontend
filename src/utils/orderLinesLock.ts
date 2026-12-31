/**
 * Cuándo un pedido ya no admite cambiar sus prendas, y qué hacer en su lugar. Es la misma regla que
 * aplica ms-ventas (dispatched-lines.guard y el bloqueo de ventas entregadas o anuladas): así la
 * pantalla no ofrece algo que el servidor va a rechazar.
 */
interface LockableOrder {
  status?: string | null;
  stockState?: string | null;
  guideNumber?: string | null;
  shalomStatus?: string | null;
  shalomSerie?: string | null;
}

export function orderLinesLockReason(order: LockableOrder | null | undefined): string | null {
  if (!order) return null;
  if (order.status === "ENTREGADO") {
    return "Esta venta ya fue entregada: sus prendas no se pueden cambiar. Para un cambio o garantía usa «Cambiar producto».";
  }
  if (order.status === "ANULADO") {
    return "Esta venta está anulada. Registra la prenda como venta nueva.";
  }
  if (order.status === "EN_RETORNO" || order.status === "DEVUELTO_POR_RESOLVER") {
    return "Este pedido tiene un retorno pedido. Se resuelve en Guías y envíos › Por recoger.";
  }
  if (order.status === "DESPACHADO" || order.stockState === "dispatched") {
    return "El pedido ya fue despachado. Registra la prenda como venta nueva.";
  }
  if (order.status !== "EN_ENVIO") return null;
  // Registrado en Shalom: ya no se puede liberar de la guía.
  if ((order.shalomStatus && order.shalomStatus !== "FALLIDO") || order.shalomSerie) {
    return "Este pedido ya está registrado en Shalom. Registra la prenda como venta nueva.";
  }
  // Sin guía no existe el botón «Liberar de guía actual».
  if (!order.guideNumber) return "Este pedido ya está En camino: sus prendas no se pueden cambiar.";
  return "Este pedido ya está En camino. Para cambiar sus prendas, primero pulsa “Liberar de guía actual” en la pestaña Seguimiento.";
}

interface SignatureLine {
  variantId: string;
  quantity: number;
}

/** Prendas y cantidades, sin precios: cambiar precio o descuento sigue permitido. */
export function linesSignature(lines: readonly SignatureLine[]): string {
  const totals = new Map<string, number>();
  for (const line of lines)
    totals.set(line.variantId, (totals.get(line.variantId) ?? 0) + line.quantity);
  return JSON.stringify([...totals.entries()].sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * Nombre legible de los medios de pago de ms-ventas (`PaymentMethod`: YAPE, MERCADO_PAGO…). Módulo puro, sin llamadas
 * a la API: lo usan el panel de medios de pago del pedido (`orderPaymentMethodService` lo reexporta) y la etiqueta de
 * pedido de FEAT-40 (`lib/order-labels/format.ts`).
 */
export const PAYMENT_METHOD_LABELS: Readonly<Record<string, string>> = Object.freeze({
  YAPE: "Yape",
  PLIN: "Plin",
  CONTRAENTREGA: "Contraentrega",
  CONTRA_ENTREGA: "Contraentrega",
  BCP: "BCP",
  BANCO_NACION: "Banco de la Nación",
  MERCADO_PAGO: "Mercado Pago",
  POS: "POS",
  TRANSFERENCIA: "Transferencia",
  EFECTIVO: "Efectivo",
  // FEAT-44 T5: lo que el cliente tenía a favor; no se elige a mano en ninguna pantalla.
  SALDO_FAVOR: "Saldo a favor",
});

/** El nombre del código; uno que no se conoce (ni algo heredado del objeto, como «constructor») vuelve tal cual. */
export function orderMethodLabel(method: string): string {
  return Object.prototype.hasOwnProperty.call(PAYMENT_METHOD_LABELS, method) ? PAYMENT_METHOD_LABELS[method] : method;
}

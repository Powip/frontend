/**
 * Pagos que el repartidor registra desde su link (ms-ventas, módulo repartidor parte 4): voucher o efectivo
 * con `sourceProvider = "DRIVER_LINK"`. La nota la escribe ms-ventas: «Voucher subido por <nombre> desde link <etiqueta>»
 * o «Efectivo declarado por <nombre> desde link <etiqueta>».
 */
export const DRIVER_PAYMENT_SOURCE = "DRIVER_LINK";

export interface DriverPaymentLike {
  sourceProvider?: string | null;
  notes?: string | null;
}

/** Nombre del repartidor que registró el pago, o null si el pago no vino de un link de repartidor. */
export function driverPaymentName(payment: DriverPaymentLike): string | null {
  if (payment.sourceProvider !== DRIVER_PAYMENT_SOURCE) return null;
  const match = /\bpor (.+?) desde link\b/.exec(payment.notes ?? "");
  return match?.[1]?.trim() || "Repartidor";
}

/** Texto de la etiqueta: «Repartidor · Rosa Quispe». */
export function driverPaymentLabel(payment: DriverPaymentLike): string | null {
  const name = driverPaymentName(payment);
  if (name === null) return null;
  return name === "Repartidor" ? "Repartidor" : `Repartidor · ${name}`;
}

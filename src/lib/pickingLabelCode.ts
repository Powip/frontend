import { normalizeScannedCode } from "./barcodeScanner";

// Picking en el celular: la etiqueta de despacho/envío trae el número de pedido en
// código de barras (CODE128) y un QR con el link público de rastreo
// (`<landing>/rastreo/<número de pedido>`). Este helper saca el número de pedido
// de cualquiera de los dos, sin React, para poder probarlo.

const TRACKING_PATH = /\/rastreo\/([^/?#\s]+)/i;

/** Número de pedido que dice una etiqueta (barras o QR), o null si el código no sirve. */
export function orderNumberFromLabelCode(raw: unknown): string | null {
  const code = normalizeScannedCode(raw);
  if (!code) return null;
  const tracking = TRACKING_PATH.exec(code);
  if (!tracking) return code;
  try {
    return normalizeScannedCode(decodeURIComponent(tracking[1]));
  } catch {
    return normalizeScannedCode(tracking[1]);
  }
}

/** Los números de pedido se comparan sin distinguir mayúsculas ni espacios de los bordes. */
export function sameOrderNumber(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.trim().toUpperCase() === b.trim().toUpperCase();
}

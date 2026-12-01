import { createHmac, timingSafeEqual } from "node:crypto";

/** Margen que recomienda Calendly para descartar repeticiones de un webhook viejo. */
const TOLERANCE_SECONDS = 180;

/**
 * Verifica `Calendly-Webhook-Signature: t=<unix>,v1=<hex>`: HMAC-SHA256 de `<t>.<cuerpo crudo>` con la clave de firma.
 * Falla cerrada: sin clave, sin header, mal formado o fuera de tiempo → false.
 */
export function isValidCalendlySignature(
  rawBody: string,
  header: string | null,
  signingKey: string | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!signingKey || !header) return false;
  const parts = new Map(header.split(",").map((part) => part.trim().split("=", 2) as [string, string]));
  const timestamp = parts.get("t") ?? "";
  const received = parts.get("v1") ?? "";
  if (!/^\d{1,12}$/.test(timestamp) || !/^[0-9a-f]{64}$/i.test(received)) return false;
  if (Math.abs(nowMs / 1000 - Number(timestamp)) > TOLERANCE_SECONDS) return false;
  const expected = createHmac("sha256", signingKey).update(`${timestamp}.${rawBody}`).digest();
  return timingSafeEqual(expected, Buffer.from(received, "hex"));
}

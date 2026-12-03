import type { ShippingQuote } from "../types";
import { normalizePlace, regionOf } from "../ubigeo";

/**
 * FEAT-39 T3b (spec §6.4) — ayudas puras de Registrar venta para el envío cobrado al cliente, con la cotización de
 * ms-courier (la misma que el simulador de Envíos por canal).
 */
export const MANUAL_SHIPPING_RULE = "Monto manual";

/**
 * Región de la venta (D5): Lima Metropolitana y Callao son LIMA; el resto (Huaral, Cañete…) es PROVINCIA. Un cliente
 * viejo sin provincia se decide por el departamento, como antes (Lima o Callao → LIMA).
 */
export function saleRegion(department: string | null | undefined, province: string | null | undefined): "LIMA" | "PROVINCIA" {
  if (!province?.trim()) return ["LIMA", "CALLAO"].includes(normalizePlace(department)) ? "LIMA" : "PROVINCIA";
  return regionOf(department, province) === "PROVINCIA" ? "PROVINCIA" : "LIMA";
}

/** Una respuesta que de verdad es una cotización (no un 200 de otra cosa). */
export function isShippingQuote(value: unknown): value is ShippingQuote {
  const quote = value as ShippingQuote | null;
  return !!quote && typeof quote.status === "string" && Array.isArray(quote.couriers) && !!quote.rule && typeof quote.rule.label === "string";
}

/** Lo que va al campo: el monto cuando la regla lo da; si es «por coordinar» o «no envío», nada (lo escribe el vendedor). */
export function chargedFromQuote(quote: ShippingQuote): number | null {
  return quote.status === "OK" && quote.charged != null ? quote.charged : null;
}

/** Texto al lado del courier en «Método de envío». */
export function courierQuoteSuffix(quote: ShippingQuote | null, courierId: string | undefined): string {
  if (!quote || !courierId) return "";
  const courier = quote.couriers.find((c) => c.courierId === courierId);
  if (!courier) return "";
  if (courier.noShipping) return " — no envío a este destino";
  if (courier.status === "NO_ATIENDE") return " — no atiende este destino";
  if (courier.status === "SIN_TARIFA") return " — sin tarifa";
  return "";
}

/** «Shalom — Trujillo Centro» → «Trujillo Centro» (la excepción guarda el nombre de la agencia). */
export function agencyNameOf(label: string): string | null {
  const name = label.replace(/^\s*shalom\s*[—-]\s*/i, "").trim();
  return name || null;
}

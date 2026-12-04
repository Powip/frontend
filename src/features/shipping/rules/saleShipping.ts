import { DeliveryType } from "@/enum/Order.enum";
import type { DeliveryMode, Integration, RuleTariffKind, SaleCourier, SaleCouriersResponse, ShippingQuote } from "../types";
import { normalizePlace, regionOf, type Region } from "../ubigeo";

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

/**
 * FEAT-39 T6 (6.6) — la «Zona calculada» de la venta (Lima Metropolitana, Callao o Provincia), con la misma regla que
 * `saleRegion`. Sin departamento no hay zona (en la edición queda la región guardada).
 */
export function saleZoneOf(department: string | null | undefined, province: string | null | undefined): Region | null {
  const dep = normalizePlace(department);
  if (!dep) return null;
  if (!province?.trim()) return dep === "LIMA" || dep === "CALLAO" ? dep : "PROVINCIA";
  return regionOf(department, province);
}

/** Departamento y provincia sin mayúsculas, tildes ni espacios de más: para saber si el usuario los cambió. */
export function salePlaceKey(department: string | null | undefined, province: string | null | undefined): string {
  return `${normalizePlace(department)}|${normalizePlace(province)}`;
}

export const ZONE_LABEL: Record<Region, string> = { LIMA: "Lima Metropolitana", CALLAO: "Callao", PROVINCIA: "Provincia" };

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

/* ---------------- FEAT-39 T6 (6.1 a 6.5) ---------------- */

/** Etiquetas del tipo de entrega en Registrar venta. */
export const DELIVERY_TYPE_LABEL: Record<DeliveryType, string> = {
  [DeliveryType.DOMICILIO]: "Envío a domicilio",
  [DeliveryType.PUNTO_EXTERNO]: "Recojo en agencia",
  [DeliveryType.RETIRO_TIENDA]: "Retira en la tienda del negocio",
};

/** 6.2 — los tipos de entrega que admite el courier; el primero es el de por defecto. «Otros» = AMBOS. */
export function deliveryOptionsOf(mode: DeliveryMode): DeliveryType[] {
  if (mode === "AGENCIA") return [DeliveryType.PUNTO_EXTERNO];
  if (mode === "AMBOS") return [DeliveryType.DOMICILIO, DeliveryType.PUNTO_EXTERNO];
  return [DeliveryType.DOMICILIO];
}

/** Integración por el nombre, como `inferIntegration` de ms-courier. */
function integrationByName(name: string | null | undefined): Integration | null {
  if (/shalom/i.test(name ?? "")) return "SHALOM";
  if (/olva/i.test(name ?? "")) return "OLVA";
  return null;
}

/**
 * 6.2, modo degradado — el tipo de entrega de un courier cuando `sale-couriers` (C1) no respondió. Misma tabla que
 * `effectiveDeliveryMode` de ms-courier sin ficha: Shalom → AGENCIA, Olva → AMBOS (V3), el resto → DOMICILIO.
 */
export function fallbackDeliveryMode(name: string | null | undefined): DeliveryMode {
  const integration = integrationByName(name);
  return integration === "SHALOM" ? "AGENCIA" : integration === "OLVA" ? "AMBOS" : "DOMICILIO";
}

/** 6.3 — Shalom por la integración de la ficha o, sin ficha, por el nombre. */
export function isShalomCourier(courier: { name?: string | null; integration?: Integration | null } | null | undefined): boolean {
  return !!courier && (courier.integration === "SHALOM" || integrationByName(courier.name) === "SHALOM");
}

/** Un courier de «Método de envío»: el de C1 o, si C1 falló, el de la lista de la empresa (sin tarifa conocida). */
export type SaleCourierOption = Omit<SaleCourier, "tariffKind"> & { tariffKind: RuleTariffKind | null };

/** 6.1, modo degradado — la lista de couriers de la empresa (`useCompanyCouriers`) con el tipo de entrega por nombre. */
export function fallbackSaleCouriers(couriers: { id: string; name: string }[]): SaleCourierOption[] {
  return couriers.map((courier) => {
    const integration = integrationByName(courier.name);
    return {
      courierId: courier.id,
      name: courier.name,
      integration,
      deliveryMode: fallbackDeliveryMode(courier.name),
      deliveryModeFrom: integration ? "NOMBRE" : "DEFECTO",
      tariffKind: null,
    };
  });
}

const DELIVERY_MODES: readonly string[] = ["DOMICILIO", "AGENCIA", "AMBOS"];

/** Una respuesta de C1 con la forma esperada (un 404 de un ms-courier viejo o un 200 de otra cosa van al respaldo). */
export function isSaleCouriersResponse(value: unknown): value is SaleCouriersResponse {
  const data = value as SaleCouriersResponse | null;
  return (
    !!data &&
    typeof data === "object" &&
    typeof data.restricted === "boolean" &&
    Array.isArray(data.couriers) &&
    data.couriers.every(
      (c) => !!c && typeof c.courierId === "string" && typeof c.name === "string" && DELIVERY_MODES.includes(c.deliveryMode),
    )
  );
}

/**
 * 6.1 — texto al lado del courier en «Método de envío». Con cotización vigente, lo que dice la cotización (no envío / no
 * atiende / sin tarifa); sin cotización (falta el destino), solo «sin tarifa» si no tiene tarifa. Por viaje no se marca.
 */
export function saleCourierSuffix(courier: SaleCourierOption, quote: ShippingQuote | null): string {
  if (quote) return courierQuoteSuffix(quote, courier.courierId);
  return courier.tariffKind === "SIN_TARIFA" ? " — sin tarifa" : "";
}

/** Por qué falta escribir el envío cobrado: la regla no envía, dice «por coordinar» (D-B) o no se pudo calcular. */
export type ShippingAmountNeed = "NO_ENVIO" | "POR_COORDINAR" | "ERROR";

/**
 * 6.5 (D-B) — el envío cobrado tiene que escribirse a mano: se envía al cliente, se cotiza, no hay monto escrito y la
 * regla dio «no envío» o «por coordinar», o la cotización falló. `manualText` es lo escrito en modo manual (null = no
 * manual); un «0» escrito vale (gratis acordado, V5). No aplica a ventas guardadas sin «Recalcular» ni a otra moneda
 * (`quoteEnabled` falso).
 */
export function shippingNeedsAmount(input: {
  shipsToCustomer: boolean;
  quoteEnabled: boolean;
  quote: ShippingQuote | null;
  quoteError: string | null;
  manualText: string | null;
}): ShippingAmountNeed | null {
  if (!input.shipsToCustomer || !input.quoteEnabled) return null;
  if (input.manualText != null && input.manualText.trim() !== "") return null;
  if (input.quote?.status === "NO_ENVIO") return "NO_ENVIO";
  if (input.quote?.status === "POR_COORDINAR") return "POR_COORDINAR";
  if (!input.quote && input.quoteError) return "ERROR";
  return null;
}

import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";
import type {
  ApiDestination,
  CostEstimate,
  CourierCardDetail,
  CourierCardList,
  CourierProfileInput,
  DestinationList,
  DestinationStatus,
  EstimateQuery,
  GuideEstimate,
  GuideEstimateInput,
  SaleCouriersResponse,
  ShippingZoneInput,
  ShippingZoneList,
  ShippingQuote,
  ShippingQuoteInput,
  ShippingRuleInput,
  ShippingRulesList,
  TariffVersionInput,
} from "./types";

// FEAT-39 — ficha del courier (/courier-cards) y zonas de envío (/shipping-zones) de ms-courier.

const courierBase = () => (process.env.NEXT_PUBLIC_API_COURIER || GATEWAY.courier).replace(/\/$/, "");
const cards = (companyId: string) => `${courierBase()}/courier-cards/company/${encodeURIComponent(companyId)}`;
const card = (companyId: string, courierId: string) => `${cards(companyId)}/${encodeURIComponent(courierId)}`;
const zones = (companyId: string) => `${courierBase()}/shipping-zones/company/${encodeURIComponent(companyId)}`;
const rules = (companyId: string) => `${courierBase()}/shipping-rules/company/${encodeURIComponent(companyId)}`;

export async function listCourierCards(companyId: string, signal?: AbortSignal) {
  const { data } = await axiosAuth.get<CourierCardList>(cards(companyId), { signal });
  return data;
}

export async function getCourierCard(companyId: string, courierId: string, signal?: AbortSignal) {
  const { data } = await axiosAuth.get<CourierCardDetail>(card(companyId, courierId), { signal });
  return data;
}

export async function saveCourierProfile(companyId: string, courierId: string, input: CourierProfileInput) {
  const { data } = await axiosAuth.put<CourierCardDetail>(`${card(companyId, courierId)}/profile`, input);
  return data;
}

export async function createTariffVersion(companyId: string, courierId: string, input: TariffVersionInput) {
  const { data } = await axiosAuth.post<CourierCardDetail>(`${card(companyId, courierId)}/tariffs`, input);
  return data;
}

export async function listDestinations(
  companyId: string,
  courierId: string,
  filters: { q?: string; status?: DestinationStatus } = {},
  signal?: AbortSignal,
) {
  const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== undefined && v !== ""));
  const { data } = await axiosAuth.get<DestinationList>(`${card(companyId, courierId)}/destinations`, { params, signal });
  return data;
}

/** `adjustment` en soles; null quita el ajuste. */
export async function setDestinationAdjustment(
  companyId: string,
  courierId: string,
  destinationId: string,
  adjustment: number | null,
) {
  const { data } = await axiosAuth.put<ApiDestination>(
    `${card(companyId, courierId)}/destinations/${encodeURIComponent(destinationId)}`,
    { adjustment },
  );
  return data;
}

/** Empieza «Actualizar ahora» (corre en segundo plano): mirar `profile.lastSyncStatus` hasta que deje de ser EN_CURSO. */
export async function syncCourierTariffs(companyId: string, courierId: string) {
  const { data } = await axiosAuth.post<{ status: "EN_CURSO" }>(`${card(companyId, courierId)}/sync`);
  return data;
}

export async function estimateCourierCost(companyId: string, courierId: string, query: EstimateQuery, signal?: AbortSignal) {
  const { data } = await axiosAuth.get<CostEstimate>(`${card(companyId, courierId)}/estimate`, { params: query, signal });
  return data;
}

/** FEAT-39 T2 — «Generar guía»: qué courier atiende a cuántos pedidos y el costo de cada uno con el elegido. */
export async function estimateGuide(companyId: string, input: GuideEstimateInput, signal?: AbortSignal) {
  const { data } = await axiosAuth.post<GuideEstimate>(`${cards(companyId)}/guide-estimate`, input, { signal });
  return data;
}

export async function listShippingZones(companyId: string, signal?: AbortSignal) {
  const { data } = await axiosAuth.get<ShippingZoneList>(zones(companyId), { signal });
  return data;
}

export async function createShippingZone(companyId: string, input: ShippingZoneInput) {
  const { data } = await axiosAuth.post<ShippingZoneList>(zones(companyId), input);
  return data;
}

export async function updateShippingZone(companyId: string, zoneId: string, input: Partial<ShippingZoneInput>) {
  const { data } = await axiosAuth.patch<ShippingZoneList>(`${zones(companyId)}/${encodeURIComponent(zoneId)}`, input);
  return data;
}

export async function deleteShippingZone(companyId: string, zoneId: string) {
  await axiosAuth.delete(`${zones(companyId)}/${encodeURIComponent(zoneId)}`);
}

/** FEAT-39 T3 — reglas de envío por tienda y canal: tarjetas, couriers que se ofrecen y zonas. */
export async function listShippingRules(companyId: string, signal?: AbortSignal) {
  const { data } = await axiosAuth.get<ShippingRulesList>(rules(companyId), { signal });
  return data;
}

/** Guarda la regla completa de una tarjeta (`channelId` null = «Toda la tienda»): reemplaza la anterior. */
export async function saveShippingRule(companyId: string, storeId: string, channelId: string | null, input: ShippingRuleInput) {
  const { data } = await axiosAuth.put<ShippingRulesList>(`${rules(companyId)}/stores/${encodeURIComponent(storeId)}/rule`, {
    channelId,
    ...input,
  });
  return data;
}

/** Quita la regla de una tarjeta: el canal vuelve a usar la de «Toda la tienda» (la tienda queda por coordinar). */
export async function deleteShippingRule(companyId: string, storeId: string, channelId: string | null) {
  const { data } = await axiosAuth.delete<ShippingRulesList>(`${rules(companyId)}/stores/${encodeURIComponent(storeId)}/rule`, {
    params: channelId ? { channelId } : undefined,
  });
  return data;
}

/** Cuánto se cobra por el envío (simulador con `draft`; Registrar venta sin él). Costo y margen solo con permiso. */
/** Cotizar no puede dejar una venta esperando: pasado este tiempo, «no se pudo calcular» y se escribe a mano. */
export const QUOTE_TIMEOUT_MS = 8000;

/**
 * FEAT-39 T6 (C1): los couriers que la venta puede elegir en esa tienda/canal, con su tipo de entrega efectivo.
 * Mismo timeout que la cotización: si falla, Registrar venta usa la lista de respaldo (`useCompanyCouriers`).
 */
export async function listSaleCouriers(companyId: string, storeId: string, channelId?: string | null, signal?: AbortSignal) {
  const params: Record<string, string> = { storeId };
  if (channelId) params.channelId = channelId;
  const { data } = await axiosAuth.get<SaleCouriersResponse>(`${rules(companyId)}/sale-couriers`, {
    params,
    signal,
    timeout: QUOTE_TIMEOUT_MS,
  });
  return data;
}

export async function quoteShipping(companyId: string, input: ShippingQuoteInput, signal?: AbortSignal) {
  const { data } = await axiosAuth.post<ShippingQuote>(`${rules(companyId)}/quote`, input, { signal, timeout: QUOTE_TIMEOUT_MS });
  return data;
}

/** Mensaje legible de un error de la API (Nest manda `message` como texto o lista). */
export function shippingErrorMessage(error: unknown, fallback = "No se pudo guardar"): string {
  const message = (error as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  if (Array.isArray(message)) return message.filter((m) => typeof m === "string").join(" · ") || fallback;
  return typeof message === "string" && message ? message : fallback;
}

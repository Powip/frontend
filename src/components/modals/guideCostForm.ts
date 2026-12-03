import type { GuideEstimate, GuideOrderEstimate } from "@/features/shipping/types";

/** Monto en soles escrito en un input: `null` = vacío; `"invalid"` = no es un monto ≥ 0 con hasta 2 decimales. */
export function parseSoles(text: string | undefined): number | null | "invalid" {
  const raw = (text ?? "").trim().replace(",", ".");
  if (!raw) return null;
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(raw)) return "invalid";
  return Number(raw);
}

export const centsToInput = (cents: number | null | undefined) => (cents === null || cents === undefined ? "" : (cents / 100).toFixed(2));

/** Escrito a mano y no vacío (un input vaciado vuelve al estimado, que queda de placeholder). */
const isEdited = (edited: Record<string, string>, orderId: string) => orderId in edited && edited[orderId].trim() !== "";

export const estimateInput = (estimate: GuideOrderEstimate | undefined) => centsToInput(estimate?.status === "OK" ? estimate.cents : null);

/** Lo que se ve en el input de costo de un pedido: lo escrito a mano o, si no, el estimado de la ficha. */
export function costInputValue(edited: Record<string, string>, estimate: GuideOrderEstimate | undefined, orderId: string): string {
  return orderId in edited ? edited[orderId] : estimateInput(estimate);
}

/** Costo efectivo de un pedido en céntimos (escrito ?? estimado), o null si no hay. */
export function effectiveCostCents(edited: Record<string, string>, estimate: GuideOrderEstimate | undefined, orderId: string): number | null {
  if (isEdited(edited, orderId)) {
    const value = parseSoles(edited[orderId]);
    return typeof value === "number" ? Math.round(value * 100) : null;
  }
  return estimate?.status === "OK" ? estimate.cents : null;
}

/** Solo los costos editados (los demás los estima ms-courier con la ficha). Vacío = sin editar. */
export function editedCarrierCosts(edited: Record<string, string>, orderIds: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of orderIds) {
    if (!(id in edited)) continue;
    const value = parseSoles(edited[id]);
    if (typeof value === "number") out[id] = value;
  }
  return out;
}

export function invalidCostOrderIds(edited: Record<string, string>, orderIds: string[]): string[] {
  return orderIds.filter((id) => id in edited && parseSoles(edited[id]) === "invalid");
}

export interface GuideCostTotals {
  chargedCents: number;
  costCents: number;
  operatorCents: number;
  marginCents: number;
  /** Pedidos sin costo (ni estimado ni escrito). */
  missing: number;
}

export function guideCostTotals(
  edited: Record<string, string>,
  selected: GuideEstimate["selected"],
  orderIds: string[],
): GuideCostTotals {
  const byId = new Map((selected?.orders ?? []).map((o) => [o.orderId, o]));
  let chargedCents = 0;
  let costCents = 0;
  let operatorCents = 0;
  let missing = 0;
  for (const id of orderIds) {
    const estimate = byId.get(id);
    chargedCents += estimate?.chargedCents ?? 0;
    operatorCents += estimate?.operatorCents ?? 0;
    const cost = effectiveCostCents(edited, estimate, id);
    if (cost === null) missing += 1;
    else costCents += cost;
  }
  return { chargedCents, costCents, operatorCents, marginCents: chargedCents - costCents - operatorCents, missing };
}

const SOURCE_LABEL: Record<NonNullable<GuideOrderEstimate["source"]>, string> = {
  TARIFA: "Tarifa",
  API: "Precio de la agencia",
  VIAJE: "Parte del viaje",
};

/** Texto corto bajo el costo de un pedido: de dónde sale. */
export function costSourceText(edited: Record<string, string>, estimate: GuideOrderEstimate | undefined, orderId: string): string {
  if (isEdited(edited, orderId)) return "Escrito a mano";
  if (!estimate) return "Escribe el costo";
  if (estimate.status === "OK" && estimate.source) return `${SOURCE_LABEL[estimate.source]} · ${estimate.label}`;
  if (estimate.status === "NO_ATIENDE") return `${estimate.label}: escríbelo a mano`;
  if (estimate.status === "POR_VIAJE") return "Escribe el monto del viaje";
  return "Sin tarifa: escríbelo a mano";
}

export const soles = (cents: number) => `S/ ${(cents / 100).toFixed(2)}`;

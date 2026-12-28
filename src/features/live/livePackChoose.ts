import type { PackChoiceEntry } from "@/interfaces/IOrder";
import type { LivePackChooseOption, LivePackChooseSlot } from "./types";

/**
 * Punto 15 — pack «a elegir» en el catálogo del comprador. Cada prenda del pack lleva su propio color y talla;
 * la elección sale en el mismo `packChoice` de las ventas normales (`{slot, variantId, quantity}`).
 */

/** Lo elegido en una prenda: `{ Color: "Negro", Talla: "S" }`. */
export type ChooseUnit = Record<string, string>;
/** `slot → una elección por unidad de esa prenda`. */
export type ChooseUnits = Record<number, ChooseUnit[]>;

/** Atributos de las opciones del componente; el color va antes que la talla. */
export function chooseAttributeKeys(slot: Pick<LivePackChooseSlot, "options">): string[] {
  const keys = [...new Set(slot.options.flatMap((option) => Object.keys(option.attributes || {})))];
  const rank = (key: string) => (/color/i.test(key) ? 0 : 1);
  return keys.map((key, index) => ({ key, index })).sort((a, b) => rank(a.key) - rank(b.key) || a.index - b.index).map((item) => item.key);
}

export function emptyChooseUnits(slots: readonly Pick<LivePackChooseSlot, "slot" | "quantity">[]): ChooseUnits {
  return Object.fromEntries(slots.map((slot) => [slot.slot, Array.from({ length: Math.max(1, slot.quantity) }, () => ({}))]));
}

/** La variante a la que apunta la elección de una prenda; `null` mientras falte algún atributo o no exista esa combinación. */
export function chooseOptionFor(slot: Pick<LivePackChooseSlot, "options">, unit: ChooseUnit): LivePackChooseOption | null {
  const keys = chooseAttributeKeys(slot);
  if (!keys.length || !keys.every((key) => unit[key])) return null;
  return slot.options.find((option) => keys.every((key) => option.attributes?.[key] === unit[key])) ?? null;
}

/** Elige un valor y borra lo elegido después (cambiar el color vuelve a pedir la talla). */
export function setChooseValue(
  slot: Pick<LivePackChooseSlot, "slot" | "options">,
  units: ChooseUnits,
  unit: number,
  key: string,
  value: string,
): ChooseUnits {
  const keys = chooseAttributeKeys(slot);
  const at = keys.indexOf(key);
  const current = units[slot.slot]?.[unit] ?? {};
  const next: ChooseUnit = Object.fromEntries(Object.entries(current).filter(([k]) => keys.indexOf(k) < at));
  next[key] = value;
  return { ...units, [slot.slot]: (units[slot.slot] ?? []).map((row, index) => (index === unit ? next : row)) };
}

/** Unidades que las demás prendas de este componente ya toman de una variante. */
function takenByOthers(slot: Pick<LivePackChooseSlot, "slot" | "options">, units: ChooseUnits, unit: number, variantId: string): number {
  return (units[slot.slot] ?? []).filter((row, index) => index !== unit && chooseOptionFor(slot, row)?.variantId === variantId).length;
}

/**
 * El valor se puede elegir si hay una variante con ese valor (y lo ya elegido antes en la prenda) con stock que
 * las otras prendas del pack no hayan agotado.
 */
export function chooseValueAvailable(
  slot: Pick<LivePackChooseSlot, "slot" | "options">,
  units: ChooseUnits,
  unit: number,
  key: string,
  value: string,
): boolean {
  const keys = chooseAttributeKeys(slot);
  const at = keys.indexOf(key);
  const current = units[slot.slot]?.[unit] ?? {};
  return slot.options.some(
    (option) =>
      option.attributes?.[key] === value &&
      keys.slice(0, at).every((previous) => !current[previous] || option.attributes?.[previous] === current[previous]) &&
      option.availableStock - takenByOthers(slot, units, unit, option.variantId) > 0,
  );
}

export function chooseComplete(slots: readonly LivePackChooseSlot[], units: ChooseUnits): boolean {
  return (
    slots.length > 0 &&
    slots.every((slot) => (units[slot.slot] ?? []).length === slot.quantity && (units[slot.slot] ?? []).every((row) => !!chooseOptionFor(slot, row)))
  );
}

/** `packChoice` del servidor: por componente, una entrada por variante con sus unidades. */
export function chooseChoice(slots: readonly LivePackChooseSlot[], units: ChooseUnits): PackChoiceEntry[] {
  return slots.flatMap((slot) => {
    const counts = new Map<string, number>();
    for (const row of units[slot.slot] ?? []) {
      const option = chooseOptionFor(slot, row);
      if (option) counts.set(option.variantId, (counts.get(option.variantId) ?? 0) + 1);
    }
    return [...counts].map(([variantId, quantity]) => ({ slot: slot.slot, variantId, quantity }));
  });
}

/** Qué falta elegir: vacío si el pack está completo. */
export function chooseHint(slots: readonly LivePackChooseSlot[], units: ChooseUnits): string {
  const total = slots.reduce((sum, slot) => sum + slot.quantity, 0);
  let garment = 0;
  for (const slot of slots) {
    for (let index = 0; index < slot.quantity; index++) {
      garment++;
      if (!chooseOptionFor(slot, units[slot.slot]?.[index] ?? {})) return total > 1 ? `Elige color y talla de la prenda ${garment}` : "Elige color y talla";
    }
  }
  return "";
}

/** Texto estable para la clave de idempotencia: la misma elección reintenta con la misma clave. */
export function chooseKey(choice: readonly PackChoiceEntry[]): string {
  return choice.map((entry) => `${entry.slot}.${entry.variantId}.${entry.quantity}`).sort().join(",");
}

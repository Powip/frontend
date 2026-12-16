import type { PurchaseCostLine } from "@/services/purchasesService";

// «Actualizar costos» (Compras): reglas del campo «Nuevo costo» y cuentas de la pantalla. El servidor vuelve a validar
// todo; acá solo se avisa antes de enviar. El costo es sin IGV, mayor que 0 y con hasta 4 decimales.

export const COST_MAX_DECIMALS = 4;
export const COST_MAX_VALUE = 9_999_999_999.9999;
/** Líneas por corrección (lo fija el servicio). */
export const COST_MAX_LINES = 200;

export type CostInput = { kind: "empty" } | { kind: "ok"; value: number } | { kind: "error"; message: string };

export function parseCostInput(raw: string | undefined | null): CostInput {
  const text = (raw ?? "").trim().replace(",", ".");
  if (text === "") return { kind: "empty" };
  if (!/^-?\d+(\.\d+)?$/.test(text)) return { kind: "error", message: "Escribe solo números (ej. 45.50)." };
  const value = Number(text);
  if (value < 0) return { kind: "error", message: "El costo no puede ser negativo." };
  if (value === 0) return { kind: "error", message: "El costo tiene que ser mayor que 0." };
  const decimals = text.split(".")[1]?.replace(/0+$/, "").length ?? 0;
  if (decimals > COST_MAX_DECIMALS) return { kind: "error", message: `Máximo ${COST_MAX_DECIMALS} decimales.` };
  if (value > COST_MAX_VALUE) return { kind: "error", message: "El costo es demasiado alto." };
  return { kind: "ok", value };
}

export const roundCost = (value: number) => Math.round(value * 10_000) / 10_000;

/** Costo mostrado en el campo cuando se aplica uno a varias líneas (sin ceros de sobra). */
export const costText = (value: number) => String(roundCost(value));

export interface CostChange {
  line: PurchaseCostLine;
  newCost: number;
}

/** Líneas editables con un costo válido y distinto del actual. */
export function pendingCostChanges(lines: PurchaseCostLine[], edits: Record<string, string>): CostChange[] {
  const out: CostChange[] = [];
  for (const line of lines) {
    if (!line.editable || line.entryCost === null) continue;
    const parsed = parseCostInput(edits[line.purchaseItemId]);
    if (parsed.kind !== "ok") continue;
    const newCost = roundCost(parsed.value);
    if (newCost !== roundCost(line.entryCost)) out.push({ line, newCost });
  }
  return out;
}

/** Cantidad que sigue en el costo de la línea: recibida menos devuelta al proveedor. */
export const netQuantity = (line: PurchaseCostLine) => Math.max(0, line.receivedQuantity - line.returnedQuantity);

export function costDifference(line: PurchaseCostLine, newCost: number): number | null {
  if (line.entryCost === null) return null;
  return roundCost(newCost - line.entryCost);
}

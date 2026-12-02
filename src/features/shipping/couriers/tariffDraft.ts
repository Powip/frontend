import type { CodMode, Integration, OutsideMode, ShippingZone, TariffModel, TariffUnit, TariffVersion, TariffVersionInput } from "../types";
import { limaToday } from "./format";

/** FEAT-39 — borrador de la tarifa y sus cargos (pestañas «Tarifa que te cobra» y «Cargos»): montos como texto, en soles. */
export interface TariffDraft {
  model: TariffModel;
  perUnit: TariffUnit;
  flat: string;
  lima: string;
  callao: string;
  province: string;
  outsideMode: OutsideMode;
  outside: string;
  discountPct: string;
  codMode: CodMode | "NONE";
  codValue: string;
  failed: string;
  return: string;
  pickup: string;
  validFrom: string;
  /** zoneId → monto. */
  zonePrices: Record<string, string>;
}

const text = (cents: number | null | undefined) => (cents == null ? "" : String(cents / 100));

/** La primera tarifa puede regir hacia atrás para que las guías abiertas tengan costo (igual que en Liquidaciones). */
export const FIRST_TARIFF_BACK_DAYS = 60;

const addDays = (day: string, days: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

/**
 * «Rige desde»: sin versiones, desde hace 60 días; con versiones, desde hoy o desde la programada si es posterior
 * (ms-courier no acepta fechas pasadas cuando ya hay una versión: cambiarían liquidaciones hechas).
 */
export function validFromRange(history: TariffVersion[], today = limaToday()): { initial: string; min: string } {
  if (!history.length) {
    const min = addDays(today, -FIRST_TARIFF_BACK_DAYS);
    return { initial: min, min };
  }
  const latest = history[0].validFrom;
  const min = latest > today ? latest : today;
  return { initial: min, min };
}

export function draftFrom(tariff: TariffVersion | null, integration: Integration | null, validFrom = limaToday()): TariffDraft {
  return {
    model: tariff?.model ?? (integration ? "API" : "FLAT"),
    perUnit: tariff?.perUnit ?? "PACKAGE",
    flat: text(tariff?.flatCents),
    lima: text(tariff?.limaCents),
    callao: text(tariff?.callaoCents),
    province: text(tariff?.provinceCents),
    outsideMode: tariff?.outsideMode ?? "NONE",
    outside: text(tariff?.outsideCents),
    discountPct: tariff?.discountBp ? String(tariff.discountBp / 100) : "",
    codMode: tariff?.codMode ?? "NONE",
    codValue: tariff?.codMode === "PCT" ? String((tariff.codValue ?? 0) / 100) : text(tariff?.codValue),
    failed: text(tariff?.failedCents),
    return: text(tariff?.returnCents),
    pickup: text(tariff?.pickupCents),
    validFrom,
    zonePrices: Object.fromEntries((tariff?.zonePrices ?? []).map((price) => [price.zoneId, text(price.cents)])),
  };
}

const amount = (value: string): number | null => {
  const trimmed = value.trim().replace(",", ".");
  return trimmed === "" ? null : Number(trimmed);
};

const MONEY = /^\d{1,8}(\.\d{1,2})?$/;
const PERCENT = /^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/;

/**
 * Antes de guardar: un monto que no es un número no se manda (llegaría como «sin monto» y cambiaría lo que se cobra).
 * Solo se miran los campos que se mandan con el modelo elegido. Devuelve el primer error, con el nombre del campo.
 */
export function draftError(draft: TariffDraft, zones: Pick<ShippingZone, "id" | "name">[] = []): string | null {
  const money: [string, string][] = [];
  const percent: [string, string][] = [];
  if (draft.model === "FLAT") money.push(["Monto (S/)", draft.flat]);
  if (draft.model === "REGION") money.push(["Lima (S/)", draft.lima], ["Callao (S/)", draft.callao], ["Provincia (S/)", draft.province]);
  if (draft.model === "ZONES") {
    for (const zone of zones) money.push([`${zone.name} (S/)`, draft.zonePrices[zone.id] ?? ""]);
    if (draft.outsideMode === "AMOUNT") money.push(["Fuera de zonas (S/)", draft.outside]);
  }
  if (draft.model === "API") percent.push(["Descuento general (%)", draft.discountPct]);
  if (draft.codMode === "PCT") percent.push(["Comisión (%)", draft.codValue]);
  if (draft.codMode === "FIXED") money.push(["Comisión (S/)", draft.codValue]);
  money.push(["Entrega fallida (S/)", draft.failed], ["Retorno / devolución (S/)", draft.return], ["Recojo en tu almacén (S/)", draft.pickup]);
  const clean = (value: string) => value.trim().replace(",", ".");
  for (const [label, value] of money)
    if (clean(value) !== "" && !MONEY.test(clean(value))) return `${label}: escribe solo el monto, por ejemplo 8.50`;
  for (const [label, value] of percent)
    if (clean(value) !== "" && !PERCENT.test(clean(value))) return `${label}: escribe un porcentaje de 0 a 100`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.validFrom)) return "Elige la fecha desde la que rige";
  return null;
}

/** Lo que se manda a ms-courier: vacío = null (sin monto / sin cargo). Antes, `draftError`. */
export function draftToInput(draft: TariffDraft): TariffVersionInput {
  const usesUnit = draft.model === "FLAT" || draft.model === "REGION" || draft.model === "ZONES";
  return {
    model: draft.model,
    perUnit: usesUnit ? draft.perUnit : draft.model === "VARIABLE" ? "TRIP" : "PACKAGE",
    flat: draft.model === "FLAT" ? amount(draft.flat) : null,
    lima: draft.model === "REGION" ? amount(draft.lima) : null,
    callao: draft.model === "REGION" ? amount(draft.callao) : null,
    province: draft.model === "REGION" ? amount(draft.province) : null,
    outsideMode: draft.model === "ZONES" ? draft.outsideMode : "NONE",
    outside: draft.model === "ZONES" && draft.outsideMode === "AMOUNT" ? amount(draft.outside) : null,
    discountPct: draft.model === "API" ? (amount(draft.discountPct) ?? 0) : 0,
    codMode: draft.codMode === "NONE" ? null : draft.codMode,
    codValue: draft.codMode === "NONE" ? null : amount(draft.codValue),
    failed: amount(draft.failed),
    return: amount(draft.return),
    pickup: amount(draft.pickup),
    validFrom: draft.validFrom,
    zonePrices:
      draft.model === "ZONES"
        ? Object.entries(draft.zonePrices)
            .map(([zoneId, value]) => ({ zoneId, amount: amount(value) }))
            .filter((price): price is { zoneId: string; amount: number } => price.amount !== null)
        : [],
  };
}

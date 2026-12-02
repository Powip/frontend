import type { CodMode, Integration, OutsideMode, TariffModel, TariffUnit, TariffVersion, TariffVersionInput } from "../types";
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

export function draftFrom(tariff: TariffVersion | null, integration: Integration | null): TariffDraft {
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
    validFrom: limaToday(),
    zonePrices: Object.fromEntries((tariff?.zonePrices ?? []).map((price) => [price.zoneId, text(price.cents)])),
  };
}

const amount = (value: string): number | null => {
  const trimmed = value.trim().replace(",", ".");
  return trimmed === "" ? null : Number(trimmed);
};

/** Lo que se manda a ms-courier: vacío = null (sin monto / sin cargo). */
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

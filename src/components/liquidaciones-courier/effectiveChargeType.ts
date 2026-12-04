import type { ChargeType } from "@/services/courierLiquidationsService";

// FEAT-39 T5 R1/R9 — tipo con el que se va a liquidar una guía. Misma tabla de casos que `effectiveChargeType` de
// ms-courier (liquidation-calculator.ts), sin el paso 1 (el tipo propio que se elige en «Gestionar» de Liquidaciones).

const normalize = (value: string | null | undefined) =>
  (value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const isPrepaid = (guideChargeType: string | null | undefined) => guideChargeType === "PREPAGADO" || guideChargeType === "CORTESIA";

/** El tipo sale de la ficha del courier (caso 2): guía prepagada o de cortesía y la ficha dice B o C. */
export function chargeTypeFromProfile(guideChargeType: string | null | undefined, profileDefault: ChargeType | null | undefined): boolean {
  return isPrepaid(guideChargeType) && (profileDefault === "B" || profileDefault === "C");
}

/**
 * 1. Guía contra entrega o sin tipo → A (el courier cobra).
 * 2. Prepagada o de cortesía y la ficha dice B o C → el de la ficha.
 * 3. Si no: Shalom u Olva (por nombre, sin tildes ni mayúsculas) → C; el resto → B.
 */
export function effectiveChargeType(
  guideChargeType: string | null | undefined,
  profileDefault: ChargeType | null | undefined,
  courierName: string | null | undefined,
): ChargeType {
  if (!guideChargeType || guideChargeType === "CONTRA_ENTREGA") return "A";
  if (chargeTypeFromProfile(guideChargeType, profileDefault)) return profileDefault as ChargeType;
  const name = normalize(courierName);
  return name.includes("shalom") || name.includes("olva") ? "C" : "B";
}

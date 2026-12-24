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
  /** FEAT-43 T3 — versión 2.3: Shalom es Tipo B salvo que su ficha diga otra cosa. */
  v23 = false,
): ChargeType {
  if (v23 && normalize(courierName).includes("shalom")) {
    if (profileDefault === "A" && !isPrepaid(guideChargeType)) return "A";
    return profileDefault === "C" ? "C" : "B";
  }
  if (!guideChargeType || guideChargeType === "CONTRA_ENTREGA") return "A";
  if (chargeTypeFromProfile(guideChargeType, profileDefault)) return profileDefault as ChargeType;
  const name = normalize(courierName);
  return name.includes("shalom") || name.includes("olva") ? "C" : "B";
}

/**
 * FEAT-39 T5 — instante de corte de ms-courier (`T5_RULES_FROM_ISO` de `liquidation-calculator.ts`): las guías creadas
 * desde acá se liquidan con el tipo por defecto de la ficha; las anteriores, como antes de T5. Tiene que ser el mismo.
 */
export const T5_RULES_FROM_ISO = "2026-12-04T19:30:00.000Z";

/** FEAT-43 T3 — desde acá Shalom es Tipo B con la versión 2.3 (`V23_RULES_FROM_ISO` de ms-courier; tiene que ser el mismo). */
export const V23_RULES_FROM_ISO = "2026-12-24T19:00:00.000Z";

/** FEAT-39 T5 — ¿la guía se calcula con las reglas de T5? Sin fecha legible: como antes (misma función que ms-courier). */
export function isT5Guide(createdAt: string | Date | null | undefined, rulesFrom: string = T5_RULES_FROM_ISO): boolean {
  if (!createdAt) return false;
  const at = createdAt instanceof Date ? createdAt.getTime() : Date.parse(createdAt);
  const from = Date.parse(rulesFrom);
  return Number.isFinite(at) && Number.isFinite(from) && at >= from;
}

/**
 * FEAT-39 T6 (6.10) — tipo de la columna «Tipo» de Guías activas: `effectiveChargeType` con la ficha solo si la guía es
 * de T5 (antes del corte la ficha no se usa, igual que en la liquidación). No conoce el tipo elegido en «Gestionar» de
 * Liquidaciones (V9): el exacto se ve allá.
 */
export function listChargeType(
  guideChargeType: string | null | undefined,
  createdAt: string | Date | null | undefined,
  profileDefault: ChargeType | null | undefined,
  courierName: string | null | undefined,
  v23 = false,
): ChargeType {
  return effectiveChargeType(guideChargeType, isT5Guide(createdAt) ? profileDefault : null, courierName, v23 && isT5Guide(createdAt, V23_RULES_FROM_ISO));
}

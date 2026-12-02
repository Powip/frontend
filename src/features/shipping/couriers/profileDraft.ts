import type { CourierCardDetail, CourierProfileInput, ProDefaults } from "../types";

/** Medidas del paquete de Shalom Pro / Olva: se editan como texto (para poder escribir «0.» o «1,») y se leen al guardar. */
export const PRO_NUMBERS = [
  { key: "weightKg", label: "Peso (kg)", decimals: 2 },
  { key: "lengthCm", label: "Largo (cm)", decimals: 1 },
  { key: "widthCm", label: "Ancho (cm)", decimals: 1 },
  { key: "heightCm", label: "Alto (cm)", decimals: 1 },
] as const;

export type ProNumberKey = (typeof PRO_NUMBERS)[number]["key"];

/** Borrador de «Cómo liquida» y «Datos» (cómo entrega): plazo y medidas como texto. */
export type ProfileDraft = Omit<CourierProfileInput, "paymentTermDays" | "proDefaults" | "collectDifference"> & {
  paymentTermDays: string;
  collectDifference: boolean;
  proDefaults: Omit<ProDefaults, ProNumberKey>;
  proNumbers: Record<ProNumberKey, string>;
};

export function profileDraftFrom(card: CourierCardDetail): ProfileDraft {
  const pro = { ...(card.profile.proDefaults ?? {}) };
  const proNumbers = {} as Record<ProNumberKey, string>;
  for (const { key } of PRO_NUMBERS) {
    proNumbers[key] = pro[key] == null ? "" : String(pro[key]);
    delete pro[key];
  }
  return {
    courierClass: card.profile.courierClass,
    deliveryMode: card.profile.deliveryMode,
    defaultChargeType: card.profile.defaultChargeType,
    costCollection: card.profile.costCollection,
    paymentTermDays: card.paymentTermDays == null ? "" : String(card.paymentTermDays),
    collectDifference: card.collectDifference ?? true,
    proDefaults: pro,
    proNumbers,
  };
}

/** Lo que se manda a ms-courier, o el primer error con el nombre del campo (ms-courier acepta hasta 999 y 2 / 1 decimales). */
export function profileInputFrom(draft: ProfileDraft): { input: CourierProfileInput } | { error: string } {
  const proDefaults: ProDefaults = { ...draft.proDefaults };
  for (const { key, label, decimals } of PRO_NUMBERS) {
    const value = draft.proNumbers[key].trim().replace(",", ".");
    if (value === "") continue;
    if (!new RegExp(`^\\d{1,3}(\\.\\d{1,${decimals}})?$`).test(value))
      return { error: `${label}: escribe un número con hasta ${decimals} ${decimals === 1 ? "decimal" : "decimales"}` };
    proDefaults[key] = Number(value);
  }
  return {
    input: {
      courierClass: draft.courierClass,
      deliveryMode: draft.deliveryMode,
      defaultChargeType: draft.defaultChargeType,
      costCollection: draft.costCollection,
      paymentTermDays: draft.paymentTermDays === "" ? null : Number(draft.paymentTermDays),
      collectDifference: draft.collectDifference,
      proDefaults,
    },
  };
}

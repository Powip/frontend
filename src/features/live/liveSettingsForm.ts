import type { LiveBagConfig, LiveConfig, LiveYapeConfig } from "./types";
import { LIVE_DEFAULT_ACCENT } from "./liveAppearance";

/**
 * FEAT-33 A1/B4: formularios de Configuración del panel Live.
 * Los números se editan como texto (para poder borrar y reescribir) y se validan al guardar.
 * Solo se manda lo que cambió y solo se valida lo que cambió: un valor viejo fuera del rango
 * nuevo no bloquea guardar otra cosa (el servidor tampoco lo revisa si no viene en el body).
 */
export interface LiveConfigDraft {
  enabled: boolean;
  liveUrl: string;
  showBackLink: boolean;
  hideSoldOut: boolean;
  allowAccumulation: boolean;
  allowReservations: boolean;
  combineShipping: boolean;
  slug: string;
  reservationMinutes: string;
  maxReservedUnits: string;
  closePolicy: LiveConfig["closePolicy"];
  /** FEAT-33 B5: apariencia (el logo se guarda aparte, por su propia ruta). */
  theme: "dark" | "light";
  color: string;
  displayName: string;
  /** Punto 18: bolsa de clientes que acumulan pedidos (los números van como texto). */
  bagEnabled: boolean;
  bagPayEach: boolean;
  bagDeposit: boolean;
  bagDepositPct: string;
  bagDepositFor: LiveBagConfig["depositFor"];
  bagDays: string;
  bagShipping: LiveBagConfig["shipping"];
  bagSurcharge: boolean;
  bagSurchargeFrom: string;
  bagSurchargeAmount: string;
}
type DraftKey = keyof LiveConfigDraft;
/** Mismos valores que el servidor usa cuando el negocio nunca configuró la bolsa. */
export const LIVE_BAG_DEFAULTS: LiveBagConfig = {
  enabled: false,
  payEach: true,
  deposit: true,
  depositPct: 30,
  depositFor: "ALL",
  days: 7,
  shipping: "FIRST",
  surcharge: false,
  surchargeFrom: 10,
  surchargeAmount: 5,
};
const BAG_FIELDS = {
  bagEnabled: "enabled",
  bagPayEach: "payEach",
  bagDeposit: "deposit",
  bagDepositPct: "depositPct",
  bagDepositFor: "depositFor",
  bagDays: "days",
  bagShipping: "shipping",
  bagSurcharge: "surcharge",
  bagSurchargeFrom: "surchargeFrom",
  bagSurchargeAmount: "surchargeAmount",
} as const satisfies Record<string, keyof LiveBagConfig>;
type BagKey = keyof typeof BAG_FIELDS;
const isBagKey = (key: string): key is BagKey => key in BAG_FIELDS;
const APPEARANCE_KEYS = ["theme", "color", "displayName"] as const;
type AppearanceKey = (typeof APPEARANCE_KEYS)[number];
const isAppearance = (key: string): key is AppearanceKey =>
  (APPEARANCE_KEYS as readonly string[]).includes(key);
/** `bagMode`: error de la sección «¿Cómo pueden acumular?» (no es un campo del borrador). */
export type LiveConfigErrors = Partial<Record<DraftKey | "bagMode", string>>;

const SLUG = /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/;
const HTTPS = /^https:\/\/[^\s/.]+\.[^\s]+$/i;

export function liveConfigDraft(config: LiveConfig): LiveConfigDraft {
  const bag = { ...LIVE_BAG_DEFAULTS, ...config.bag };
  return {
    bagEnabled: bag.enabled,
    bagPayEach: bag.payEach,
    bagDeposit: bag.deposit,
    bagDepositPct: String(bag.depositPct),
    bagDepositFor: bag.depositFor,
    bagDays: String(bag.days),
    bagShipping: bag.shipping,
    bagSurcharge: bag.surcharge,
    bagSurchargeFrom: String(bag.surchargeFrom),
    bagSurchargeAmount: String(bag.surchargeAmount),
    enabled: config.enabled,
    liveUrl: config.liveUrl ?? "",
    showBackLink: config.showBackLink,
    hideSoldOut: config.hideSoldOut === true,
    allowAccumulation: config.allowAccumulation,
    allowReservations: config.allowReservations,
    combineShipping: config.combineShipping,
    slug: config.slug ?? "",
    reservationMinutes: String(config.reservationMinutes),
    maxReservedUnits: String(config.maxReservedUnits),
    closePolicy: config.closePolicy,
    theme: config.appearance?.theme === "light" ? "light" : "dark",
    color: config.appearance?.color ?? LIVE_DEFAULT_ACCENT,
    displayName: config.appearance?.displayName ?? "",
  };
}

function draftValue(draft: LiveConfigDraft, key: DraftKey) {
  const value = draft[key];
  if (
    key === "reservationMinutes" ||
    key === "maxReservedUnits" ||
    key === "bagDepositPct" ||
    key === "bagDays" ||
    key === "bagSurchargeFrom"
  )
    return Number(value);
  if (key === "bagSurchargeAmount") return Number(String(value).trim().replace(",", "."));
  if (key === "liveUrl" || key === "slug" || key === "displayName")
    return String(value).trim();
  if (key === "color") return String(value).trim().toLowerCase();
  return value;
}

export function liveConfigChanges(
  saved: LiveConfig,
  draft: LiveConfigDraft,
): Partial<Omit<LiveConfig, "bag">> & { bag?: Partial<LiveBagConfig> } {
  const base = liveConfigDraft(saved);
  const changes: Record<string, unknown> = {};
  const appearance: Record<string, unknown> = {};
  const bag: Record<string, unknown> = {};
  for (const key of Object.keys(draft) as DraftKey[]) {
    const next = draftValue(draft, key);
    if (next === draftValue(base, key)) continue;
    if (isAppearance(key)) appearance[key] = next;
    else if (isBagKey(key)) bag[BAG_FIELDS[key]] = next;
    else changes[key] = next;
  }
  if (Object.keys(appearance).length) changes.appearance = appearance;
  if (Object.keys(bag).length) changes.bag = bag;
  return changes as Partial<Omit<LiveConfig, "bag">> & { bag?: Partial<LiveBagConfig> };
}

const BAG_MIN_PCT = 10;
const BAG_MAX_PCT = 90;
/** Punto 18: las mismas reglas de `assertBagConfig` del servidor (solo si la bolsa queda encendida). */
function bagErrors(
  draft: LiveConfigDraft,
  changed: Record<string, unknown>,
): LiveConfigErrors {
  const errors: LiveConfigErrors = {};
  const bagChanged = "bag" in changed || "allowAccumulation" in changed;
  if (!bagChanged) return errors;
  const sent = (changed.bag ?? {}) as Record<string, unknown>;
  const checkAll = draft.bagEnabled;
  if (checkAll && !draft.bagPayEach && !draft.bagDeposit && !draft.allowAccumulation)
    errors.bagMode = "Activa al menos una forma de acumular.";
  const isInt = (raw: string) => /^\d+$/.test(raw.trim());
  if (
    (checkAll && draft.bagDeposit && !intIn(draft.bagDepositPct, BAG_MIN_PCT, BAG_MAX_PCT)) ||
    ("depositPct" in sent && !isInt(draft.bagDepositPct))
  )
    errors.bagDepositPct = "El adelanto va de 10% a 90%.";
  if ((checkAll && !intIn(draft.bagDays, 1, 60)) || ("days" in sent && !isInt(draft.bagDays)))
    errors.bagDays = "Entre 1 y 60 días.";
  const amount = Number(draft.bagSurchargeAmount.trim().replace(",", "."));
  const amountFormat = /^\d+([.,]\d{1,2})?$/.test(draft.bagSurchargeAmount.trim()) && amount <= 9999;
  if (checkAll && draft.bagSurcharge) {
    if (!intIn(draft.bagSurchargeFrom, 2, 10000) || !(amount > 0) || !amountFormat)
      errors.bagSurchargeFrom = "Escribe desde cuántas prendas (2 o más) y el monto.";
  } else {
    if ("surchargeFrom" in sent && !intIn(draft.bagSurchargeFrom, 0, 10000))
      errors.bagSurchargeFrom = "Escribe desde cuántas prendas (2 o más) y el monto.";
    if ("surchargeAmount" in sent && !amountFormat)
      errors.bagSurchargeFrom = "Escribe desde cuántas prendas (2 o más) y el monto.";
  }
  return errors;
}

const intIn = (raw: string, min: number, max: number) => {
  if (!/^\d+$/.test(raw.trim())) return false;
  const value = Number(raw);
  return value >= min && value <= max;
};

export function liveConfigErrors(
  saved: LiveConfig,
  draft: LiveConfigDraft,
): LiveConfigErrors {
  const all = liveConfigChanges(saved, draft) as Record<string, unknown>;
  const changed = { ...all, ...(all.appearance as object | undefined) };
  const errors: LiveConfigErrors = {};
  const url = draft.liveUrl.trim();
  if (
    "reservationMinutes" in changed &&
    !intIn(draft.reservationMinutes, 5, 120)
  )
    errors.reservationMinutes = "Entre 5 y 120 minutos.";
  if ("maxReservedUnits" in changed && !intIn(draft.maxReservedUnits, 1, 50))
    errors.maxReservedUnits = "Entre 1 y 50 unidades.";
  if ("liveUrl" in changed && url && !HTTPS.test(url))
    errors.liveUrl = "Pega un enlace que empiece con https://";
  else if (
    draft.showBackLink &&
    !url &&
    ("showBackLink" in changed || "liveUrl" in changed)
  )
    errors.liveUrl = "Pega el link de tu live para mostrar «Volver al live».";
  if ("slug" in changed && draft.slug.trim() && !SLUG.test(draft.slug.trim()))
    errors.slug = "Usa de 3 a 50 letras minúsculas, números o guiones.";
  if ("color" in changed && !/^#[0-9a-f]{6}$/i.test(draft.color.trim()))
    errors.color = "Elige un color válido.";
  if ("displayName" in changed && draft.displayName.trim().length > 60)
    errors.displayName = "Hasta 60 caracteres.";
  Object.assign(errors, bagErrors(draft, all));
  return errors;
}

export interface LiveYapeDraft {
  enabled: boolean;
  phone: string;
  holder: string;
  reviewHours: string;
}
export type LiveYapeErrors = Partial<
  Record<"phone" | "holder" | "reviewHours", string>
>;

export function liveYapeDraft(config: LiveYapeConfig): LiveYapeDraft {
  return {
    enabled: config.enabled,
    phone: config.phone ?? "",
    holder: config.holder ?? "",
    reviewHours: String(config.reviewHours),
  };
}

/** Quita espacios, guiones y el +51 de un celular peruano. */
export function yapePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits.length === 11 && digits.startsWith("51")
    ? digits.slice(2)
    : digits;
}

export function liveYapeErrors(draft: LiveYapeDraft): LiveYapeErrors {
  const errors: LiveYapeErrors = {};
  if (!/^9\d{8}$/.test(yapePhone(draft.phone)))
    errors.phone = "Número de 9 dígitos que empiece con 9.";
  if (draft.holder.trim().length < 3)
    errors.holder =
      "Escribe el titular tal como sale en Yape (al menos 3 letras).";
  if (!intIn(draft.reviewHours, 1, 72))
    errors.reviewHours = "Entre 1 y 72 horas.";
  return errors;
}

export function liveYapeInput(
  draft: LiveYapeDraft,
): Omit<LiveYapeConfig, "qrUrl"> {
  return {
    enabled: draft.enabled,
    phone: yapePhone(draft.phone),
    holder: draft.holder.trim(),
    reviewHours: Number(draft.reviewHours),
  };
}

export function sameYapeDraft(a: LiveYapeDraft, b: LiveYapeDraft) {
  const x = liveYapeInput(a);
  const y = liveYapeInput(b);
  return (
    x.enabled === y.enabled &&
    x.phone === y.phone &&
    x.holder === y.holder &&
    a.reviewHours.trim() === b.reviewHours.trim()
  );
}

/** «4:10 p. m.», como el mockup. */
export function savedAtLabel(date = new Date()): string {
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours % 12 || 12}:${minutes} ${hours >= 12 ? "p. m." : "a. m."}`;
}

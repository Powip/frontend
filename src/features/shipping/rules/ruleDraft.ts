import type {
  ChargeMode,
  ExceptionAction,
  ExceptionKind,
  MarketplaceMode,
  RuleException,
  ShippingRule,
  ShippingRuleInput,
  ShippingRulesList,
} from "../types";
import { findDistrict } from "../ubigeo";

/**
 * FEAT-39 T3 — borrador del editor de una regla de envío (montos como texto, en soles) y el resumen de una línea que
 * muestran las tarjetas. ms-courier vuelve a validar todo al guardar.
 */
export interface ExceptionDraft {
  /** Clave local para React (no viaja). */
  uid: string;
  kind: ExceptionKind;
  /** "" = todos los couriers. */
  courierId: string;
  districtKeys: string[];
  agencyKey: string;
  agencyName: string;
  action: ExceptionAction;
  amount: string;
}

export interface RuleDraft {
  /** "" = por coordinar (sin modo). */
  mode: ChargeMode | "";
  fixed: string;
  lima: string;
  callao: string;
  provincia: string;
  extra: string;
  freeFrom: string;
  courierIds: string[];
  /** zoneId → monto ("" = por coordinar en esa zona). */
  zones: Record<string, string>;
  exceptions: ExceptionDraft[];
  marketplaceMode: MarketplaceMode | "";
  marketplaceCourierId: string;
  marketplacePoint: string;
  /** Clave del distrito del punto ("" = sin elegir). */
  marketplacePointKey: string;
}

export const MODE_OPTIONS: { value: ChargeMode | ""; label: string; hint: string }[] = [
  { value: "FREE", label: "Envío gratis", hint: "No se le cobra el envío al cliente." },
  { value: "FIXED", label: "Tarifa fija", hint: "El mismo monto a cualquier destino." },
  { value: "LIMA_PROV", label: "Lima / Provincia", hint: "Un monto para Lima, otro para Callao y otro para provincia." },
  { value: "ZONES", label: "Por mis zonas", hint: "Un monto por cada zona de envío. Fuera de tus zonas: por coordinar." },
  { value: "COURIER", label: "Igual al courier", hint: "Cobras lo que te cobra el courier elegido, según su ficha." },
  { value: "COURIER_PLUS", label: "Courier + monto", hint: "Lo que te cobra el courier más un monto fijo." },
  { value: "MARKETPLACE", label: "Lo cobra el marketplace", hint: "El marketplace le cobra el envío al cliente; tú no cobras." },
  { value: "CUSTOMER", label: "Cliente paga al recibir", hint: "En agencia, el cliente le paga el envío al courier. A domicilio, el courier se lo cobra con el saldo." },
  { value: "", label: "Por coordinar", hint: "Cada venta pide el monto: no hay un cobro automático." },
];

export const MODE_LABEL = Object.fromEntries(MODE_OPTIONS.map((o) => [o.value, o.label])) as Record<ChargeMode | "", string>;

const text = (amount: number | null | undefined) => (amount == null ? "" : String(amount));
let seq = 0;
export const newUid = () => `exc-${Date.now().toString(36)}-${(seq += 1)}`;

export function emptyException(kind: ExceptionKind): ExceptionDraft {
  return { uid: newUid(), kind, courierId: "", districtKeys: [], agencyKey: "", agencyName: "", action: "CHARGE", amount: "" };
}

/** «Gratis desde» no aplica a «Envío gratis», «Lo cobra el marketplace» ni «Cliente paga al recibir» (el campo no se muestra). */
export const usesFreeFrom = (mode: RuleDraft["mode"]) => mode !== "FREE" && mode !== "MARKETPLACE" && mode !== "CUSTOMER";

/** `offered`: ids de los couriers que se pueden ofrecer; los habilitados que ya no están (inactivos) se sueltan. */
export function draftFromRule(rule: ShippingRule | null, offered?: string[]): RuleDraft {
  return {
    mode: rule?.mode ?? "",
    fixed: text(rule?.fixedAmount),
    lima: text(rule?.limaAmount),
    callao: text(rule?.callaoAmount),
    provincia: text(rule?.provinciaAmount),
    extra: text(rule?.extraAmount),
    freeFrom: text(rule?.freeFrom),
    courierIds: (rule?.courierIds ?? []).filter((id) => !offered || offered.includes(id)),
    zones: Object.fromEntries((rule?.zones ?? []).map((z) => [z.zoneId, text(z.amount)])),
    exceptions: (rule?.exceptions ?? []).map((e) => ({
      uid: newUid(),
      kind: e.kind,
      courierId: e.courierId ?? "",
      districtKeys: e.districtKeys,
      agencyKey: e.agencyKey ?? "",
      agencyName: e.agencyName ?? "",
      action: e.action,
      amount: text(e.amount),
    })),
    marketplaceMode: rule?.marketplaceMode ?? "",
    marketplaceCourierId: rule?.marketplaceCourierId ?? "",
    marketplacePoint: rule?.marketplacePoint ?? "",
    marketplacePointKey: rule?.marketplacePointKey ?? "",
  };
}

/** "8,70" o "8.70" → 8.7; "" → null; algo que no es un monto → NaN. */
export function parseMoney(value: string): number | null {
  const clean = value.trim().replace(",", ".");
  if (!clean) return null;
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(clean)) return Number.NaN;
  return Number(clean);
}

/** Primer problema del borrador (el texto que ve la persona), o null si se puede guardar. */
export function draftError(draft: RuleDraft, zones: ShippingRulesList["zones"] = []): string | null {
  const money: [string, string][] = [];
  if (draft.mode === "FIXED") money.push(["Tarifa fija", draft.fixed]);
  if (draft.mode === "LIMA_PROV") money.push(["Lima", draft.lima], ["Callao", draft.callao], ["Provincia", draft.provincia]);
  if (draft.mode === "ZONES") for (const zone of zones) money.push([zone.name, draft.zones[zone.zoneId] ?? ""]);
  if (draft.mode === "COURIER_PLUS") money.push(["Monto que se suma", draft.extra]);
  if (usesFreeFrom(draft.mode)) money.push(["Gratis desde", draft.freeFrom]);
  draft.exceptions.forEach((e, i) => e.action === "CHARGE" && money.push([`Excepción ${i + 1}`, e.amount]));
  for (const [label, value] of money)
    if (Number.isNaN(parseMoney(value))) return `${label}: escribe un monto en soles (hasta 2 decimales)`;
  if (draft.mode === "FIXED" && parseMoney(draft.fixed) === null) return "Escribe el monto de la tarifa fija";
  if (draft.mode === "COURIER_PLUS" && parseMoney(draft.extra) === null) return "Escribe el monto que se suma a la tarifa del courier";
  if (draft.mode === "MARKETPLACE" && !draft.marketplaceMode) return "Elige cómo llega el paquete al marketplace";
  for (const [i, e] of draft.exceptions.entries()) {
    const where = `Excepción ${i + 1}`;
    if (e.kind === "DISTRICTS" && !e.districtKeys.length) return `${where}: elige al menos un distrito`;
    if (e.kind === "AGENCY" && !e.agencyKey && !e.agencyName.trim()) return `${where}: elige la agencia`;
    if (e.action === "CHARGE" && parseMoney(e.amount) === null) return `${where}: escribe el monto o elige «No envío»`;
  }
  return null;
}

/** El cuerpo para ms-courier. Solo manda los montos del modo elegido (los demás quedan vacíos). */
export function draftToInput(draft: RuleDraft): ShippingRuleInput {
  const mode = draft.mode || null;
  const only = (modes: (ChargeMode | null)[], value: string) => (modes.includes(mode) ? parseMoney(value) : null);
  return {
    mode,
    fixedAmount: only(["FIXED"], draft.fixed),
    limaAmount: only(["LIMA_PROV"], draft.lima),
    callaoAmount: only(["LIMA_PROV"], draft.callao),
    provinciaAmount: only(["LIMA_PROV"], draft.provincia),
    extraAmount: only(["COURIER_PLUS"], draft.extra),
    freeFrom: usesFreeFrom(draft.mode) ? parseMoney(draft.freeFrom) : null,
    courierIds: draft.courierIds,
    zones:
      mode === "ZONES"
        ? Object.entries(draft.zones)
            .filter(([, amount]) => amount.trim() !== "")
            .map(([zoneId, amount]) => ({ zoneId, amount: parseMoney(amount) }))
        : [],
    exceptions: draft.exceptions.map(
      (e): RuleException => ({
        kind: e.kind,
        courierId: e.courierId || null,
        districtKeys: e.kind === "DISTRICTS" ? e.districtKeys : [],
        agencyKey: e.kind === "AGENCY" ? e.agencyKey || null : null,
        agencyName: e.kind === "AGENCY" ? e.agencyName.trim() || null : null,
        action: e.action,
        amount: e.action === "CHARGE" ? parseMoney(e.amount) : null,
      }),
    ),
    marketplaceMode: mode === "MARKETPLACE" ? draft.marketplaceMode || null : null,
    marketplaceCourierId: mode === "MARKETPLACE" ? draft.marketplaceCourierId || null : null,
    marketplacePoint: mode === "MARKETPLACE" ? draft.marketplacePoint.trim() || null : null,
    marketplacePointKey: mode === "MARKETPLACE" && draft.marketplaceMode === "DROP_OFF" ? draft.marketplacePointKey || null : null,
  };
}

export const soles = (amount: number) => `S/ ${amount.toFixed(2)}`;
const orCoordinate = (amount: number | null) => (amount == null ? "por coordinar" : amount === 0 ? "gratis" : soles(amount));

/** Lo que cobra una regla, en una línea («Lima S/ 10.00 · Provincia S/ 15.00 · gratis desde S/ 150.00 · 2 excepciones»). */
export function ruleSummary(rule: ShippingRule | null): string {
  if (!rule) return "Sin regla: por coordinar";
  const parts: string[] = [];
  switch (rule.mode) {
    case null:
      parts.push("Por coordinar");
      break;
    case "FREE":
      parts.push("Envío gratis");
      break;
    case "FIXED":
      parts.push(`Tarifa fija ${soles(rule.fixedAmount ?? 0)}`);
      break;
    case "LIMA_PROV":
      parts.push(
        `Lima ${orCoordinate(rule.limaAmount)}`,
        `Callao ${rule.callaoAmount == null ? "igual que Lima" : orCoordinate(rule.callaoAmount)}`,
        `Provincia ${orCoordinate(rule.provinciaAmount)}`,
      );
      break;
    case "ZONES":
      parts.push(
        rule.zones.length
          ? rule.zones.map((z) => `${z.zoneName} ${orCoordinate(z.amount)}`).join(" · ")
          : "Por mis zonas (sin montos)",
      );
      break;
    case "COURIER":
      parts.push("Igual al courier");
      break;
    case "COURIER_PLUS":
      parts.push(`Courier + ${soles(rule.extraAmount ?? 0)}`);
      break;
    case "MARKETPLACE":
      parts.push("Lo cobra el marketplace");
      break;
    case "CUSTOMER":
      parts.push("Cliente paga al recibir");
      break;
  }
  if (rule.freeFrom != null && usesFreeFrom(rule.mode ?? "")) parts.push(`gratis desde ${soles(rule.freeFrom)}`);
  if (rule.exceptions.length) parts.push(rule.exceptions.length === 1 ? "1 excepción" : `${rule.exceptions.length} excepciones`);
  return parts.join(" · ");
}

/** «Miraflores, San Isidro y 3 más». */
export function districtsLabel(keys: string[]): string {
  const names = keys.map((key) => findDistrict(key)?.district ?? key);
  if (names.length <= 2) return names.join(" y ");
  return `${names.slice(0, 2).join(", ")} y ${names.length - 2} más`;
}

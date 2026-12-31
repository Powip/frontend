// FEAT-37 tanda 2 — texto de cada acción del historial del superadmin. El detalle lo arma ms-subscription
// (`AdminActionsServiceImpl`); si falta algo, el texto se arma con lo que haya.
import { formatSoles, formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { MEDIOS } from "./acciones";
import { CANAL_OFERTA } from "./addons";
import { diaCorto, monthLabel } from "./fechas";
import type { AdminAction } from "./types";

type Detalle = Record<string, unknown>;

const objeto = (valor: unknown): Detalle => (valor && typeof valor === "object" ? (valor as Detalle) : {});
const texto = (valor: unknown): string | null => (typeof valor === "string" && valor.trim() ? valor : null);
const numero = (valor: unknown): number | null => (typeof valor === "number" && Number.isFinite(valor) ? valor : null);
const soles = (n: number) => (Number.isInteger(n) ? formatSoles(n) : formatSolesDecimales(n));
/** Etiquetas de los canales de adquisición: las mismas del backend (`AcquisitionChannel`); el historial no recibe la lista. */
const CANALES: Record<string, string> = {
  META_ADS: "Meta Ads",
  GOOGLE_LANDING: "Google / Landing",
  WHATSAPP_DIRECT: "WhatsApp directo",
  REFERRAL_PARTNER: "Referido / Partner",
  GOOGLE_FORM: "Google Form",
  OTHER: "Otro",
};
const medio = (valor: unknown) => MEDIOS.find((m) => m.value === valor)?.label ?? texto(valor);

function pago(d: Detalle): string {
  const p = objeto(d.payment);
  const monto = numero(p.amount);
  // T5-3 (D5-22): un pago extra (concepto PRORATION) no renueva.
  const extra = p.kind === "EXTRA";
  if (monto === null) return extra ? "Registró un pago extra" : "Registró un pago";
  const como = medio(p.method);
  const base = `Registró un pago${extra ? " extra" : ""} de ${soles(monto)}${como ? ` (${como})` : ""}`;
  if (extra) return base;
  const fin = texto(objeto(d.after).endDate);
  return p.renew === true && fin ? `${base} y renovó hasta el ${diaCorto(fin)}` : base;
}

/** E3: el add-on que Flow suma o saca de su factura lleva `flow: true` en el detalle. */
const PAGO_EN_FLOW = " (pago en Flow)";
const enFlow = (d: Detalle): string => (d.flow === true ? PAGO_EN_FLOW : "");

function addOnAgregado(d: Detalle): string {
  const nombre = texto(d.name) ?? texto(d.code) ?? "un add-on";
  const despues = objeto(d.after);
  if (despues.courtesy === true) {
    const hasta = texto(despues.endDate);
    return `Agregó ${nombre} de cortesía${hasta ? ` hasta el ${diaCorto(hasta)}` : ""}`;
  }
  const monto = numero(despues.amount);
  return `${monto !== null && monto > 0 ? `Agregó ${nombre} (${soles(monto)})` : `Agregó ${nombre}`}${enFlow(d)}`;
}

function ofertaDeAddOn(d: Detalle): string {
  const nombre = texto(d.addOnName) ?? texto(d.addOnCode) ?? "un add-on";
  const canal = texto(d.channel);
  return canal
    ? `Ofreció ${nombre} por ${CANAL_OFERTA[canal as keyof typeof CANAL_OFERTA] ?? canal}`
    : `Ofreció ${nombre}`;
}

/** Alta del cliente (E2): la suscripción manual que creó el panel, de pago o de cortesía. */
function suscripcionManual(d: Detalle): string {
  const base = "Creó la suscripción manual";
  const fin = texto(d.endDate);
  const hasta = fin ? ` hasta el ${diaCorto(fin)}` : "";
  // El pago y la cortesía son excluyentes: la cortesía lleva `courtesy` y ningún `payment`.
  if (d.courtesy && typeof d.courtesy === "object") return `${base} de cortesía${hasta}`;
  const plan = texto(d.plan);
  return `${base}${plan ? ` de ${plan}` : ""}${hasta}`;
}

/** `1 RUC extra deja de renovarse` / `N RUC extra dejan de renovarse`. */
const rucsQueDejanDeRenovarse = (n: number) => (n === 1 ? "1 RUC extra deja de renovarse" : `${n} RUC extra dejan de renovarse`);
const rucsQueNoVuelven = (n: number) => (n === 1 ? "1 RUC extra no vuelve" : `${n} RUC extra no vuelven`);
const entreParentesis = (partes: string[]) => (partes.length > 0 ? ` (${partes.join("; ")})` : "");
const cuantos = (valor: unknown): number => (Array.isArray(valor) ? valor.length : 0);

/** Cambio de plan (E3): el caso lo dice `kind`, que viene de la misma cuenta del preview. */
function cambioDePlan(d: Detalle): string {
  const desde = texto(d.from);
  const hacia = texto(d.to);
  const base = hacia ? `Cambió el plan${desde ? ` de ${desde}` : ""} a ${hacia}` : "Cambió el plan";
  const fecha = texto(d.effectiveOn);
  const hoy = numero(d.chargeToday);
  const partes: string[] = [];
  if (d.kind === "UP" && hoy !== null && hoy > 0) partes.push(`Flow cobró ${soles(hoy)} hoy`);
  if (d.kind === "DOWN" && fecha) partes.push(`rige desde el ${diaCorto(fecha)}`);
  if (d.kind === "SCHEDULED" && fecha) partes.push(`primer cobro el ${diaCorto(fecha)}`);
  if (d.alreadyInFlow === true) partes.push("ya estaba aplicado en Flow");
  const p = objeto(d.payment);
  const monto = numero(p.amount);
  const como = medio(p.method);
  const diferencia = monto !== null ? ` y registró una diferencia de ${soles(monto)}${como ? ` (${como})` : ""}` : "";
  // Una manual con diferencia lleva el medio entre paréntesis: lo de Flow, si hubiera, va después.
  return `${base}${diferencia}${entreParentesis(partes)}`;
}

function bajadaDeshecha(d: Detalle): string {
  const bajada = texto(d.undone);
  if (!bajada) return "Deshizo el cambio de plan programado";
  const sigue = texto(d.plan);
  return `Deshizo la bajada de plan a ${bajada}${sigue ? `: sigue con ${sigue}` : ""}`;
}

function bajaProgramada(d: Detalle): string {
  if (d.kind === "NOW") return "Dio de baja ya mismo: no le quedaban días pagados";
  const fin = texto(d.endDate);
  const base = fin ? `Programó la baja: sigue con acceso hasta el ${diaCorto(fin)}` : "Programó la baja";
  const rucs = cuantos(d.extraRucs);
  const flow = cuantos(d.scheduledCanceled);
  return `${base}${entreParentesis([
    ...(rucs > 0 ? [rucsQueDejanDeRenovarse(rucs)] : []),
    ...(flow > 0 ? [flow === 1 ? "se canceló la Flow programada" : `se cancelaron ${flow} Flow programadas`] : []),
  ])}`;
}

function bajaDeshecha(d: Detalle): string {
  const rucs = numero(d.rucsNotRestored) ?? 0;
  const flow = cuantos(d.scheduledFlowsNotRestored);
  return `Deshizo la baja${entreParentesis([
    ...(rucs > 0 ? [rucsQueNoVuelven(rucs)] : []),
    ...(flow > 0 ? [flow === 1 ? "la Flow programada no vuelve" : `${flow} Flow programadas no vuelven`] : []),
  ])}`;
}

/** «No cobrar el próximo mes» (29-dic-2026): el detalle trae plan, chargeDate y amount. */
function cobroSaltado(d: Detalle): string {
  const dia = texto(d.chargeDate);
  const monto = numero(d.amount);
  const plan = texto(d.plan);
  return `No cobrar${dia ? ` el ${diaCorto(dia, true)}` : " el próximo mes"}${monto && monto > 0 ? ` (${soles(monto)})` : ""}${plan ? ` · ${plan}` : ""}`;
}

function cobroSaltadoDeshecho(d: Detalle): string {
  const dia = texto(d.chargeDate);
  return `Deshizo «no cobrar»${dia ? ` del ${diaCorto(dia, true)}` : ""}: Flow cobra normal`;
}

function corteInmediato(d: Detalle): string {
  const perdidos = numero(d.lostDays);
  if (perdidos === null || perdidos <= 0) return "Cortó el acceso ahora";
  return `Cortó el acceso ahora (perdió ${perdidos === 1 ? "1 día pagado" : `${perdidos} días pagados`})`;
}

/** Activación (T5-3): `{before, after}` con `{userId, name}`; `after.userId` null = se quitó. */
function responsableDeActivacion(d: Detalle): string {
  const despues = objeto(d.after);
  if (!texto(despues.userId)) return "Quitó al responsable de la activación";
  const nombre = texto(despues.name);
  return nombre ? `Responsable de la activación: ${nombre}` : "Cambió el responsable de la activación";
}

function capacitacionMarcada(d: Detalle): string {
  const fecha = texto(objeto(d.after).date);
  return fecha ? `Marcó la capacitación del ${diaCorto(fecha)}` : "Marcó la capacitación";
}

function activacionCerrada(d: Detalle): string {
  const dias = numero(d.days);
  if (dias === null) return "Activó al cliente";
  return `Activó al cliente (${dias === 1 ? "1 día" : `${dias} días`} en activación)`;
}

/** Nombre de cada campo del perfil en el detalle de `USER_PROFILE_UPDATED` (ms-auth guarda solo los nombres, nunca los valores). */
const CAMPOS_DE_PERFIL: Record<string, string> = {
  name: "nombre",
  surname: "apellido",
  phoneNumber: "teléfono",
  identityDocument: "documento",
  address: "dirección",
  district: "distrito",
};

/** « de Ana Pérez»: de quién es la cuenta, cuando no es la del dueño de la ficha. Sin nombre, nada. */
const deLaCuenta = (cuenta: string | null | undefined): string => (cuenta?.trim() ? ` de ${cuenta.trim()}` : "");

/**
 * Usuarios (T3-4): `{from, to, ownerChanged}`. Un `ownerChanged` que no es el booleano `true` no se afirma. Con el nombre de
 * la cuenta el cambio va después de dos puntos para no leerse como «rol de Ana de VENTAS»: «Cambió el rol de Ana: de VENTAS
 * a COURIER».
 */
function rolCambiado(d: Detalle, cuenta?: string | null): string {
  const desde = texto(d.from);
  const hacia = texto(d.to);
  const nombre = cuenta?.trim();
  const base = nombre
    ? `Cambió el rol de ${nombre}${desde || hacia ? `: ${[desde && `de ${desde}`, hacia && `a ${hacia}`].filter(Boolean).join(" ")}` : ""}`
    : `Cambió el rol${desde ? ` de ${desde}` : ""}${hacia ? ` a ${hacia}` : ""}`;
  return d.ownerChanged === true ? `${base} (cambió quién administra la empresa)` : base;
}

/** Usuarios (T3-4): `{sentTo}` ya enmascarado por ms-auth. */
function linkDeContrasena(d: Detalle, cuenta?: string | null): string {
  const base = `Mandó el link para cambiar la contraseña${deLaCuenta(cuenta)}`;
  const a = texto(d.sentTo);
  return a ? `${base} a ${a}` : base;
}

/** Usuarios (T3-4): `{fields: [...]}`. Un campo que este front no conoce se muestra tal cual. */
function perfilEditado(d: Detalle, cuenta?: string | null): string {
  const base = `Editó el perfil${deLaCuenta(cuenta)}`;
  const campos = Array.isArray(d.fields) ? d.fields.map(texto).filter((c): c is string => c !== null) : [];
  return campos.length > 0 ? `${base} (${campos.map((c) => CAMPOS_DE_PERFIL[c] ?? c).join(", ")})` : base;
}

/**
 * `cuenta` es el nombre de la persona sobre la que se hizo una acción de Usuarios (T3-4), para cuando no es la del dueño
 * de la ficha: «Desactivó la cuenta de Ana Pérez». Quien llama lo pasa solo si sabe el nombre; sin él el texto es el de
 * siempre. Las demás acciones lo ignoran.
 */
export function textoAccion(a: AdminAction, cuenta?: string | null): string {
  const d = objeto(a.detail);
  switch (a.action) {
    case "PAYMENT_REGISTERED":
      return pago(d);
    case "SUBSCRIPTION_EXTENDED": {
      const fin = texto(objeto(d.after).endDate);
      return fin ? `Extendió hasta el ${diaCorto(fin)}` : "Extendió la suscripción";
    }
    case "ADDON_ADDED":
      return addOnAgregado(d);
    case "ADDON_REMOVED":
      return `Quitó ${texto(d.name) ?? texto(d.code) ?? "un add-on"}${enFlow(d)}`;
    case "EXEMPTION_SET": {
      const hasta = texto(objeto(d.after).until);
      return hasta ? `Eximió hasta el ${diaCorto(hasta)}` : "Eximió sin fecha";
    }
    case "EXEMPTION_LIFTED":
      return "Quitó la exención";
    case "SUSPENSION_SET":
      return "Suspendió";
    case "SUSPENSION_LIFTED":
      return "Levantó la suspensión";
    case "SET_ACQUISITION_CHANNEL": {
      const canal = texto(objeto(d.after).channel);
      return canal ? `Canal de adquisición: ${CANALES[canal] ?? canal}` : "Canal de adquisición";
    }
    case "OFFER_ADDON":
      return ofertaDeAddOn(d);
    case "OWNER_CREATED":
      return "Dio de alta la cuenta";
    case "OWNER_PROMOTED":
      return "Pasó la cuenta a dueño";
    case "INVITE_SENT":
      return "Mandó el link para crear la contraseña";
    case "MANUAL_SUBSCRIPTION_CREATED":
      return suscripcionManual(d);
    case "PLAN_CHANGED":
      return cambioDePlan(d);
    case "PLAN_CHANGE_UNDONE":
      return bajadaDeshecha(d);
    case "CANCEL_SCHEDULED":
      return bajaProgramada(d);
    case "CANCEL_UNDONE":
      return bajaDeshecha(d);
    case "CANCELED_NOW":
      return corteInmediato(d);
    case "CHARGE_SKIPPED":
      return cobroSaltado(d);
    case "CHARGE_SKIP_UNDONE":
      return cobroSaltadoDeshecho(d);
    case "USER_DEACTIVATED":
      return `Desactivó la cuenta${deLaCuenta(cuenta)}`;
    case "USER_REACTIVATED":
      return `Reactivó la cuenta${deLaCuenta(cuenta)}`;
    case "USER_ROLE_CHANGED":
      return rolCambiado(d, cuenta);
    case "PASSWORD_LINK_SENT":
      return linkDeContrasena(d, cuenta);
    case "USER_PROFILE_UPDATED":
      return perfilEditado(d, cuenta);
    case "ONBOARDING_RESPONSIBLE_SET":
      return responsableDeActivacion(d);
    case "ONBOARDING_TRAINING_DONE":
      return capacitacionMarcada(d);
    case "ONBOARDING_TRAINING_UNDONE":
      return "Desmarcó la capacitación";
    case "ONBOARDING_INTEGRATION_WAIVED":
      return "Marcó que no necesita integración";
    case "ONBOARDING_INTEGRATION_UNWAIVED":
      return "Quitó «no necesita integración»";
    case "ONBOARDING_ACTIVATED":
      return activacionCerrada(d);
    case "ONBOARDING_DISCARDED":
      return "Descartó la activación";
    case "SET_UNIT_ECONOMICS_INPUTS": {
      const mes = texto(d.month);
      return mes ? `Cambió los supuestos de ${monthLabel(mes)}` : "Cambió los supuestos";
    }
    default:
      return a.action;
  }
}

/** Grupos del filtro «Acción» de la sección Historial. */
export const TIPOS_ACCION: { id: string; label: string; acciones: string[] }[] = [
  { id: "pagos", label: "Pagos", acciones: ["PAYMENT_REGISTERED"] },
  { id: "extensiones", label: "Extensiones", acciones: ["SUBSCRIPTION_EXTENDED"] },
  { id: "planes", label: "Cambios de plan", acciones: ["PLAN_CHANGED", "PLAN_CHANGE_UNDONE"] },
  { id: "bajas", label: "Bajas", acciones: ["CANCEL_SCHEDULED", "CANCEL_UNDONE", "CANCELED_NOW"] },
  { id: "no-cobrar", label: "No cobrar", acciones: ["CHARGE_SKIPPED", "CHARGE_SKIP_UNDONE"] },
  { id: "addons", label: "Add-ons", acciones: ["ADDON_ADDED", "ADDON_REMOVED"] },
  { id: "exenciones", label: "Exenciones", acciones: ["EXEMPTION_SET", "EXEMPTION_LIFTED"] },
  { id: "suspensiones", label: "Suspensiones", acciones: ["SUSPENSION_SET", "SUSPENSION_LIFTED"] },
  { id: "unit-economics", label: "Unit Economics", acciones: ["SET_UNIT_ECONOMICS_INPUTS", "SET_ACQUISITION_CHANNEL"] },
  { id: "ofertas", label: "Ofertas", acciones: ["OFFER_ADDON"] },
  { id: "altas", label: "Altas", acciones: ["OWNER_CREATED", "OWNER_PROMOTED", "INVITE_SENT", "MANUAL_SUBSCRIPTION_CREATED"] },
  {
    id: "activacion",
    label: "Activación",
    acciones: [
      "ONBOARDING_RESPONSIBLE_SET",
      "ONBOARDING_TRAINING_DONE",
      "ONBOARDING_TRAINING_UNDONE",
      "ONBOARDING_INTEGRATION_WAIVED",
      "ONBOARDING_INTEGRATION_UNWAIVED",
      "ONBOARDING_ACTIVATED",
      "ONBOARDING_DISCARDED",
    ],
  },
  {
    id: "usuarios",
    label: "Usuarios",
    acciones: ["USER_DEACTIVATED", "USER_REACTIVATED", "USER_ROLE_CHANGED", "PASSWORD_LINK_SENT", "USER_PROFILE_UPDATED"],
  },
];

/**
 * El nombre de la cuenta que se suma al texto de una acción de Usuarios (T3-4): solo para una fila de ms-auth cuyo destino
 * NO es el dueño de la empresa (las del dueño ya se leen en su ficha y en su fila). `nombreDe` devuelve el nombre de un
 * usuario o nada si no se lo conoce: sin nombre, null, y el texto queda como siempre.
 */
export function cuentaDeLaAccion(
  a: AdminAction,
  duenoId: string | null | undefined,
  nombreDe: (userId: string) => string | null | undefined,
): string | null {
  if (a.source !== "usuarios" || !a.targetUserId || a.targetUserId === duenoId) return null;
  return nombreDe(a.targetUserId)?.trim() || null;
}

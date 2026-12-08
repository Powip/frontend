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
  if (monto === null) return "Registró un pago";
  const como = medio(p.method);
  const base = `Registró un pago de ${soles(monto)}${como ? ` (${como})` : ""}`;
  const fin = texto(objeto(d.after).endDate);
  return p.renew === true && fin ? `${base} y renovó hasta el ${diaCorto(fin)}` : base;
}

function addOnAgregado(d: Detalle): string {
  const nombre = texto(d.name) ?? texto(d.code) ?? "un add-on";
  const despues = objeto(d.after);
  if (despues.courtesy === true) {
    const hasta = texto(despues.endDate);
    return `Agregó ${nombre} de cortesía${hasta ? ` hasta el ${diaCorto(hasta)}` : ""}`;
  }
  const monto = numero(despues.amount);
  return monto !== null && monto > 0 ? `Agregó ${nombre} (${soles(monto)})` : `Agregó ${nombre}`;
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

export function textoAccion(a: AdminAction): string {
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
      return `Quitó ${texto(d.name) ?? texto(d.code) ?? "un add-on"}`;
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
  { id: "addons", label: "Add-ons", acciones: ["ADDON_ADDED", "ADDON_REMOVED"] },
  { id: "exenciones", label: "Exenciones", acciones: ["EXEMPTION_SET", "EXEMPTION_LIFTED"] },
  { id: "suspensiones", label: "Suspensiones", acciones: ["SUSPENSION_SET", "SUSPENSION_LIFTED"] },
  { id: "unit-economics", label: "Unit Economics", acciones: ["SET_UNIT_ECONOMICS_INPUTS", "SET_ACQUISITION_CHANNEL"] },
  { id: "ofertas", label: "Ofertas", acciones: ["OFFER_ADDON"] },
  { id: "altas", label: "Altas", acciones: ["OWNER_CREATED", "OWNER_PROMOTED", "INVITE_SENT", "MANUAL_SUBSCRIPTION_CREATED"] },
];

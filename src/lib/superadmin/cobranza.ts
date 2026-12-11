import { toWhatsAppDigits } from "@/lib/phone";
import { MEDIOS } from "./acciones";
import { gatewayLabel } from "./model";
import type { AvisoCobro, AvisosDeHoy, CanalAviso, EnvioAviso, EstadoAviso, EstadoFactura, FacturaSaas } from "./types";

// FEAT-37 T5-5 — facturas SaaS y recordatorios de cobro: textos y tonos de lo que llega calculado de ms-subscription. El
// navegador no calcula estados, montos ni fechas: el estado de la factura (VENCIDA incluida) y los textos de cada aviso
// vienen hechos. Lo único que se arma acá es el enlace de WhatsApp, con el texto fijo que manda el backend.

type Tono = "ok" | "warn" | "bad" | "info" | "neutro";

/** Apagadas: el backend responde sin filas y con los totales en 0 (`enabled: false`). */
export const TEXTO_APAGADAS = "Facturas apagadas (SAAS_INVOICES_ENABLED)";

/** Lo que aclara el número `PW-…` en cada lugar donde se muestra. */
export const ACLARACION_NUMERO = "Número interno, no es el comprobante SUNAT";

/** La misma aclaración dentro de una oración. */
export const ACLARACION_EN_FRASE = "número interno, no es el comprobante SUNAT";

export const ESTADO_FACTURA: Record<EstadoFactura, { texto: string; tono: Tono }> = {
  PENDING: { texto: "Pendiente", tono: "warn" },
  OVERDUE: { texto: "Vencida", tono: "bad" },
  PAID: { texto: "Pagada", tono: "ok" },
  VOID: { texto: "Anulada", tono: "neutro" },
};

/** El estado derivado tal como lo manda el backend (`state` y `stateText`), con su color. */
export function estadoFactura(f: Pick<FacturaSaas, "state" | "stateText">): { texto: string; tono: Tono } {
  const conocido = ESTADO_FACTURA[f.state as EstadoFactura];
  return { texto: f.stateText || conocido?.texto || f.state, tono: conocido?.tono ?? "neutro" };
}

export const CONCEPTO_FACTURA: Record<string, string> = { PLAN: "Plan", PRORATION: "Diferencia", RUC_EXTRA: "RUC extra" };

export const conceptoFactura = (kind: string): string => CONCEPTO_FACTURA[kind] ?? kind;

/** El medio: el de un pago manual (Yape, transferencia…) o, si no hay, la pasarela (Flow). */
export function medioFactura(f: Pick<FacturaSaas, "method" | "gateway">): string {
  if (f.method) return MEDIOS.find((m) => m.value === f.method)?.label ?? f.method;
  return f.gateway ? gatewayLabel(f.gateway) : "—";
}

/** Sin emitir: el backend deja `sunat_status` vacío o NOT_SENT mientras no haya emisión (T5-5b sale apagada). */
const SIN_EMITIR = new Set(["", "NOT_SENT"]);

const ESTADO_SUNAT: Record<string, string> = {
  DRY_RUN: "sin emitir (prueba)",
  MISSING_DATA: "sin emitir: faltan datos",
  SENT: "enviada",
  ACCEPTED: "aceptada",
  REJECTED: "rechazada",
};

/** El estado SUNAT de la factura: «sin emitir» mientras `sunatStatus` sea NOT_SENT o venga vacío. */
export function textoSunat(f: Pick<FacturaSaas, "sunatStatus" | "sunatSeries" | "sunatNumber">): string {
  const estado = (f.sunatStatus ?? "").trim();
  if (SIN_EMITIR.has(estado)) return "sin emitir";
  const texto = ESTADO_SUNAT[estado] ?? estado;
  return f.sunatSeries && f.sunatNumber ? `${texto} · ${f.sunatSeries}-${f.sunatNumber}` : texto;
}

/** Ya salió a SUNAT (o está saliendo): no se anula desde el panel (el backend da 409 SUNAT_ISSUED). */
const EMITIDA = new Set(["SENT", "ACCEPTED"]);

/** «Anular» se ofrece en una pendiente o vencida que no salió a SUNAT. El backend tiene la última palabra (409). */
export function sePuedeAnular(f: Pick<FacturaSaas, "status" | "sunatStatus">): boolean {
  return f.status === "PENDING" && !EMITIDA.has((f.sunatStatus ?? "").trim());
}

// ---------------------------------------------------------------------------------------------------------------
// Recordatorios de cobro
// ---------------------------------------------------------------------------------------------------------------

export const ESTADO_AVISO: Record<EstadoAviso, { texto: string; tono: Tono }> = {
  PENDING: { texto: "Pendiente", tono: "warn" },
  SENT: { texto: "Enviado por correo", tono: "ok" },
  FAILED: { texto: "Falló el correo", tono: "bad" },
  SKIPPED: { texto: "No corresponde", tono: "neutro" },
  MARKED: { texto: "Avisado a mano", tono: "info" },
};

/** El estado del aviso con su texto del backend (`statusText`) y su color. */
export function estadoAviso(a: Pick<AvisoCobro, "status" | "statusText">): { texto: string; tono: Tono } {
  const conocido = ESTADO_AVISO[a.status as EstadoAviso];
  return { texto: a.statusText || conocido?.texto || a.status, tono: conocido?.tono ?? "neutro" };
}

export const ENVIO_AVISO: Record<EnvioAviso, string> = {
  EMAIL_AUTO: "Correo automático",
  EMAIL_DRY_RUN: "Correo en prueba (no sale)",
  MANUAL_ONLY: "Solo a mano",
};

export const textoEnvio = (delivery: string): string => ENVIO_AVISO[delivery as EnvioAviso] ?? delivery;

export const CANALES_AVISO: { value: CanalAviso; label: string }[] = [
  { value: "WHATSAPP", label: "WhatsApp" },
  { value: "PHONE", label: "Llamada" },
  { value: "OTHER", label: "Otro" },
];

export const textoCanal = (canal: string): string => CANALES_AVISO.find((c) => c.value === canal)?.label ?? canal;

/** El código que deja ms-auth cuando falta `BILLING_REMINDER_CONTACT`: el aviso queda PENDING sin gastar intentos. */
export const SIN_CONTACTO = "BILLING_CONTACT_NOT_CONFIGURED";

const ERROR_AVISO: Record<string, string> = {
  [SIN_CONTACTO]: "falta el contacto de pago en ms-auth",
  BILLING_EMAILS_DISABLED: "correos apagados en ms-auth",
  AUTH_UNAVAILABLE: "ms-auth no respondió",
  SOURCES_UNAVAILABLE: "no se pudo leer las empresas",
  NO_AMOUNT: "sin monto",
  EMAIL_FAILED: "no salió el correo",
};

/** El último error del aviso en castellano (o el código, si es otro). */
export const textoErrorAviso = (codigo: string): string => ERROR_AVISO[codigo] ?? codigo;

/** Falta configurar el contacto de pago: lo dice `contactConfigured` (si viene) o un aviso que quedó esperando por eso. */
export function faltaContacto(hoy: Pick<AvisosDeHoy, "contactConfigured" | "data">): boolean {
  return hoy.contactConfigured === false || hoy.data.some((a) => a.lastError === SIN_CONTACTO);
}

const normalizarModo = (modo: string) => modo.toUpperCase().replace("-", "_");

/** El modo en pocas palabras (la ficha no trae el piloto: cada aviso dice cómo sale). */
export function modoCorto(modo: string): string {
  const m = normalizarModo(modo);
  if (m === "ON") return "correos prendidos";
  if (m === "DRY_RUN") return "correos en prueba (no sale ninguno)";
  return "correos apagados";
}

/** Cómo salen los avisos hoy, según `BILLING_REMINDERS_MODE` y el piloto. */
export function textoModo(hoy: Pick<AvisosDeHoy, "mode" | "pilot">): { texto: string; manual: boolean } {
  const modo = normalizarModo(hoy.mode);
  if (modo === "ON") {
    if (hoy.pilot.all) return { texto: "Correos prendidos para todas las empresas.", manual: false };
    if (hoy.pilot.companies > 0) {
      const n = hoy.pilot.companies;
      return { texto: `Correos prendidos solo para ${n === 1 ? "1 empresa" : `${n} empresas`} del piloto: al resto se avisa a mano.`, manual: false };
    }
    return { texto: "Correos prendidos, pero el piloto está vacío: la lista sirve para avisar a mano.", manual: true };
  }
  if (modo === "DRY_RUN") {
    return { texto: "Correos en prueba (dry-run): no sale ninguno, solo se anotan. La lista sirve para avisar a mano.", manual: true };
  }
  return { texto: "Correos apagados: la lista sirve para avisar a mano.", manual: true };
}

/**
 * El enlace «Abrir WhatsApp»: solo si la cuenta del dueño tiene teléfono. El número va solo con dígitos (el que manda el
 * backend o, si no vino, el del teléfono con el mismo criterio: ≤ 9 dígitos = Perú, +51). El texto es el fijo del backend,
 * sin datos de pago. null = no se ofrece.
 */
export function enlaceWhatsApp(a: Pick<AvisoCobro, "phone" | "whatsappDigits" | "whatsappText">): string | null {
  if (!a.phone?.trim()) return null;
  const digitos = (a.whatsappDigits ?? toWhatsAppDigits(a.phone)).replace(/\D/g, "");
  if (!digitos) return null;
  const texto = a.whatsappText?.trim();
  return texto ? `https://wa.me/${digitos}?text=${encodeURIComponent(texto)}` : `https://wa.me/${digitos}`;
}

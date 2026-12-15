import { toWhatsAppDigits } from "@/lib/phone";
import { MEDIOS } from "./acciones";
import { gatewayLabel } from "./model";
import type { AvisoCobro, AvisosDeHoy, CanalAviso, EnvioAviso, EstadoAviso, EstadoFactura, FacturaSaas, ModoSunat } from "./types";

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

const estadoSunatDe = (f: Pick<FacturaSaas, "sunatStatus">) => (f.sunatStatus ?? "").trim();

const ESTADO_SUNAT: Record<string, { texto: string; tono: Tono }> = {
  DRY_RUN: { texto: "sin emitir (prueba)", tono: "neutro" },
  MISSING_DATA: { texto: "faltan datos", tono: "warn" },
  SENT: { texto: "enviada, espera a SUNAT", tono: "info" },
  ACCEPTED: { texto: "aceptada", tono: "ok" },
  REJECTED: { texto: "rechazada", tono: "bad" },
};

/** Los motivos que deja el emisor en `sunatError` (`CÓDIGO: texto`), en corto. Otro código: el texto del backend. */
const MOTIVO_SUNAT: Record<string, string> = {
  SIN_EMPRESA: "el dueño no tiene empresa",
  FALTA_NOMBRE: "la empresa no tiene nombre",
  FALTA_DIRECCION: "falta la dirección fiscal",
  DOCUMENTO_INVALIDO: "el RUC o DNI no es válido",
  BOLETA_700_SIN_DOCUMENTO: "una boleta de S/ 700 o más necesita DNI o RUC",
  MONEDA_NO_SOPORTADA: "solo se emite en soles",
  SIN_MONTO: "la factura no tiene monto",
  EMPRESA_NO_DISPONIBLE: "ms-company no respondió",
  SERIE_NO_CONFIGURADA: "falta la serie SUNAT",
  SIN_INTENTOS: "se agotaron los intentos",
  SUNAT_REJECTED: "SUNAT rechazó el comprobante",
  SUNAT_RETRY_EXCEEDED: "ms-sunat no pudo enviarlo a SUNAT",
};

/**
 * El motivo de `sunatError` para mostrar: el de un código conocido o el texto del backend (sin el código ni el punto
 * final, porque va dentro de una frase).
 */
export function motivoSunat(error: string | null | undefined): string | null {
  const texto = error?.trim();
  if (!texto) return null;
  const separador = texto.indexOf(":");
  const codigo = separador > 0 ? texto.slice(0, separador).trim() : texto;
  if (MOTIVO_SUNAT[codigo]) return MOTIVO_SUNAT[codigo];
  const motivo = separador > 0 && /^[A-Z0-9_]+$/.test(codigo) ? texto.slice(separador + 1).trim() || codigo : texto;
  return motivo.replace(/\.+$/, "");
}

type FacturaSunat = Pick<FacturaSaas, "sunatStatus" | "sunatSeries" | "sunatNumber" | "sunatError" | "sunatRetryable">;

/**
 * El estado SUNAT de la factura (T5-5b), con su color y, si hay, el detalle: el motivo en MISSING_DATA y REJECTED, y si
 * un rechazo se reintenta solo. «sin emitir» mientras `sunatStatus` sea NOT_SENT o venga vacío.
 */
export function estadoSunat(f: FacturaSunat): { texto: string; tono: Tono; detalle: string | null } {
  const estado = estadoSunatDe(f);
  if (SIN_EMITIR.has(estado)) return { texto: "sin emitir", tono: "neutro", detalle: null };
  const conocido = ESTADO_SUNAT[estado];
  const serie = f.sunatSeries && f.sunatNumber ? ` · ${f.sunatSeries}-${f.sunatNumber}` : "";
  const texto = `${conocido?.texto ?? estado}${serie}`;
  const motivo = motivoSunat(f.sunatError);
  if (estado === "MISSING_DATA") return { texto, tono: "warn", detalle: motivo };
  if (estado === "REJECTED") {
    const reintento = f.sunatRetryable ? "se reintenta sola" : null;
    return { texto, tono: "bad", detalle: [motivo, reintento].filter(Boolean).join(" · ") || null };
  }
  return { texto, tono: conocido?.tono ?? "neutro", detalle: null };
}

/** El estado SUNAT en una línea (texto y detalle). */
export function textoSunat(f: FacturaSunat): string {
  const { texto, detalle } = estadoSunat(f);
  return detalle ? `${texto}: ${detalle}` : texto;
}

/**
 * Lo que no llegó a ms-sunat (vacío, NOT_SENT, DRY_RUN o MISSING_DATA, sin comprobante) se anula. SENT, ACCEPTED,
 * REJECTED (un rechazo pasajero puede tener un comprobante creado) o un estado desconocido, no: es la misma regla del
 * backend (409 SUNAT_ISSUED), que tiene la última palabra.
 */
const ANULABLE = new Set(["", "NOT_SENT", "DRY_RUN", "MISSING_DATA"]);

/** «Anular» se ofrece en una pendiente o vencida que no fue a SUNAT. El backend tiene la última palabra (409). */
export function sePuedeAnular(f: Pick<FacturaSaas, "status" | "sunatStatus" | "sunatDocumentId">): boolean {
  return f.status === "PENDING" && !f.sunatDocumentId?.trim() && ANULABLE.has(estadoSunatDe(f));
}

/** El modo SUNAT de las lecturas. Sin el campo (backend sin T5-5b) u otro valor = off, como el backend. */
export function modoSunat(modo: string | null | undefined): ModoSunat {
  const m = (modo ?? "").trim().toLowerCase().replace("_", "-");
  return m === "on" || m === "dry-run" ? m : "off";
}

/** El modo SUNAT en pocas palabras, para la ficha. null = apagado (no se dice nada). */
export function textoModoSunat(modo: ModoSunat): string | null {
  if (modo === "on") return "Emisión SUNAT prendida.";
  if (modo === "dry-run") return "Emisión SUNAT en prueba (dry-run): se arma el comprobante y no se manda.";
  return null;
}

/** Los estados que se pueden (re)emitir a mano en cada modo (`POST admin/invoices/{id}/emit`). */
const EMITIBLE: Record<ModoSunat, ReadonlySet<string>> = {
  off: new Set(),
  // En prueba, lo que ya fue a ms-sunat no se toca (409 SUNAT_ALREADY_SENT).
  "dry-run": new Set(["", "NOT_SENT", "DRY_RUN", "MISSING_DATA"]),
  // SENT se vuelve a consultar; REJECTED se emite de nuevo con el número siguiente.
  on: new Set(["", "NOT_SENT", "DRY_RUN", "MISSING_DATA", "SENT", "REJECTED"]),
};

/**
 * «Emitir en SUNAT» se ofrece con el modo prendido (on o dry-run) en una factura pagada que no está aceptada. El backend
 * tiene la última palabra (409 SUNAT_MODE_OFF, INVOICE_NOT_PAID, SUNAT_ALREADY_ACCEPTED, SUNAT_ALREADY_SENT…).
 */
export function sePuedeEmitir(f: Pick<FacturaSaas, "status" | "sunatStatus">, modo: ModoSunat): boolean {
  return f.status === "PAID" && EMITIBLE[modo].has(estadoSunatDe(f));
}

/**
 * Cómo quedó la factura después de «Emitir en SUNAT» (respuesta 200). `ok: false` = no se emitió (faltan datos, rechazo o
 * un servicio que no respondió): el diálogo lo muestra como error. Con el mismo requestId el backend no vuelve a llamar.
 */
export function resultadoEmision(f: FacturaSaas): { ok: boolean; texto: string } {
  const estado = estadoSunatDe(f);
  const { texto } = estadoSunat(f);
  const motivo = motivoSunat(f.sunatError);
  if (estado === "ACCEPTED") return { ok: true, texto: `Factura ${f.number}: ${texto}` };
  if (estado === "SENT") return { ok: true, texto: `Factura ${f.number} enviada: falta la respuesta de SUNAT` };
  if (estado === "DRY_RUN") return { ok: true, texto: `Factura ${f.number}: comprobante de prueba armado (no se mandó a SUNAT)` };
  if (estado === "MISSING_DATA") {
    return { ok: false, texto: `No se emitió: faltan datos${motivo ? ` (${motivo})` : ""}. Corregí los datos del cliente y volvé a emitirla.` };
  }
  if (estado === "REJECTED") {
    return f.sunatRetryable
      ? { ok: false, texto: `No se emitió${motivo ? `: ${motivo}` : ""}. Se reintenta sola; también podés volver a emitirla.` }
      : { ok: false, texto: `Quedó rechazada${motivo ? `: ${motivo}` : ""}. Revisá el motivo antes de volver a emitirla.` };
  }
  return { ok: false, texto: `No se emitió${motivo ? `: ${motivo}` : ""}. Probá de nuevo en unos minutos.` };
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

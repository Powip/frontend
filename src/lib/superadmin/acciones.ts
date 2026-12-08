// FEAT-37 tanda 2 — reglas puras de las acciones de cobro del superadmin.
import { addDays, diaCorto } from "./fechas";
import type { LimaDay, ManualPaymentMethod } from "./types";

/** Duración si el backend no la informa (todos los planes manuales de hoy son mensuales). */
export const DURACION_PLAN_DIAS = 30;

/** Texto fijo del diseño (§11) para las acciones sobre clientes manuales. */
export const AVISO_MANUAL =
  "Verá el aviso de pasarse a Flow y se bloquea el día después del vencimiento si no se registra el pago";

/** Hasta 7 enteros y 2 decimales, mayor que cero. */
export function esMontoValido(texto: string): boolean {
  return /^\d{1,7}(\.\d{1,2})?$/.test(texto.trim()) && Number(texto) > 0;
}

export const MEDIOS: { value: ManualPaymentMethod; label: string }[] = [
  { value: "YAPE", label: "Yape" },
  { value: "PLIN", label: "Plin" },
  { value: "TRANSFERENCIA", label: "Transferencia" },
  { value: "EFECTIVO", label: "Efectivo" },
  { value: "OTRO", label: "Otro" },
];

/**
 * Qué período cubre un pago manual. Misma regla que `ManualCoverage` del backend: si llega antes del vencimiento
 * (o ese mismo día) cubre desde el día siguiente al fin; si llega después, desde el día del pago. Último día
 * incluido. Solo sirve para mostrar: el valor que vale es el que devuelve el backend.
 */
export function coberturaManual(
  currentEnd: LimaDay | null,
  paidOn: LimaDay,
  durationDays: number,
): { from: LimaDay; until: LimaDay } {
  const anticipado = currentEnd !== null && currentEnd >= paidOn;
  const inicio = anticipado ? currentEnd : paidOn;
  return { from: anticipado ? addDays(currentEnd, 1) : paidOn, until: addDays(inicio, durationDays) };
}

const MENSAJES: Record<string, string> = {
  CANCELED_USE_ALTA: "Está dada de baja: usá Alta.",
  NOT_MANUAL: "Solo se puede hacer en una suscripción manual.",
  NOT_PAYABLE: "La suscripción todavía no está activada.",
  PAID_ON_OUT_OF_RANGE: "La fecha del pago no puede ser futura ni de hace más de 60 días.",
  END_DATE_OUT_OF_RANGE: "El nuevo fin tiene que ser posterior al actual y como mucho 92 días después de hoy.",
  AMOUNT_REQUIRED: "Falta el monto pactado con el cliente.",
  UNTIL_IN_PAST: "La fecha de fin ya pasó.",
  // Texto a revisar (Octa): estos dos valen para Flow y para Shopify.
  FLOW_PAID_ADDON_LATER: "El add-on pago llega más adelante. Por ahora, solo de cortesía.",
  ALREADY_ACTIVE: "Ese add-on ya lo paga con Flow o Shopify.",
  MANAGED_BY_FLOW: "Ese add-on lo cobra Flow: se da de baja desde su suscripción.",
  ADDON_NOT_FOUND: "Ese add-on no está contratado.",
  ALREADY_SUSPENDED: "La empresa ya está suspendida.",
  EXEMPT_BY_CONFIG: "Esta exención viene de la configuración del servicio: se quita ahí, no desde el panel.",
  VALIDATION_ERROR: "Revisá los datos del formulario.",
  // FEAT-37 T4-1: Unit Economics.
  INVALID_CHANNEL: "Elegí un canal de la lista",
  PARTNER_CODE_ONLY_REFERRAL: "El código de partner va solo con Referido / Partner",
  INVALID_AMOUNT: "Usá un número de 0 o más, con hasta 2 decimales",
  INVALID_PERCENT: "Usá un porcentaje de 0 a 100",
  MONTH_IN_FUTURE: "No se pueden cargar supuestos de un mes que no empezó",
  MONTH_NOT_AVAILABLE: "Ese mes no tiene datos",
  // FEAT-37 T4-2: ofertas de add-ons.
  ADDON_NOT_OFFERABLE: "Ese add-on no se puede ofrecer: no está en el catálogo o está apagado",
  INVALID_OFFER_CHANNEL: "Elegí un canal de la lista",
  INVALID_DISCOUNT: "Elegí un descuento de la lista",
  REQUEST_ID_REUSED: "Este envío ya se usó para otro cliente: cerrá el diálogo y abrilo de nuevo",
};

interface RespuestaError {
  status?: number;
  data?: { code?: unknown; error?: unknown; details?: { nextChargeDate?: unknown; gateway?: unknown } } | string;
}

/**
 * Falla sin respuesta clara (sin respuesta o 5xx): el backend pudo haberlo guardado. Reintentar con el mismo
 * requestId es seguro solo con los mismos datos, así que el diálogo bloquea los campos.
 */
export function esIncierto(error: unknown): boolean {
  const status = (error as { response?: RespuestaError } | null)?.response?.status;
  return status === undefined || status >= 500;
}

export const AVISO_INCIERTO =
  "No sabemos si se guardó: reintentá sin cambiar nada (no se aplica dos veces) o cerrá y mirá el historial de la ficha.";

/** La pasarela que está cobrando: Shopify si así lo informa el backend; si no viene, Flow como siempre. */
export function pasarelaQueCobra(gateway?: string | null): "Shopify" | "Flow" {
  return gateway === "SHOPIFY" ? "Shopify" : "Flow";
}

/** Texto para la persona a partir del error de una acción. */
export function mensajeError(error: unknown): string {
  const response = (error as { response?: RespuestaError } | null)?.response;
  if (!response) return "No se pudo conectar. Probá de nuevo";
  const data = typeof response.data === "object" && response.data !== null ? response.data : {};
  const code = typeof data.code === "string" ? data.code : null;
  if (code === "FLOW_CHARGING") {
    const fecha = typeof data.details?.nextChargeDate === "string" ? data.details.nextChargeDate : null;
    // Texto a revisar (Octa)
    const pasarela = pasarelaQueCobra(typeof data.details?.gateway === "string" ? data.details.gateway : null);
    return fecha
      ? `Este cliente paga con ${pasarela}: ${pasarela} le cobra el ${diaCorto(fecha)}. No se registra a mano.`
      : `Este cliente paga con ${pasarela}. No se registra a mano.`;
  }
  if (code && MENSAJES[code]) return MENSAJES[code];
  if (response.status === 401) return "La sesión venció. Volvé a entrar.";
  if (response.status === 403) return "No tenés permiso para esta acción.";
  if (typeof data.error === "string" && data.error.trim()) return data.error;
  if (response.status === 404) return "Esta acción todavía no está disponible.";
  return `No se pudo guardar (error ${response.status ?? "desconocido"}).`;
}

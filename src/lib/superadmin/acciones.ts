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
  // FEAT-37 E2: alta completa. ms-auth (cuenta del dueño y link) y ms-subscription (suscripción manual).
  QUERY_TOO_SHORT: "Escribí al menos 3 caracteres para buscar",
  USER_NOT_FOUND: "No se encontró esa cuenta, o está desactivada",
  HAS_COMPANY: "Esa cuenta ya tiene una empresa: no se puede usar como dueño de un alta nueva",
  PROTECTED_ROLE: "Esa cuenta tiene un rol que no se cambia desde el alta",
  ACCOUNT_DISABLED: "La cuenta está desactivada. Reactivala en Usuarios",
  EMAIL_DOMAIN_NO_MAIL: "Ese correo no recibe mensajes: revisá que esté bien escrito o usá otro",
  EMAIL_SEND_FAILED: "No se pudo mandar el correo. Probá de nuevo",
  TOO_SOON: "Esperá un minuto antes de volver a mandarlo",
  ANNUAL_NOT_SUPPORTED: "Los planes anuales no se pueden dar de alta desde el panel: elegí uno mensual",
  COURTESY_REQUIRED: "Sin pago, indicá hasta cuándo es la cortesía y el motivo",
  ACQUISITION_REQUIRED: "Falta decir por dónde llegó el cliente",
  START_DATE_OUT_OF_RANGE: "El inicio no puede ser futuro ni de hace más de 60 días",
  DUPLICATE_ADDON: "Hay un add-on repetido: dejalo una sola vez",
};

/**
 * END_DATE_OUT_OF_RANGE significa otra cosa en el alta, y distinta según cómo entra el cliente (ms-subscription 66a8ce9):
 * con pago, el inicio más la duración del plan cae antes de hoy; con cortesía, la fecha de fin está fuera de rango.
 * En «Extender» es el nuevo fin.
 */
const FIN_ALTA_CON_PAGO = "El plan ya habría vencido: elegí una fecha de inicio más reciente.";
const FIN_ALTA_CORTESIA = "La cortesía no puede vencer antes de hoy ni más de 92 días después de hoy.";

/** Cómo se nombra cada pasarela de `ALREADY_HAS_PLAN`. */
const PASARELAS: Record<string, string> = {
  FLOW: "con Flow",
  SHOPIFY: "con Shopify",
  MERCADOPAGO: "con Mercado Pago",
  MANUAL: "manual",
};

/** DOCUMENT_IN_USE y EMAIL_IN_USE: ms-auth dice si la otra cuenta ya tiene empresa (`details.hasCompany`). */
function textoEnUso(dato: "documento" | "correo", hasCompany: unknown): string {
  const base = `Ya existe una cuenta con ese ${dato}`;
  if (hasCompany === true) return `${base} y ya tiene una empresa: no se puede usar como dueño de un alta nueva`;
  if (hasCompany === false) return `${base}, sin empresa todavía: buscala y usala como cuenta existente`;
  return `${base}: buscala y usala como cuenta existente`;
}

function textoYaTienePlan(gateway: unknown): string {
  const pasarela = typeof gateway === "string" ? PASARELAS[gateway] : undefined;
  return `Este cliente ya tiene un plan${pasarela ? ` ${pasarela}` : ""}: no se puede dar de alta otro`;
}

interface RespuestaError {
  status?: number;
  data?:
    | {
        code?: unknown;
        error?: unknown;
        message?: unknown;
        details?: { nextChargeDate?: unknown; hasCompany?: unknown; gateway?: unknown };
      }
    | string;
}

/**
 * Falla sin respuesta clara (sin respuesta o 5xx): el backend pudo haberlo guardado. Reintentar con el mismo
 * requestId es seguro solo con los mismos datos, así que el diálogo bloquea los campos. Excepción: EMAIL_SEND_FAILED.
 */
export function esIncierto(error: unknown): boolean {
  const response = (error as { response?: RespuestaError } | null)?.response;
  // El correo del link que no salió responde 502, pero ms-auth no registró nada: se reintenta con el mismo requestId.
  if (typeof response?.data === "object" && response.data?.code === "EMAIL_SEND_FAILED") return false;
  return response?.status === undefined || response.status >= 500;
}

export const AVISO_INCIERTO =
  "No sabemos si se guardó: reintentá sin cambiar nada (no se aplica dos veces) o cerrá y mirá el historial de la ficha.";

/** La pasarela que está cobrando: Shopify si así lo informa el backend; si no viene, Flow como siempre. */
export function pasarelaQueCobra(gateway?: string | null): "Shopify" | "Flow" {
  return gateway === "SHOPIFY" ? "Shopify" : "Flow";
}

/** El texto del backend, si trae uno: `message` (ms-auth, ms-company) o `error` (ms-subscription). */
function textoDelBackend(data: object): string | null {
  const { message, error } = data as { message?: unknown; error?: unknown };
  // ms-company (Nest) manda `message` como lista cuando falla la validación: alcanza con la primera.
  const mensaje = Array.isArray(message) ? message.find((m) => typeof m === "string" && m.trim()) : message;
  if (typeof mensaje === "string" && mensaje.trim()) return mensaje;
  if (typeof error === "string" && error.trim()) return error;
  return null;
}

/** La validación 400 de ms-auth es `{campo: mensaje}`: sin `code`, `message` ni `error`, se muestra el primer mensaje. */
function primerMensajeDeCampo(data: object): string | null {
  const textos = Object.values(data);
  if (textos.length === 0 || !textos.every((t) => typeof t === "string")) return null;
  return (textos as string[]).find((t) => t.trim()) ?? null;
}

/**
 * Texto para la persona a partir del error de una acción. `contexto: "alta"` ajusta los códigos que significan otra
 * cosa en el alta completa: END_DATE_OUT_OF_RANGE dice que el plan ya habría vencido si el alta es con pago (`modo`
 * «pago») y habla de la cortesía en cualquier otro caso, no del nuevo fin de «Extender».
 */
export function mensajeError(error: unknown, contexto?: "alta", modo?: "pago" | "cortesia"): string {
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
  if (code === "DOCUMENT_IN_USE") return textoEnUso("documento", data.details?.hasCompany);
  if (code === "EMAIL_IN_USE") return textoEnUso("correo", data.details?.hasCompany);
  if (code === "ALREADY_HAS_PLAN") return textoYaTienePlan(data.details?.gateway);
  if (contexto === "alta" && code === "END_DATE_OUT_OF_RANGE") return modo === "pago" ? FIN_ALTA_CON_PAGO : FIN_ALTA_CORTESIA;
  if (code && MENSAJES[code]) return MENSAJES[code];
  if (response.status === 401) return "La sesión venció. Volvé a entrar.";
  if (response.status === 403) return "No tenés permiso para esta acción.";
  // Un 429 sin el código de ms-auth (por ejemplo, de la puerta de entrada) se lee igual: se mandó demasiado seguido.
  if (response.status === 429) return MENSAJES.TOO_SOON;
  const delBackend = textoDelBackend(data);
  if (delBackend) return delBackend;
  if (response.status === 400) {
    const deCampo = primerMensajeDeCampo(data);
    if (deCampo) return deCampo;
  }
  if (response.status === 404) return "Esta acción todavía no está disponible.";
  return `No se pudo guardar (error ${response.status ?? "desconocido"}).`;
}

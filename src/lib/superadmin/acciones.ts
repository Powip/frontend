// FEAT-37 tanda 2 — reglas puras de las acciones de cobro del superadmin.
import { enLista, nombresDePasos } from "./activacion";
import { diaCorto, hoyLima, limaDay } from "./fechas";
import type { ManualPaymentMethod } from "./types";

/** Duración si el backend no la informa (todos los planes manuales de hoy son mensuales). */
export const DURACION_PLAN_DIAS = 30;

/** Ciclo anual: la misma regla que la pantalla del cliente (`PlanBillingClient`) y que el backend (`AddOn.isAnnual`). */
export const esPlanAnual = (durationDays: number): boolean => durationDays >= 365;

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

const MENSAJES: Record<string, string> = {
  CANCELED_USE_ALTA: "Está dada de baja: usá Alta.",
  NOT_MANUAL: "Solo se puede hacer en una suscripción manual.",
  NOT_PAYABLE: "La suscripción todavía no está activada.",
  PAID_ON_OUT_OF_RANGE: "La fecha del pago no puede ser futura ni de hace más de 60 días.",
  END_DATE_OUT_OF_RANGE: "El nuevo fin tiene que ser posterior al actual y como mucho 92 días después de hoy.",
  AMOUNT_REQUIRED: "Falta el monto pactado con el cliente.",
  UNTIL_IN_PAST: "La fecha de fin ya pasó.",
  // Texto a revisar (Octa): vale para Flow y para Shopify.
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
  COURTESY_REQUIRED: "Sin pago, indicá hasta cuándo es la cortesía y el motivo",
  ACQUISITION_REQUIRED: "Falta decir por dónde llegó el cliente",
  START_DATE_OUT_OF_RANGE: "El inicio no puede ser futuro ni de hace más de 60 días",
  DUPLICATE_ADDON: "Hay un add-on repetido: dejalo una sola vez",
  // FEAT-37 E3: cambiar el plan, bajas y cortar ahora. Cada texto dice qué pasó y qué hacer.
  SUBSCRIPTION_ENDED: "La suscripción ya terminó. Para que vuelva, hacé un alta nueva.",
  SUBSCRIPTION_CANCELING:
    "Tiene la baja programada: no se le puede cambiar el plan ni sumar add-ons. Si es manual, deshacé la baja primero.",
  GATEWAY_NOT_SUPPORTED: "Esta suscripción es de otra pasarela (por ejemplo, Mercado Pago): el panel solo opera las manuales y las de Flow.",
  NO_FLOW_SUBSCRIPTION:
    "Esta suscripción de Flow no está activa o todavía no empezó a cobrar, así que no se puede hacer desde acá. Revisala en Flow.",
  SAME_PLAN: "Ya está en ese plan: elegí otro.",
  // La marca de Flow se guarda ANTES de que Flow conteste PENDING_INVOICE y no se limpia: reintentar en el mismo diálogo
  // (mismo requestId) daría FLOW_REVIEW_NEEDED. Por eso se pide abrir uno nuevo.
  PENDING_INVOICE:
    "Flow tiene un cobro pendiente de esta suscripción. Cuando se pague, cerrá esta ventana y volvé a abrirla para intentarlo de nuevo.",
  PLAN_NOT_AVAILABLE: "Ese plan no está disponible para este cliente: elegí otro de la lista.",
  // La fecha del primer cobro puede ser hoy o ya haber pasado: no se afirma cuál.
  SCHEDULED_DUE:
    "El primer cobro de la suscripción programada ya llegó (hoy o antes). Si entró, cambiá el plan sobre la suscripción nueva; si no entró, revisalo en Flow.",
  FLOW_PLAN_UNKNOWN: "No se pudo confirmar en Flow el plan actual. No se cambió nada: probá de nuevo más tarde.",
  NOT_FOR_FLOW: "En Flow la diferencia la cobra Flow a la tarjeta: no se registra a mano. Quitá la diferencia y confirmá de nuevo.",
  NO_PENDING_CHANGE: "No hay un cambio de plan programado (puede que ya se haya deshecho). Actualizá la pantalla.",
  NO_END_DATE: "Esta suscripción no tiene fecha de fin: no se puede dar de baja desde el panel. Revisala a mano.",
  FLOW_CANNOT_UNDO: "Flow no permite deshacer una baja: para volver, el cliente se pasa a Flow de nuevo",
  NO_CANCEL_SCHEDULED: "Esta suscripción no tiene una baja programada (puede que ya se haya deshecho). Actualizá la pantalla.",
  CONFIRMATION_MISMATCH: "El nombre que escribiste no coincide con el de la empresa. Escribilo igual y probá de nuevo.",
  COMPANY_MISMATCH: "Esa empresa no es la de este cliente o ya no existe. Cerrá, actualizá la pantalla y elegila de nuevo.",
  COMPANY_UNAVAILABLE: "No se pudo consultar la empresa. No se tocó nada: probá de nuevo en un momento.",
  UNTIL_NOT_FOR_FLOW: "En Flow el add-on se cobra hasta que se quite: no lleva fecha de fin.",
  ADDON_NOT_AVAILABLE: "Ese add-on no está disponible para este plan: elegí otro.",
  ADDON_ALREADY_ACTIVE: "Ya tiene ese add-on.",
  // FEAT-37 T3-4: acciones sobre usuarios (ms-auth). Cada texto dice por qué no y qué hacer.
  PROTECTED: "Es una cuenta protegida: no se cambia desde el panel.",
  SUPERADMIN: "Es superadmin: no se cambia desde el panel.",
  SELF: "Es tu propia cuenta: no se cambia desde el panel.",
  OWNER_USE_SUSPEND: "Es el dueño de la empresa: usá Suspender en la ficha de la empresa.",
  ROLE_NOT_ALLOWED:
    "Ese rol no se puede poner desde el panel: tiene que ser uno de la lista, y una cuenta con un rol propio de la empresa se cambia desde la empresa.",
  INACTIVE: "La cuenta está desactivada: reactivala primero.",
  NO_EMAIL: "La cuenta no tiene un correo válido: no se le puede mandar el link.",
  EMAIL_FAILED: "No se pudo enviar el correo",
  INTEGRITY_CONFLICT: "No se pudo guardar el cambio por un conflicto con los datos guardados. Recargá y probá de nuevo.",
  // ms-auth lo contesta con este código en minúsculas (`UserWriteConflictException`): nada se escribió, se relee y se reintenta.
  user_write_conflict: "Otra persona cambió esta cuenta mientras tanto: actualizá la lista y probá de nuevo.",
  // Flow devolvió un error: el pedido pudo no haberse aplicado. «Reintentar» conserva el requestId (ver `esIncierto`).
  FLOW_ERROR: "Flow no respondió bien. Probá de nuevo en un momento.",
  // La llamada anterior pudo haber llegado a Flow. Con el mismo requestId el backend repite este 409 sin volver a llamar.
  FLOW_REVIEW_NEEDED:
    "Flow pudo haber aplicado el cambio. Revisá en Flow cómo quedó antes de volver a intentar: si ya está aplicado, no lo repitas; si no, cerrá esta ventana y abrila de nuevo.",
  // FEAT-37 T5-3: «Registrar pago» con tipo (D5-22).
  EXTRA_CANNOT_RENEW: "Un pago extra no renueva el período: elegí «Renovación» si este pago corre la fecha de vencimiento.",
  // FEAT-37 T5-3: Activación.
  NOTHING_TO_CHANGE: "No hay nada para cambiar.",
  RESPONSIBLE_NAME_REQUIRED: "Para reasignar hace falta el nombre del superadmin: elegilo de la lista.",
  TRAINING_DATE_OUT_OF_RANGE: "La fecha de la capacitación no puede ser futura ni de hace más de 60 días.",
  REASON_REQUIRED: "Falta el motivo.",
  DISCARDED: "Está descartada: no se puede activar.",
  // FEAT-37 T5-8: 2FA de las acciones con dinero. El 403 llega acá solo si se canceló el diálogo del código (o el
  // servidor rechazó el token recién dado): no se guardó nada y se puede volver a confirmar.
  STEP_UP_REQUIRED:
    "Esta acción pide tu código de verificación en dos pasos. No se hizo nada: confirmá de nuevo para ingresarlo. Si todavía no la activaste, hacelo en Seguridad.",
  TWO_FACTOR_NOT_ENROLLED: "Todavía no activaste la verificación en dos pasos. Activala en Seguridad para hacer esta acción.",
};

/** Lo que en la Activación (T5-3) se dice distinto que en el resto del panel. */
const MENSAJES_ACTIVACION: Record<string, string> = {
  // En el resto del panel ALREADY_ACTIVE es de un add-on.
  ALREADY_ACTIVE: "Ya está activada: no se puede descartar.",
  NOT_FOUND: "No se encontró a este cliente en la Activación: puede que ya no exista. Actualizá la pantalla.",
  REQUEST_ID_REUSED: "Este envío ya se usó para otra acción: cerrá el diálogo y abrilo de nuevo",
};

/** Lo que en facturas y cobranza (T5-5) se dice distinto que en el resto del panel. */
const MENSAJES_COBRANZA: Record<string, string> = {
  REQUEST_ID_REUSED: "Este envío ya se usó para otra acción: cerrá el diálogo y abrilo de nuevo",
};

/**
 * El 409 `CHECKLIST_INCOMPLETE` de «Activar»: los pasos que faltan, de `details.missing` (otro superadmin pudo cambiar algo
 * desde que se abrió la ficha). [] si el error no es ese o no trae la lista.
 */
export function pasosQueFaltan(error: unknown): string[] {
  const data = (error as { response?: RespuestaError } | null)?.response?.data;
  if (typeof data !== "object" || data === null || data.code !== "CHECKLIST_INCOMPLETE") return [];
  return nombresDePasos(data.details?.missing);
}

/** Texto fijo del diseño (§11) para la baja de una suscripción de Flow: no se deshace, el cliente vuelve por el checkout. */
export const FLOW_NO_DESHACE_BAJA = MENSAJES.FLOW_CANNOT_UNDO;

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
        // El GlobalExceptionHandler de ms-auth (`Exception.class`) manda el texto de Spring en `detail` con un 500.
        detail?: unknown;
        details?: {
          nextChargeDate?: unknown;
          hasCompany?: unknown;
          gateway?: unknown;
          subscriptionFlowId?: unknown;
          scheduledFlowIds?: unknown;
          extraRucs?: unknown;
          toPlan?: unknown;
          addOnCode?: unknown;
          retryAfterSeconds?: unknown;
          field?: unknown;
          missing?: unknown;
        };
      }
    | string;
}

/**
 * La ruta no existe todavía en el backend (el front salió antes que ms-auth): nada llegó a ejecutarse. Son dos formas:
 * un 404 sin `code` y el 500 con que ms-auth contesta (Spring 6.1+, `GlobalExceptionHandler` con `Exception.class`) a una
 * ruta o un método que no tiene: `{ error: "Error interno del servidor", detail: "No static resource api/v1/…" }` o
 * `detail: "Request method 'PUT' is not supported"`. Con `code` es una respuesta de un manejador de verdad, no esto.
 */
export function esRutaInexistente(error: unknown): boolean {
  const response = (error as { response?: RespuestaError } | null)?.response;
  if (!response) return false;
  const data = typeof response.data === "object" && response.data !== null ? response.data : null;
  if (typeof data?.code === "string") return false;
  if (response.status === 404) return true;
  const detail = data?.detail;
  return response.status === 500 && typeof detail === "string" && (detail.startsWith("No static resource") || detail.startsWith("Request method '"));
}

/**
 * Falla sin respuesta clara (sin respuesta o 5xx): el backend pudo haberlo guardado. Reintentar con el mismo
 * requestId es seguro solo con los mismos datos, así que el diálogo bloquea los campos. Excepción: EMAIL_SEND_FAILED y EMAIL_FAILED,
 * y la ruta que todavía no existe (`esRutaInexistente`): ahí no se ejecutó nada.
 */
export function esIncierto(error: unknown): boolean {
  const response = (error as { response?: RespuestaError } | null)?.response;
  const code = typeof response?.data === "object" ? response.data?.code : undefined;
  if (esRutaInexistente(error)) return false;
  // El correo del link que no salió responde 502, pero ms-auth no registró nada: se reintenta con el mismo requestId.
  // Tampoco COMPANY_UNAVAILABLE (503): se cortó antes de tocar nada.
  // EMAIL_FAILED es lo mismo del link de contraseña de Usuarios (T3-4): el correo no salió y ms-auth revirtió el historial.
  if (code === "EMAIL_SEND_FAILED" || code === "EMAIL_FAILED" || code === "COMPANY_UNAVAILABLE") return false;
  // FLOW_REVIEW_NEEDED es un 409 y no un 5xx, pero Flow pudo haber aplicado el cambio: igual que FLOW_ERROR (502), nunca
  // se reintenta con un requestId nuevo solo. Los campos quedan bloqueados y la persona mira Flow antes de abrir otro intento.
  if (code === "FLOW_REVIEW_NEEDED") return true;
  return response?.status === undefined || response.status >= 500;
}

/** El `code` del cuerpo de un error del backend; null si no hay respuesta o no trae uno. */
export function codigoDeError(error: unknown): string | null {
  const data = (error as { response?: RespuestaError } | null)?.response?.data;
  return typeof data === "object" && data !== null && typeof data.code === "string" ? data.code : null;
}

/** El 409 `FLOW_REVIEW_NEEDED`: una llamada a Flow no terminó y Flow pudo haber aplicado el cambio. */
export function esRevisionDeFlow(error: unknown): boolean {
  const data = (error as { response?: RespuestaError } | null)?.response?.data;
  return typeof data === "object" && data !== null && data.code === "FLOW_REVIEW_NEEDED";
}

/**
 * Lo que hay que mirar en Flow después de un `FLOW_REVIEW_NEEDED`. Los `details` cambian según la ruta: cambiar plan
 * trae `subscriptionFlowId` y `toPlan`; deshacer el cambio, solo `subscriptionFlowId`; baja y cortar ahora suman
 * `scheduledFlowIds` y `extraRucs[{id, flowSubscriptionId}]`; un add-on trae `addOnCode`. `ids` junta todos los ids de
 * Flow sin repetir, la suscripción primero.
 */
export interface RevisionDeFlow {
  subscriptionFlowId: string | null;
  scheduledFlowIds: string[];
  extraRucFlowIds: string[];
  toPlan: string | null;
  addOnCode: string | null;
  ids: string[];
}

const idDeFlow = (valor: unknown): string | null =>
  typeof valor === "string" && valor.trim() ? valor : typeof valor === "number" && Number.isFinite(valor) ? String(valor) : null;

const idsDe = (valor: unknown): string[] =>
  Array.isArray(valor) ? valor.map(idDeFlow).filter((id): id is string => id !== null) : [];

/** Los ids de Flow para mostrar en el diálogo; null si el error no es un `FLOW_REVIEW_NEEDED`. Sin `details` no se rompe. */
export function revisionDeFlow(error: unknown): RevisionDeFlow | null {
  if (!esRevisionDeFlow(error)) return null;
  const data = (error as { response: { data: Exclude<RespuestaError["data"], string | undefined> } }).response.data;
  const details = typeof data.details === "object" && data.details !== null ? data.details : {};
  const subscriptionFlowId = idDeFlow(details.subscriptionFlowId);
  const scheduledFlowIds = idsDe(details.scheduledFlowIds);
  const extraRucFlowIds = Array.isArray(details.extraRucs)
    ? details.extraRucs.map((r) => idDeFlow((r as { flowSubscriptionId?: unknown } | null)?.flowSubscriptionId)).filter((id): id is string => id !== null)
    : [];
  const ids = [...new Set([...(subscriptionFlowId ? [subscriptionFlowId] : []), ...scheduledFlowIds, ...extraRucFlowIds])];
  return { subscriptionFlowId, scheduledFlowIds, extraRucFlowIds, toPlan: idDeFlow(details.toPlan), addOnCode: idDeFlow(details.addOnCode), ids };
}

/** Los espacios de Unicode (`White_Space`, lo que cuenta `\s` de Java con `UNICODE_CHARACTER_CLASS`): el NBSP incluido. */
const ESPACIOS = /[\t-\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/g;
/** Lo que recorta `String.strip` de Java en los bordes: el espacio y los separadores 0x1C a 0x1F. */
const BORDES = /^[ \u001c-\u001f]+|[ \u001c-\u001f]+$/g;

/** Misma normalización que `normalizeName` del backend: NFC, todo espacio como uno solo, bordes recortados, minúsculas. */
function normalizarNombre(nombre: string): string {
  return nombre.normalize("NFC").replace(ESPACIOS, " ").replace(BORDES, "").toLowerCase();
}

/**
 * ¿El nombre que escribió la persona es el de la empresa? Igual que `sameCompanyName` del backend (`cancel-now`):
 * sin distinguir mayúsculas, en NFC y con todo espacio Unicode (el NBSP incluido) colapsado a uno y recortado. Lo
 * escrito vacío o sin nombre al que comparar nunca coincide. No se usa `trim()` de JS: recorta también el BOM, que
 * el backend no recorta.
 */
export function nombreCoincide(escrito: string, nombre: string | null | undefined): boolean {
  if (typeof nombre !== "string") return false;
  const buscado = normalizarNombre(nombre);
  return buscado !== "" && buscado === normalizarNombre(escrito);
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
 * Dónde ocurre el error, para los códigos que significan otra cosa según la pantalla:
 * - `"alta"`: alta completa.
 * - `"plan"`: cambiar el plan y su preview (E3).
 * - `"baja"`: programar la baja, deshacerla y cortar ahora (E3).
 * - `"usuario"`: las acciones sobre una cuenta de Usuarios (T3-4): desactivar, rol, link de contraseña y perfil.
 * - `"activacion"`: la Activación (T5-3): responsable, capacitación, «no necesita integración», activar y descartar.
 * - `"cobranza"`: anular una factura y «Marcar avisado» (T5-5). Los 409 propios (INVOICE_PAID, SUNAT_ISSUED,
 *   ALREADY_MARKED…) se muestran con el texto del backend.
 * - `"nocobrar"`: «No cobrar el próximo mes» y deshacerlo (29-dic-2026). Sus 409 (SUBSCRIPTION_CANCELING, NO_END_DATE…)
 *   dicen otra cosa que en el plan o la baja: se muestra el texto del backend, que nombra la fecha.
 * Sin contexto es el de «Registrar pago» y «Extender» (E1).
 */
export type ContextoError = "alta" | "plan" | "baja" | "usuario" | "activacion" | "cobranza" | "nocobrar";

/** Códigos de «No cobrar el próximo mes» que se leen con el texto del backend. */
const CODIGOS_NO_COBRAR = new Set([
  "CHARGE_ALREADY_SKIPPED",
  "SKIP_TOO_LATE",
  "NOT_ACTIVE",
  "SUBSCRIPTION_CANCELING",
  "SUBSCRIPTION_ENDED",
  "NO_FLOW_SUBSCRIPTION",
  "NO_END_DATE",
  "FLOW_DISCOUNT_ACTIVE",
  "FLOW_SKIP_UNCONFIRMED",
  "NO_SKIP_SCHEDULED",
  "SKIP_NOT_IN_FLOW",
  "FLOW_UNDO_UNCONFIRMED",
]);

const MENSAJE_NO_ENCONTRADO =
  "No se encontró la suscripción, el plan o el add-on: puede que ya no existan. Actualizá la pantalla y probá de nuevo.";

type CuandoCobra = "futuro" | "hoy" | "pasado" | "sin-fecha";

/** `nextChargeDate` de los `details` de FLOW_CHARGING contra hoy en Lima. */
function cuandoCobra(nextChargeDate: unknown): { cuando: CuandoCobra; fecha: string | null } {
  if (typeof nextChargeDate !== "string" || !nextChargeDate) return { cuando: "sin-fecha", fecha: null };
  const fecha = limaDay(nextChargeDate);
  const hoy = hoyLima();
  return { cuando: fecha < hoy ? "pasado" : fecha === hoy ? "hoy" : "futuro", fecha };
}

/**
 * FLOW_CHARGING al cambiar el plan (y en su preview): el backend lo da por CUALQUIER otra suscripción de Flow del dueño
 * que está por cobrar (vigente al día siguiente de su fin, o programada en su inicio). Los `details` solo traen la
 * fecha: no dicen cuál de los casos es.
 */
function textoFlowCobraPlan(nextChargeDate: unknown): string {
  const { cuando, fecha } = cuandoCobra(nextChargeDate);
  if (!fecha) return "Hay otra suscripción de Flow de este cliente por cobrar: no se cambia el plan desde acá hasta que ese cobro se resuelva.";
  const base = `Hay otra suscripción de Flow de este cliente que cobra el ${diaCorto(fecha)}: no se cambia el plan desde acá hasta que ese cobro se resuelva.`;
  return cuando === "pasado" ? `${base} Si el cobro no entró, revisalo en Flow` : base;
}

const FLOW_COBRANDO_FIN = "Esperá a que entre el pago y hacelo sobre la suscripción nueva";

/**
 * FLOW_CHARGING al programar la baja y al cortar ahora: una Flow programada con inicio de hoy o anterior (cobra hoy o
 * su primer cobro no se confirmó) o OTRA Flow activa que sigue cobrando, y esa tiene fecha futura.
 */
function textoFlowCobraBaja(nextChargeDate: unknown): string {
  const { cuando, fecha } = cuandoCobra(nextChargeDate);
  if (cuando === "hoy") return `Flow está cobrando hoy la suscripción programada. ${FLOW_COBRANDO_FIN}`;
  if (cuando === "pasado" && fecha) {
    return `El primer cobro de Flow del ${diaCorto(fecha)} no se confirmó. Revisalo en Flow antes de dar de baja: si el cobro fue rechazado, hay que cancelar esa suscripción en Flow y avisar para limpiarla`;
  }
  if (fecha) return `Este cliente tiene otra suscripción de Flow que cobra el ${diaCorto(fecha)}: no se da de baja desde acá hasta resolverla`;
  return "Este cliente tiene otra suscripción de Flow por cobrar: no se da de baja desde acá hasta resolverla";
}

/** Lo que en Usuarios (T3-4) se dice distinto que en el alta o en cobros. */
const MENSAJES_USUARIO: Record<string, string> = {
  // En el alta el documento repetido manda a usar la cuenta que ya existe; al editar, es de OTRA cuenta (sin `details`).
  DOCUMENT_IN_USE: "Ya existe otra cuenta con ese documento de identidad",
  REQUEST_ID_REUSED: "Este envío ya se usó para otra acción: cerrá el diálogo y abrilo de nuevo",
  // Una cuenta desactivada sí se encuentra (se reactiva desde Usuarios): el texto del alta no vale.
  USER_NOT_FOUND: "No se encontró la cuenta: puede que ya no exista. Actualizá la pantalla.",
  // EMAIL_FAILED (el link de contraseña) y EMAIL_SEND_FAILED (invitar, E2) dicen lo mismo.
  EMAIL_SEND_FAILED: "No se pudo enviar el correo",
};

const NO_DISPONIBLE = "Esta acción todavía no está disponible.";
const ESPERAR_UN_MINUTO = "Esperá un minuto antes de volver a mandarlo";

/** `details.retryAfterSeconds` de un TOO_SOON (1 a 60): «Esperá 42 s»; sin un número válido, el minuto entero. */
function textoEsperar(retryAfterSeconds: unknown): string {
  return typeof retryAfterSeconds === "number" && Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
    ? `Esperá ${Math.ceil(retryAfterSeconds)} s`
    : ESPERAR_UN_MINUTO;
}

function textoDeUsuario(
  code: string | null,
  data: Exclude<RespuestaError["data"], string | undefined>,
  status: number | undefined,
  rutaInexistente: boolean,
): string | null {
  if (code === "TOO_SOON" || (!code && status === 429)) return textoEsperar(data.details?.retryAfterSeconds);
  // Dice qué campo y qué pasa («El nombre no puede quedar en blanco.») y no repite el valor.
  if (code === "INVALID_FIELD") return textoDelBackend(data) ?? "Revisá ese dato";
  // Los tres motivos de ROLE_NOT_ALLOWED (rol pedido fuera de la lista, cuenta con rol propio, rol sin sembrar) llegan con
  // su propio texto: se muestra el del servidor y, si no trae, el del front.
  if (code === "ROLE_NOT_ALLOWED") return textoDelBackend(data) ?? MENSAJES.ROLE_NOT_ALLOWED;
  if (code && MENSAJES_USUARIO[code]) return MENSAJES_USUARIO[code];
  // Un 404 sin código no es «la cuenta no existe»: es una ruta que todavía no está (un despliegue a medias), y ms-auth la
  // dice también con un 500 (`esRutaInexistente`).
  if (rutaInexistente) return NO_DISPONIBLE;
  return null;
}

/**
 * El campo del formulario de perfil al que apunta un error de ms-auth: `INVALID_FIELD` trae `details.field` y
 * `DOCUMENT_IN_USE` es del documento. Los nombres son los del cuerpo de `PUT /users/{id}/profile`. null = un error que
 * no es de un campo (se muestra arriba).
 */
export function campoDeError(error: unknown): string | null {
  const data = (error as { response?: RespuestaError } | null)?.response?.data;
  if (typeof data !== "object" || data === null) return null;
  if (data.code === "DOCUMENT_IN_USE") return "identityDocument";
  if (data.code !== "INVALID_FIELD") return null;
  const campo = data.details?.field;
  return typeof campo === "string" && campo ? campo : null;
}

/**
 * Texto para la persona a partir del error de una acción. `contexto: "alta"` ajusta los códigos que significan otra
 * cosa en el alta completa: END_DATE_OUT_OF_RANGE dice que el plan ya habría vencido si el alta es con pago (`modo`
 * «pago») y habla de la cortesía en cualquier otro caso, no del nuevo fin de «Extender». `contexto: "plan"` (cambiar el
 * plan) y `"baja"` (programar la baja, deshacerla y cortar ahora) cambian FLOW_CHARGING, que en cada acción pasa por
 * otra causa, y leen un 404 sin código (suscripción, plan o add-on que no están) por el estado. `"usuario"` (T3-4) dice
 * los segundos de un TOO_SOON, que un documento repetido es de otra cuenta y que los dos fallos de correo son el mismo.
 */
export function mensajeError(error: unknown, contexto?: ContextoError, modo?: "pago" | "cortesia"): string {
  const response = (error as { response?: RespuestaError } | null)?.response;
  if (!response) return "No se pudo conectar. Probá de nuevo";
  const data = typeof response.data === "object" && response.data !== null ? response.data : {};
  const code = typeof data.code === "string" ? data.code : null;
  if (contexto === "usuario") {
    const propio = textoDeUsuario(code, data, response.status, esRutaInexistente(error));
    if (propio) return propio;
  }
  if (contexto === "activacion") {
    if (code === "CHECKLIST_INCOMPLETE") {
      const faltan = pasosQueFaltan(error);
      return faltan.length > 0
        ? `No se activó: falta ${enLista(faltan)}. La ficha ya muestra cómo está cada paso.`
        : "No se activó: faltan pasos del checklist. La ficha ya muestra cómo está cada paso.";
    }
    if (code && MENSAJES_ACTIVACION[code]) return MENSAJES_ACTIVACION[code];
  }
  if (contexto === "cobranza" && code && MENSAJES_COBRANZA[code]) return MENSAJES_COBRANZA[code];
  if (contexto === "nocobrar" && code && CODIGOS_NO_COBRAR.has(code)) {
    const texto = textoDelBackend(data);
    if (texto) return texto;
  }
  if (code === "FLOW_CHARGING") {
    if (contexto === "plan") return textoFlowCobraPlan(data.details?.nextChargeDate);
    if (contexto === "baja") return textoFlowCobraBaja(data.details?.nextChargeDate);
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
  // El 404 de ms-subscription no trae código y su texto nombra el id que no encontró: se lee por el estado.
  if ((contexto === "plan" || contexto === "baja") && !code && response.status === 404) return MENSAJE_NO_ENCONTRADO;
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
  if (response.status === 404) return NO_DISPONIBLE;
  return `No se pudo guardar (error ${response.status ?? "desconocido"}).`;
}

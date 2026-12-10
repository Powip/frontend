// FEAT-37 T5-8 — reglas puras de la verificación en dos pasos (2FA) del superadmin: qué se le dice a la persona ante
// cada error de ms-auth y cómo se leen los códigos. Nunca se loguean secretos, códigos ni tokens.
import { esRutaInexistente } from "./acciones";

/** `GET /api/v1/auth/admin/2fa`. `pending`: se generó el QR y falta confirmar el primer código. */
export interface EstadoDosPasos {
  enabled: boolean;
  pending: boolean;
  backupCodesLeft: number;
  /** ISO; null si no está bloqueada. */
  lockedUntil: string | null;
}

/** `POST /2fa/setup`: el enlace `otpauth://` para el QR y el secreto en texto. Se ven una sola vez. */
export interface AltaDosPasos {
  otpauthUri: string;
  secret: string;
}

/** El código de la app (6 dígitos) o uno de respaldo: ms-auth acepta uno de los dos, nunca ambos. */
export type CredencialDosPasos = { code: string } | { backupCode: string };

export interface TokenDePasoEmitido {
  stepUpToken: string;
  /** ISO. */
  expiresAt: string;
}

/** Cuántos códigos de respaldo da ms-auth al activar o regenerar. */
export const CANTIDAD_CODIGOS_RESPALDO = 10;
/** Con esta cantidad o menos se sugiere regenerar. */
export const POCOS_CODIGOS = 3;

export const SIN_CONFIGURAR = "La 2FA no está configurada en el servidor";
export const SIN_ACTIVAR = "Todavía no activaste la verificación en dos pasos. Activala en Seguridad para hacer esta acción.";

/** Sin espacios. */
export const normalizarCodigoDeApp = (texto: string): string => texto.replace(/\s+/g, "");

/** Seis dígitos, con o sin espacios en el medio (algunas apps lo muestran como «123 456»). */
export const esCodigoDeApp = (texto: string): boolean => /^\d{6}$/.test(normalizarCodigoDeApp(texto));

/** Diez letras o números, con o sin guion o espacios (`xxxxx-xxxxx`), como los que da ms-auth. */
export const pareceCodigoDeRespaldo = (texto: string): boolean => /^[a-z0-9]{10}$/i.test(texto.replace(/[\s-]+/g, ""));

/** La credencial que se manda: el código de la app sin espacios, o el de respaldo recortado (ms-auth lo normaliza). */
export function credencialDe(texto: string, deRespaldo: boolean): CredencialDosPasos {
  return deRespaldo ? { backupCode: texto.trim() } : { code: normalizarCodigoDeApp(texto) };
}

/** El secreto en grupos de 4 para copiarlo a mano en la app: «ABCD EFGH IJKL …». */
export function agruparSecreto(secreto: string): string {
  return (secreto.replace(/\s+/g, "").match(/.{1,4}/g) ?? []).join(" ");
}

/** El contenido del .txt de los códigos de respaldo: uno por línea, con qué son y cómo se usan. Sin el correo. */
export function textoCodigos(codigos: string[], generados: Date = new Date()): string {
  return [
    "Powip · códigos de respaldo de la verificación en dos pasos",
    `Generados el ${generados.toISOString().slice(0, 10)}. Cada uno sirve una sola vez.`,
    "Usalos si no tenés el teléfono. Guardalos en un lugar seguro.",
    "",
    ...codigos,
    "",
  ].join("\n");
}

interface RespuestaDosPasos {
  status?: number;
  data?: unknown;
}

const minutosDe = (segundos: unknown): number | null =>
  typeof segundos === "number" && Number.isFinite(segundos) && segundos > 0 ? Math.ceil(segundos / 60) : null;

/** El código de error de ms-auth (`{code, message, details}`); null si no hay. */
export function codigoDosPasos(error: unknown): string | null {
  const data = (error as { response?: RespuestaDosPasos } | null)?.response?.data;
  return typeof data === "object" && data !== null && typeof (data as { code?: unknown }).code === "string"
    ? (data as { code: string }).code
    : null;
}

/** El 409 `TWO_FACTOR_NOT_ENROLLED`: el superadmin todavía no activó su 2FA. */
export const esSinDosPasos = (error: unknown): boolean => codigoDosPasos(error) === "TWO_FACTOR_NOT_ENROLLED";

/**
 * Texto para la persona a partir de un error de las rutas `/api/v1/auth/admin/2fa*`. Código incorrecto es 422 y
 * bloqueo es 429 (nunca 401, que haría renovar la sesión); 503 es la 2FA sin configurar en el servidor.
 */
export function mensajeDosPasos(error: unknown): string {
  const response = (error as { response?: RespuestaDosPasos } | null)?.response;
  if (!response) return "No se pudo conectar. Probá de nuevo.";
  const data = (typeof response.data === "object" && response.data !== null ? response.data : {}) as {
    code?: unknown;
    message?: unknown;
    details?: { attemptsLeft?: unknown; retryAfterSeconds?: unknown };
  };
  const code = typeof data.code === "string" ? data.code : null;
  const details = typeof data.details === "object" && data.details !== null ? data.details : {};

  if (code === "INVALID_CODE" || (!code && response.status === 422)) {
    const quedan = typeof details.attemptsLeft === "number" && details.attemptsLeft > 0 ? details.attemptsLeft : null;
    const intentos = quedan === null ? "" : ` Te ${quedan === 1 ? "queda 1 intento" : `quedan ${quedan} intentos`}.`;
    return `El código no es válido o ya se usó.${intentos} Si la app muestra otro, probá con ese, y revisá que la hora del teléfono esté en automático.`;
  }
  if (code === "TWO_FACTOR_LOCKED" || response.status === 429) {
    const minutos = minutosDe(details.retryAfterSeconds);
    return `Demasiados códigos incorrectos seguidos: la verificación quedó bloqueada. Probá de nuevo en ${
      minutos === null ? "15 minutos" : minutos === 1 ? "1 minuto" : `${minutos} minutos`
    }.`;
  }
  if (response.status === 503) return `${SIN_CONFIGURAR}.`;
  if (code === "TWO_FACTOR_NOT_ENROLLED") return SIN_ACTIVAR;
  if (code === "TWO_FACTOR_ALREADY_ENABLED") return "La verificación en dos pasos ya está activa.";
  if (code === "TWO_FACTOR_NOT_PENDING") return "Primero tocá «Activar» para generar el código QR.";
  if (code === "TWO_FACTOR_UNREADABLE") {
    return "El servidor no puede leer tu verificación en dos pasos. Usá un código de respaldo o pedile a otro superadmin que te la resetee.";
  }
  if (esRutaInexistente(error)) return "La verificación en dos pasos todavía no está disponible en el servidor.";
  if (response.status === 403) return "Solo un superadmin puede usar la verificación en dos pasos.";
  if (response.status === 401) return "La sesión venció. Volvé a entrar.";
  if (typeof data.message === "string" && data.message.trim()) return data.message;
  return `No se pudo completar (error ${response.status ?? "desconocido"}).`;
}

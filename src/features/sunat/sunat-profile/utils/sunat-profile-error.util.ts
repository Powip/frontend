import axios from "axios";

/**
 * Body shape returned by the sunat backend's GlobalExceptionFilter, e.g.
 * { "statusCode": 409, "code": "SUNAT_PROFILE_DEFAULT_CANNOT_BE_DELETED", "message": "..." }
 */
interface SunatProfileErrorBody {
  statusCode?: number;
  code?: string;
  message?: string;
  /** 400 SUNAT_PROFILE_INVALID: one message per form field. */
  errors?: { field?: string; message?: string }[];
}

/**
 * Codes whose backend message is already specific (dates, RUCs, SUNAT code)
 * are NOT listed here on purpose: CERTIFICATE_EXPIRED, CERTIFICATE_NOT_YET_VALID,
 * CERTIFICATE_RUC_MISMATCH, SOL_CREDENTIALS_INVALID and SUNAT_PROFILE_INVALID
 * show ms-sunat's own text.
 */
const MESSAGES_BY_CODE: Record<string, string> = {
  CERTIFICATE_PASSWORD_INVALID: "La contraseña del certificado es incorrecta.",
  CERTIFICATE_INVALID: "El archivo no es un certificado digital válido (.p12 o .pfx).",
  CERTIFICATE_PARSING_FAILED: "El archivo no es un certificado digital válido (.p12 o .pfx).",
  CERTIFICATE_MISSING: "Selecciona el archivo del certificado.",
  CERTIFICATE_PASSWORD_MISSING: "Ingresa la contraseña del certificado.",
  SUNAT_PROFILE_NOT_FOUND:
    "El certificado ya no existe o fue eliminado. Refresca la página e intenta nuevamente.",
  SUNAT_RUC_LIMIT_REACHED:
    "Tu cuenta llegó al límite de RUC activos. Agrega un RUC extra (S/ 15/mes) para poder usar otro.",
  SUNAT_RUC_ALLOWANCE_UNAVAILABLE:
    "No pudimos comprobar cuántos RUC tienes pagados. Intenta de nuevo en un momento.",
  SUNAT_PROFILE_DEFAULT_CANNOT_BE_DEACTIVATED:
    "No puedes desactivar el RUC predeterminado. Marca otro como predeterminado primero.",
  SUNAT_PROFILE_DEFAULT_CANNOT_BE_DELETED:
    "No puedes eliminar el certificado predeterminado mientras tengas otros. Marca otro como predeterminado primero.",
};

/** El servidor respondió que no hay un cupo de RUC libre (402): hay que pagar un RUC extra. */
export function isRucLimitError(error: unknown): boolean {
  return (
    axios.isAxiosError<SunatProfileErrorBody>(error) &&
    error.response?.data?.code === "SUNAT_RUC_LIMIT_REACHED"
  );
}

const FALLBACK_MESSAGE = "Ocurrió un error. Intenta de nuevo en unos momentos.";

/**
 * Turns an error thrown by the replace-certificate / delete mutations into a
 * message ready to show the user, instead of leaking raw axios text such as
 * "Request failed with status code 409".
 */
export function getSunatProfileErrorMessage(error: unknown): string {
  if (axios.isAxiosError<SunatProfileErrorBody>(error)) {
    const code = error.response?.data?.code;

    if (code && code in MESSAGES_BY_CODE) {
      return MESSAGES_BY_CODE[code];
    }

    const backendMessage = error.response?.data?.message;

    if (typeof backendMessage === "string" && backendMessage.length > 0) {
      return backendMessage;
    }
  }

  return FALLBACK_MESSAGE;
}

/** Form fields of the SUNAT profile that a backend error can point at. */
export type SunatProfileErrorField =
  | "name"
  | "ruc"
  | "razonSocial"
  | "countryCode"
  | "ubigeo"
  | "address"
  | "establishmentCode"
  | "taxRegime"
  | "solUser"
  | "solPassword"
  | "certificatePassword"
  | "certificate";

const FIELD_BY_CODE: Record<string, SunatProfileErrorField> = {
  CERTIFICATE_PASSWORD_INVALID: "certificatePassword",
  CERTIFICATE_PASSWORD_MISSING: "certificatePassword",
  CERTIFICATE_INVALID: "certificate",
  CERTIFICATE_PARSING_FAILED: "certificate",
  CERTIFICATE_MISSING: "certificate",
  CERTIFICATE_EXPIRED: "certificate",
  CERTIFICATE_NOT_YET_VALID: "certificate",
  CERTIFICATE_RUC_MISMATCH: "certificate",
  SOL_CREDENTIALS_INVALID: "solPassword",
};

const KNOWN_FIELDS = new Set<string>([
  "name",
  "ruc",
  "razonSocial",
  "countryCode",
  "ubigeo",
  "address",
  "establishmentCode",
  "taxRegime",
  "solUser",
  "solPassword",
  "certificatePassword",
  "certificate",
]);

/**
 * Where to show a create / SOL-update error inside the form: the per-field
 * list of a 400 SUNAT_PROFILE_INVALID, or the one field a certificate/SOL
 * code is about. Empty when the error isn't about a field (e.g. RUC limit).
 */
export function getSunatProfileFieldErrors(
  error: unknown,
): { field: SunatProfileErrorField; message: string }[] {
  if (!axios.isAxiosError<SunatProfileErrorBody>(error)) {
    return [];
  }

  const body = error.response?.data;

  if (Array.isArray(body?.errors) && body.errors.length > 0) {
    return body.errors
      .filter(
        (item): item is { field: SunatProfileErrorField; message: string } =>
          typeof item?.field === "string" &&
          KNOWN_FIELDS.has(item.field) &&
          typeof item.message === "string",
      )
      .map(({ field, message }) => ({ field, message }));
  }

  const field = body?.code ? FIELD_BY_CODE[body.code] : undefined;

  return field ? [{ field, message: getSunatProfileErrorMessage(error) }] : [];
}

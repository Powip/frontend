import axios from "axios";

// Códigos estables que devuelve ms-sunat para las notas con aprobación.
const MESSAGES_BY_CODE: Record<string, string> = {
  CREDIT_NOTE_APPROVAL_REQUIRED:
    "Tu empresa pide aprobación de la dueña para las notas de crédito. Envía una solicitud.",
  CREDIT_NOTE_OWNER_UNAVAILABLE:
    "No pudimos confirmar quién es la dueña de la cuenta. Intenta de nuevo en unos minutos.",
  CREDIT_NOTE_APPROVAL_NOT_ENABLED: "Tu empresa no pide aprobación: emite la nota directamente.",
  CREDIT_NOTE_REQUEST_INVALID: "La solicitud no es una nota de crédito válida.",
  CREDIT_NOTE_REQUEST_NOT_FOUND: "No encontramos esa solicitud.",
  CREDIT_NOTE_REQUEST_OWNER_ONLY: "Solo la dueña de la cuenta aprueba o rechaza solicitudes.",
  CREDIT_NOTE_REQUEST_NOT_PENDING: "Esa solicitud ya fue atendida.",
  CREDIT_NOTE_REQUEST_ALREADY_OPEN: "Ese comprobante ya tiene una solicitud pendiente.",
  SUNAT_REFERENCE_DOCUMENT_NOT_FOUND: "No encontramos el comprobante original en tu empresa.",
};

export function getCreditNoteRequestErrorCode(error: unknown): string | undefined {
  return axios.isAxiosError(error)
    ? (error.response?.data as { code?: string } | undefined)?.code
    : undefined;
}

export function getCreditNoteRequestErrorMessage(error: unknown, fallback: string): string {
  const code = getCreditNoteRequestErrorCode(error);
  return (code && MESSAGES_BY_CODE[code]) || fallback;
}

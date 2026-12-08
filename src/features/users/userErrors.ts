import axios from "axios";

export const EMAIL_ALREADY_EXISTS = "EMAIL_ALREADY_EXISTS";
export const IDENTITY_DOCUMENT_ALREADY_EXISTS = "IDENTITY_DOCUMENT_ALREADY_EXISTS";

const MESSAGES: Record<string, string> = {
  [EMAIL_ALREADY_EXISTS]:
    "Ese correo ya está registrado. Usa otro correo o busca a esa persona en la lista de usuarios.",
  [IDENTITY_DOCUMENT_ALREADY_EXISTS]:
    "Ese documento de identidad ya está registrado. Revisa el número o busca a esa persona en la lista de usuarios.",
};

/** Mensaje claro para el error al crear o editar un usuario (409 por correo o documento repetido). */
export function userSaveMessage(error: unknown): string {
  if (axios.isAxiosError<unknown>(error) || (error as { response?: unknown })?.response) {
    const response = (error as { response?: { status?: number; data?: unknown } }).response;
    const data = response?.data;
    if (data && typeof data === "object") {
      const body = data as { code?: unknown; message?: unknown; errors?: unknown };
      if (typeof body.code === "string" && MESSAGES[body.code]) return MESSAGES[body.code];
      if (Array.isArray(body.errors)) {
        const list = body.errors
          .map((e: { defaultMessage?: string; message?: string }) => e.defaultMessage || e.message)
          .filter(Boolean);
        if (list.length) return list.join(". ");
      }
      if (typeof body.message === "string" && body.message) return body.message;
    } else if (typeof data === "string" && data) return data;
    if (response?.status === 409)
      return "Ya existe un usuario con esos datos (correo o documento). Revísalos e inténtalo de nuevo.";
    if (response?.status === 403) return "Tu cuenta no tiene permiso para esta acción.";
  }
  if (error instanceof Error && error.message) return error.message;
  return "Error al guardar usuario";
}

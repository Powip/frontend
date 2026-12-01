/** La misma regla que `PasswordPolicy` de ms-auth: registro, restablecer y cambiar. */
export const PASSWORD_RULE =
  "La contraseña debe tener al menos 6 caracteres, una letra minúscula y un número";

export function isValidPassword(value: string): boolean {
  return /^(?=.*[a-z])(?=.*\d).{6,}$/.test(value);
}

/** El motivo que da ms-auth en un 400 (`message` o `error`); con otra falla, el texto general. */
export function passwordErrorMessage(error: unknown, fallback: string): string {
  const response = (error as { response?: { status?: number; data?: { message?: unknown; error?: unknown } } } | null)?.response;
  if (response?.status !== 400) return fallback;
  const reason = response.data?.message ?? response.data?.error;
  return typeof reason === "string" && reason.trim() ? reason : fallback;
}

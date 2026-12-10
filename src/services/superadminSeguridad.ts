import axiosAuth from "@/lib/axiosAuth";
import type {
  AltaDosPasos,
  CredencialDosPasos,
  EstadoDosPasos,
  TokenDePasoEmitido,
} from "@/lib/superadmin/seguridad";

// FEAT-37 T5-8 — verificación en dos pasos (2FA) del superadmin en ms-auth (`/api/v1/auth/admin/2fa*`). Solo para
// superadmins. Errores propios: 422 `INVALID_CODE` (código incorrecto, con `details.attemptsLeft`), 429
// `TWO_FACTOR_LOCKED` (5 fallos = 15 minutos), 409 `TWO_FACTOR_NOT_ENROLLED` y 503 si el servidor no tiene las
// claves. Nunca devuelven 401 por un código mal escrito, así que `axiosAuth` no renueva la sesión por eso.
// Lo que devuelven (el secreto, los códigos de respaldo, el token de paso) no se loguea en ningún lado.

const base = () => `${process.env.NEXT_PUBLIC_API_USERS?.replace("/api/v1", "") || "http://localhost:8080"}/api/v1/auth/admin/2fa`;

/** Si está activa, si hay un alta a medias, cuántos códigos de respaldo quedan y si está bloqueada. */
export async function getEstadoDosPasos(): Promise<EstadoDosPasos> {
  const { data } = await axiosAuth.get(base());
  return data;
}

/** Genera un secreto nuevo (queda pendiente hasta confirmar un código). Reemplaza un alta a medias. */
export async function iniciarDosPasos(): Promise<AltaDosPasos> {
  const { data } = await axiosAuth.post(`${base()}/setup`);
  return data;
}

/** Confirma el primer código de la app: la 2FA queda activa y vuelven los 10 códigos de respaldo (se ven una vez). */
export async function activarDosPasos(code: string): Promise<{ enabled: boolean; backupCodes: string[] }> {
  const { data } = await axiosAuth.post(`${base()}/activate`, { code });
  return data;
}

/** Cambia el código (o uno de respaldo) por un token de paso de 10 minutos para las acciones con dinero. */
export async function pedirTokenDePaso(credencial: CredencialDosPasos): Promise<TokenDePasoEmitido> {
  const { data } = await axiosAuth.post(`${base()}/step-up`, credencial);
  return data;
}

/** Desactiva la 2FA propia. Devuelve el estado nuevo (`enabled: false`). */
export async function desactivarDosPasos(credencial: CredencialDosPasos): Promise<EstadoDosPasos> {
  const { data } = await axiosAuth.post(`${base()}/disable`, credencial);
  return data;
}

/** 10 códigos de respaldo nuevos; los anteriores dejan de servir. */
export async function regenerarCodigos(credencial: CredencialDosPasos): Promise<{ backupCodes: string[] }> {
  const { data } = await axiosAuth.post(`${base()}/backup-codes`, credencial);
  return data;
}

import axiosAuth from "@/lib/axiosAuth";
import type {
  AltaDosPasos,
  AudienciaTokenDePaso,
  CredencialDosPasos,
  EstadoDosPasos,
  TokenDePasoEmitido,
} from "@/lib/superadmin/seguridad";
import { CABECERA_TOKEN_DE_PASO } from "@/lib/superadmin/tokenDePaso";

// FEAT-37 T5-8 — verificación en dos pasos (2FA) del superadmin en ms-auth (`/api/v1/auth/admin/2fa*`). Solo para
// superadmins. Errores propios: 422 `INVALID_CODE` (código incorrecto, con `details.attemptsLeft`), 422
// `INVALID_PASSWORD` (contraseña, o contraseña o código en desactivar/regenerar: no dice cuál), 429 `TWO_FACTOR_LOCKED`
// (5 fallos seguidos = 15 minutos; 20 en 24 h = 24 horas), 409 `TWO_FACTOR_NOT_ENROLLED` y 503 si el servidor no tiene
// las claves. Nunca devuelven 401 por un código o una contraseña mal escritos, así que `axiosAuth` no renueva la sesión
// por eso. Lo que se manda (la contraseña) y lo que vuelve (el secreto, los códigos de respaldo, el token de paso) no
// se guarda ni se loguea en ningún lado.

const raiz = () => `${process.env.NEXT_PUBLIC_API_USERS?.replace("/api/v1", "") || "http://localhost:8080"}/api/v1/auth/admin`;
const base = () => `${raiz()}/2fa`;

/** Si está activa, si hay un alta a medias, cuántos códigos de respaldo quedan y si está bloqueada. */
export async function getEstadoDosPasos(): Promise<EstadoDosPasos> {
  const { data } = await axiosAuth.get(base());
  return data;
}

/** Genera un secreto nuevo con la contraseña actual (queda pendiente hasta confirmar un código). Reemplaza un alta a medias. */
export async function iniciarDosPasos(password: string): Promise<AltaDosPasos> {
  const { data } = await axiosAuth.post(`${base()}/setup`, { password });
  return data;
}

/** Confirma el primer código de la app: la 2FA queda activa y vuelven los 10 códigos de respaldo (se ven una vez). */
export async function activarDosPasos(code: string): Promise<{ enabled: boolean; backupCodes: string[] }> {
  const { data } = await axiosAuth.post(`${base()}/activate`, { code });
  return data;
}

/**
 * Cambia el código (o uno de respaldo) por un token de paso de 10 minutos. Por defecto para las acciones con dinero de
 * ms-subscription (el cuerpo va igual que siempre); con `"ms-auth"`, para el reset de otro superadmin.
 */
export async function pedirTokenDePaso(
  credencial: CredencialDosPasos,
  audiencia: AudienciaTokenDePaso = "ms-subscription",
): Promise<TokenDePasoEmitido> {
  const cuerpo = audiencia === "ms-subscription" ? credencial : { ...credencial, audience: audiencia };
  const { data } = await axiosAuth.post(`${base()}/step-up`, cuerpo);
  return data;
}

/** Desactiva la 2FA propia (contraseña actual + código). Devuelve el estado nuevo (`enabled: false`). */
export async function desactivarDosPasos(credencial: CredencialDosPasos, password: string): Promise<EstadoDosPasos> {
  const { data } = await axiosAuth.post(`${base()}/disable`, { ...credencial, password });
  return data;
}

/** 10 códigos de respaldo nuevos (contraseña actual + código); los anteriores dejan de servir. */
export async function regenerarCodigos(credencial: CredencialDosPasos, password: string): Promise<{ backupCodes: string[] }> {
  const { data } = await axiosAuth.post(`${base()}/backup-codes`, { ...credencial, password });
  return data;
}

/**
 * Resetea la 2FA de OTRO superadmin (perdió el teléfono). Con el código propio pide un token de paso para ms-auth
 * (`audience: "ms-auth"`; el de las acciones con dinero no sirve) y lo usa en esta sola llamada: no se guarda en
 * memoria ni se manda a ms-subscription. Mismo `requestId` = lo ya hecho.
 */
export async function resetearDosPasosDe(
  userId: string,
  cuerpo: { requestId: string; reason: string },
  credencial: CredencialDosPasos,
): Promise<{ userId: string; reset: boolean }> {
  const { stepUpToken } = await pedirTokenDePaso(credencial, "ms-auth");
  const { data } = await axiosAuth.post(`${raiz()}/users/${encodeURIComponent(userId)}/2fa/reset`, cuerpo, {
    headers: { [CABECERA_TOKEN_DE_PASO]: stepUpToken },
  });
  return data;
}

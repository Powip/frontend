import axiosAuth from "@/lib/axiosAuth";
import type {
  EstadoCambiado,
  LinkContrasenaEnviado,
  PerfilBody,
  PerfilUsuario,
  RolCambiado,
  UserSummary,
} from "@/lib/superadmin/types";

// FEAT-37 T3-4 — acciones del superadmin sobre cuentas (solo superadmin). ms-auth escribe cada una en `admin_action`
// con su requestId: repetirlo devuelve lo hecho sin aplicarlo de nuevo.

const auth = () => `${process.env.NEXT_PUBLIC_API_USERS?.replace("/api/v1", "") || "http://localhost:8080"}/api/v1/auth/admin/users`;
const id = (valor: string) => encodeURIComponent(valor);

/** Desactivar (`active: false`, corta sus sesiones) o reactivar. Con el dueño de una empresa da 409 `OWNER_USE_SUSPEND`. */
export async function cambiarEstado(
  userId: string,
  body: { requestId: string; active: boolean; reason: string },
): Promise<EstadoCambiado> {
  const { data } = await axiosAuth.post(`${auth()}/${id(userId)}/status`, body);
  return data;
}

/** Cambiar el rol por uno global. Corta sus sesiones: el rol nuevo rige al volver a entrar. */
export async function cambiarRol(
  userId: string,
  body: { requestId: string; roleName: string; reason: string },
): Promise<RolCambiado> {
  const { data } = await axiosAuth.put(`${auth()}/${id(userId)}/role`, body);
  return data;
}

/** Manda al correo de la cuenta el link para cambiar la contraseña. Como mucho uno por minuto por cuenta. */
export async function mandarLinkContrasena(userId: string, body: { requestId: string }): Promise<LinkContrasenaEnviado> {
  const { data } = await axiosAuth.post(`${auth()}/${id(userId)}/password-link`, body);
  return data;
}

/** Editar el perfil: manda solo lo que cambió. Devuelve la cuenta como la lista de usuarios. */
export async function editarPerfil(userId: string, body: PerfilBody): Promise<UserSummary> {
  const { data } = await axiosAuth.put(`${auth()}/${id(userId)}/profile`, body);
  return data;
}

/**
 * Los datos que «Editar» muestra, leídos con el permiso de superadmin (sirve con cualquier rol de la cuenta). Da los mismos
 * 409 que `PUT /profile` (`SELF`, `SUPERADMIN`, `PROTECTED`) y 404 `USER_NOT_FOUND`.
 */
export async function getPerfilUsuario(userId: string): Promise<PerfilUsuario> {
  const { data } = await axiosAuth.get(`${auth()}/${id(userId)}/profile`);
  return data;
}

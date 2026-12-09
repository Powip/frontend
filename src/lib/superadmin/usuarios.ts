// FEAT-37 T3-4 — reglas puras de las acciones del superadmin sobre usuarios. Lo imposible se muestra deshabilitado y con
// el motivo; lo que el front no puede saber (quién es superadmin: `users/summary` no lo marca) lo contesta ms-auth.
import type { UserSummary } from "./types";

/** Los roles que el panel puede poner: los globales de ms-auth, en este orden. Nunca `SYSTEM`, `SUPERADMIN` ni `CUSTOM_…`. */
export const ROLES_GLOBALES = ["USUARIO", "ADMINISTRADOR", "VENTAS", "OPERACIONES", "CALLER", "AGENTES", "COURIER"] as const;

export const MOTIVO_PROPIA = "Es tu propia cuenta";
export const MOTIVO_DUENO = "Es el dueño: usá Suspender en la ficha";
export const MOTIVO_ROL_PROPIO = "Tiene un rol propio de la empresa";

/** ms-auth compara los roles sin distinguir mayúsculas ni espacios en los bordes. */
const normal = (rol: string | null | undefined): string => (rol ?? "").trim().toUpperCase();

export const esAdministrador = (rol: string | null | undefined): boolean => normal(rol) === "ADMINISTRADOR";

/** El dueño de una empresa: un ADMINISTRADOR con empresa. Se desactiva con «Suspender» de la ficha, no desde Usuarios. */
export const esDueno = (user: UserSummary): boolean => !!user.companyId && esAdministrador(user.roleName);

/** Un rol que no es de la lista global (el de una empresa, `CUSTOM_…`): se cambia desde la empresa. Sin rol no cuenta. */
export const tieneRolPropio = (rol: string | null | undefined): boolean =>
  normal(rol) !== "" && !(ROLES_GLOBALES as readonly string[]).includes(normal(rol));

/**
 * ¿Cambiar a `nuevoRol` cambia quién administra la empresa de la cuenta? El mismo cálculo que `ownerChanged` de ms-auth:
 * la cuenta tiene empresa y (el rol actual es ADMINISTRADOR) != (el nuevo es ADMINISTRADOR).
 */
export const cambiaAdministrador = (user: UserSummary, nuevoRol: string): boolean =>
  !!user.companyId && esAdministrador(user.roleName) !== esAdministrador(nuevoRol);

/** Por qué no se ofrece cada acción en una fila; `null` = se puede. */
export interface MotivosDeFila {
  editar: string | null;
  rol: string | null;
  estado: string | null;
  link: string | null;
}

/**
 * La propia cuenta (id de la sesión): nada se ofrece. El dueño no se desactiva (reactivarlo sí). Un rol propio de la
 * empresa no se cambia. El superadmin no se deshabilita acá: sin una marca en `users/summary` no se adivina, y el 409
 * `SUPERADMIN` del servidor muestra su texto.
 */
export function motivosDeFila(user: UserSummary, sesionId: string | null | undefined): MotivosDeFila {
  if (sesionId && user.id === sesionId) {
    return { editar: MOTIVO_PROPIA, rol: MOTIVO_PROPIA, estado: MOTIVO_PROPIA, link: MOTIVO_PROPIA };
  }
  return {
    editar: null,
    rol: tieneRolPropio(user.roleName) ? MOTIVO_ROL_PROPIO : null,
    estado: user.status && esDueno(user) ? MOTIVO_DUENO : null,
    link: null,
  };
}

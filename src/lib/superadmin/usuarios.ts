// FEAT-37 T3-4 — reglas puras de las acciones del superadmin sobre usuarios. Lo imposible se muestra deshabilitado y con
// el motivo; lo que el front no puede saber (quién es superadmin: `users/summary` no lo marca) lo contesta ms-auth.
// T6-2b: también las cuentas de los KPIs de Usuarios y los permisos de un rol, leídos de la configuración real.
import { canEditInventory, getRoutePermissions, hasAdminAccess, isCourierRole, ROUTE_PERMISSIONS } from "@/config/permissions.config";
import { isCustomRole } from "./model";
import type { UserSummary } from "./types";

/** Los roles que el panel puede poner: los globales de ms-auth, en este orden. Nunca `SYSTEM`, `SUPERADMIN` ni `CUSTOM_…`. */
export const ROLES_GLOBALES = ["USUARIO", "ADMINISTRADOR", "VENTAS", "OPERACIONES", "CALLER", "AGENTES", "COURIER"] as const;

export const MOTIVO_PROPIA = "Es tu propia cuenta";
export const MOTIVO_DUENO = "Es el dueño: usá Suspender en la ficha";
export const MOTIVO_ROL_PROPIO = "Tiene un rol propio de la empresa";
export const MOTIVO_PROTEGIDA = "Cuenta protegida";
export const MOTIVO_INACTIVA = "La cuenta está desactivada";

/** ms-auth compara los roles sin distinguir mayúsculas ni espacios en los bordes. */
const normal = (rol: string | null | undefined): string => (rol ?? "").trim().toUpperCase();

export const esAdministrador = (rol: string | null | undefined): boolean => normal(rol) === "ADMINISTRADOR";

/** El dueño de una empresa: un ADMINISTRADOR con empresa. Se desactiva con «Suspender» de la ficha, no desde Usuarios. */
export const esDueno = (user: UserSummary): boolean => !!user.companyId && esAdministrador(user.roleName);

/** Los roles de sistema: ms-auth no toca esas cuentas desde el panel (409 `PROTECTED`). */
export const esRolProtegido = (rol: string | null | undefined): boolean => ["SYSTEM", "SUPERADMIN"].includes(normal(rol));

/**
 * Un rol que no es de la lista global (el de una empresa, `CUSTOM_…`): se cambia desde la empresa. Sin rol no cuenta, ni
 * `SYSTEM` / `SUPERADMIN`, que son otra cosa (cuenta protegida).
 */
export const tieneRolPropio = (rol: string | null | undefined): boolean =>
  normal(rol) !== "" && !esRolProtegido(rol) && !(ROLES_GLOBALES as readonly string[]).includes(normal(rol));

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
 * La propia cuenta (id de la sesión): nada se ofrece. Una cuenta con rol de sistema (`SYSTEM`, `SUPERADMIN`) tampoco:
 * ms-auth responde 409 `PROTECTED` a las cuatro acciones, así que se ve «Cuenta protegida» en todas (después de la propia
 * fila, que gana). El dueño no se desactiva (reactivarlo sí). Un rol propio de la empresa no se cambia. Una cuenta
 * desactivada no recibe el link. Al superadmin que no tiene ese rol no se lo deshabilita acá: sin una marca en
 * `users/summary` no se adivina, y el 409 `SUPERADMIN` del servidor muestra su texto.
 */
export function motivosDeFila(user: UserSummary, sesionId: string | null | undefined): MotivosDeFila {
  if (sesionId && user.id === sesionId) {
    return { editar: MOTIVO_PROPIA, rol: MOTIVO_PROPIA, estado: MOTIVO_PROPIA, link: MOTIVO_PROPIA };
  }
  if (esRolProtegido(user.roleName)) {
    return { editar: MOTIVO_PROTEGIDA, rol: MOTIVO_PROTEGIDA, estado: MOTIVO_PROTEGIDA, link: MOTIVO_PROTEGIDA };
  }
  return {
    editar: null,
    rol: tieneRolPropio(user.roleName) ? MOTIVO_ROL_PROPIO : null,
    estado: user.status && esDueno(user) ? MOTIVO_DUENO : null,
    link: user.status ? null : MOTIVO_INACTIVA,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// T6-2b — KPIs de Usuarios
// ---------------------------------------------------------------------------------------------------------------------

const SIETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000;

export interface KpisUsuarios {
  total: number;
  adminsVinculados: number;
  nuevos7d: number;
}

/**
 * Las tres cuentas de `users/summary` que pinta Usuarios (son conteos de filas, no dinero ni estados). «Admin vinculado»:
 * un rol de administración (`hasAdminAccess`) con empresa. «Nuevo»: creado en los últimos 7 × 24 h; una fecha posterior a
 * `now` (la cuenta se creó con la pantalla abierta) también es nueva, y una ausente o rota no cuenta.
 */
export function kpisUsuarios(usuarios: UserSummary[], now: Date): KpisUsuarios {
  const desde = now.getTime() - SIETE_DIAS_MS;
  let adminsVinculados = 0;
  let nuevos7d = 0;
  for (const u of usuarios) {
    if (hasAdminAccess(u.roleName ?? undefined) && !!u.companyId) adminsVinculados += 1;
    const creada = u.createdAt ? new Date(u.createdAt).getTime() : Number.NaN;
    if (creada >= desde) nuevos7d += 1;
  }
  return { total: usuarios.length, adminsVinculados, nuevos7d };
}

// ---------------------------------------------------------------------------------------------------------------------
// T6-2b — Permisos de un rol
// ---------------------------------------------------------------------------------------------------------------------

export interface PermisosDelRol {
  /** Pantallas que no piden un permiso del token: el rol entra (algunas piden más adentro, con su propia regla). */
  entra: string[];
  /** Pantallas que piden un permiso concreto del token: entra si su rol o la empresa le dio ese permiso a la cuenta. */
  conPermiso: string[];
  /** Pantallas que el rol no abre. */
  noEntra: string[];
  nota: string | null;
}

export const NOTA_COURIER = "El courier solo ve el almacén.";
export const NOTA_ROL_PROPIO = "Rol propio de la empresa: sus permisos los define la empresa.";
export const NOTA_SIN_ROL = "La cuenta no tiene rol asignado.";

/**
 * A qué pantallas entra un rol, leído de `ROUTE_PERMISSIONS` con las mismas funciones que usa `hasRouteAccess`: `[]` entra
 * cualquiera con sesión; `__ADMIN_ROLE__` y `__INVENTORY_ROLE__` se deciden por el rol; cualquier otro valor es un permiso
 * del token y va «con permiso». Las pantallas de plataforma (`__SUPERADMIN__`) no las da un rol sino la marca de superadmin
 * de la cuenta, así que no salen en ninguna lista. `rutas` solo existe para probar el caso `__ADMIN_ROLE__`, que hoy no
 * está en la configuración real.
 */
export function permisosDelRol(rol: string | null, rutas: Record<string, string[]> = ROUTE_PERMISSIONS): PermisosDelRol {
  if (isCourierRole(rol)) return { entra: ["/almacen"], conPermiso: [], noEntra: [], nota: NOTA_COURIER };
  const rolDeLaCuenta = rol ?? undefined;
  const resultado: PermisosDelRol = {
    entra: [],
    conPermiso: [],
    noEntra: [],
    nota: isCustomRole(rol) ? NOTA_ROL_PROPIO : rol ? null : NOTA_SIN_ROL,
  };
  for (const [ruta, pide] of Object.entries(rutas)) {
    if (pide.includes("__SUPERADMIN__")) continue;
    if (pide.length === 0) resultado.entra.push(ruta);
    else if (pide.includes("__ADMIN_ROLE__")) (hasAdminAccess(rolDeLaCuenta) ? resultado.entra : resultado.noEntra).push(ruta);
    else if (pide.includes("__INVENTORY_ROLE__")) {
      (canEditInventory({ role: rolDeLaCuenta }) ? resultado.entra : resultado.noEntra).push(ruta);
    } else resultado.conPermiso.push(ruta);
  }
  return resultado;
}

/**
 * Los permisos del token que abren una pantalla (basta uno), con la misma regla que `hasRouteAccess`: `/finanzas` también
 * se abre con `APPROVE_PAYMENTS` (solo esa pantalla). Una pantalla que la configuración no nombra no pide nada.
 */
export const permisosQuePide = (ruta: string): string[] => getRoutePermissions(ruta);

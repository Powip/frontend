import { yaSalio } from "@/components/guides-v23/solicitudes";
import { isSuperadmin } from "@/config/permissions.config";
import { isCompanyOwnerAuth } from "@/lib/shippingKeyAccess";

const ADMINISTRADORES = new Set(["ADMIN", "OWNER", "SUPERADMIN", "ADMINISTRADOR"]);

type Sesion = Parameters<typeof isCompanyOwnerAuth>[0] & {
  user?: { role?: string | null; permissions?: string[] | null; platformAdmin?: boolean | null } | null;
};

/**
 * Perfil solo Ventas: la misma regla de ms-ventas (`isSalesOnly`). El permiso del panel manda sobre el nombre del rol, y
 * quien ve finanzas no cuenta. El dueño de la cuenta nunca lo es. El servidor es quien protege la clave.
 */
export function isSalesOnlyAuth(auth: Sesion | null | undefined): boolean {
  const user = auth?.user;
  if (!user || isSuperadmin(user) || isCompanyOwnerAuth(auth)) return false;
  const permisos = user.permissions ?? [];
  if (permisos.includes("VIEW_FINANCES") || permisos.includes("PANEL_ROL_DUENO") || permisos.includes("PANEL_ROL_CONFIRMADORA")) return false;
  const rol = (user.role ?? "").toUpperCase();
  if (ADMINISTRADORES.has(rol)) return false;
  return permisos.includes("PANEL_ROL_VENDEDORA") || rol === "VENTAS";
}

/** El pedido ya salió: con guía, tracking o registro en Shalom (la regla de las solicitudes de cambio en ms-ventas). */
export function salioParaClave(order: (Parameters<typeof yaSalio>[0] & { shalomStatus?: string | null }) | null | undefined): boolean {
  return !!order && (yaSalio(order) || (!!order.shalomStatus && order.shalomStatus !== "FALLIDO"));
}

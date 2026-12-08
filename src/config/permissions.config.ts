// Permissions configuration for route-based access control

/**
 * Superadmin de la plataforma (FEAT-37 T3-1): el token de ms-auth trae `platformAdmin: true`.
 * La única lista vive en ms-auth (`SUPERADMIN_USER_IDS`); el correo ya no cuenta.
 */
export const isSuperadmin = (
  user: { platformAdmin?: boolean | null } | null | undefined,
): boolean => user?.platformAdmin === true;

// Roles que tienen acceso a configuración
const ADMIN_ROLES = [
  "ADMIN",
  "OWNER",
  "SUPERADMIN",
  "ADMINISTRADOR",
  "admin",
  "owner",
  "administrador",
];

/**
 * Map de rutas a permisos requeridos.
 * Si el array está vacío [], cualquier usuario autenticado puede acceder.
 * "__ADMIN_ROLE__" significa que se verifica el rol del usuario (ADMIN/OWNER).
 * "__INVENTORY_ROLE__" se verifica contra los roles que editan inventario (Administrador y Operaciones).
 * Cualquier otro valor es un permiso del JWT: lo tiene quien su rol (o un administrador) se lo dio.
 */
export const ROUTE_PERMISSIONS: Record<string, string[]> = {
  // Rutas operativas: accesibles para cualquier usuario autenticado
  "/dashboard": [],
  "/productos": [],
  "/inventario": [],
  // Modo almacén (FEAT-24 H6): entra cualquiera con sesión, como Inventario. Cada pantalla pide lo suyo:
  // picking con los permisos de Operaciones y recibir con el rol que edita inventario o el rol Almacén.
  "/almacen": [],
  // Compras: dan de alta stock con costo, así que van con la edición de inventario (Administrador y
  // Operaciones, los únicos roles que las registran en prod). El inventario en sí se sigue viendo.
  "/compras": ["__INVENTORY_ROLE__"],
  "/registrar-compra": ["__INVENTORY_ROLE__"],
  "/ventas": [],
  "/comercial/ventas-chat": [],
  "/cotizaciones": [],
  "/leads-comerciales": ["VIEW_LEADS", "MANAGE_LEADS", "MANAGE_LEAD_TYPES"],
  "/metricas/leads": ["VIEW_LEADS", "MANAGE_LEADS"],
  "/registrar-venta": [],
  "/operaciones": [],
  "/centro-envios": [],
  "/seguimiento": [],
  // Finanzas: se abre con el permiso VIEW_FINANCES, así un administrador puede delegarlo a quien
  // quiera. Hoy solo lo tiene el rol Administrador: a CALLER se le quitó en la base de datos
  // (2026-11-10), que era lo que antes obligaba a decidir esto por rol. AuthGuard lo aplica a
  // /finanzas y a todas sus subrutas, y el sidebar oculta el enlace con este mismo mapa.
  "/finanzas": ["VIEW_FINANCES"],
  "/clientes": [],
  "/proveedores": [],
  "/usuarios": [],
  "/couriers": [],
  "/atencion-cliente": [],
  "/facturacion": [],
  "/partners/admin/solicitudes": ["PARTNERS_VIEW"],
  "/partners/admin": ["__SUPERADMIN__"],
  "/partners": [],
  // Publicidad v2.2 authorizes its capabilities from the live role matrix.
  "/publicidad": [],
  // Métricas: accesibles para cualquier usuario autenticado
  "/metricas/ventas": [],
  "/metricas/inventario": [],
  "/metricas/operaciones": [],
  "/metricas/seguimientos": [],
  "/metricas/atencion-cliente": [],
  "/metricas/call-center": [],
  "/metricas/couriers": [],
  "/metricas/clientes": [],
  "/metricas/superadmin": ["__SUPERADMIN__"],
  // Configuración: accesible para todos los autenticados.
  // Las sub-páginas (tiendas, etc.) manejan su propio guard por rol.
  "/configuracion": [],
  // Módulo Equipo: lo abre ms-ventas (GET /equipo/acceso, lista TEAM_MODULE_ACCESS_EMAILS), no un permiso.
  "/equipo": [],
  // Administración financiera (gastos, utilidad, capital, flujo…): mismo permiso que Finanzas. Antes solo
  // se ocultaba en el sidebar y el layout ya pedía VIEW_FINANCES.
  "/administracion": ["VIEW_FINANCES"],
  "/superadmin": ["__SUPERADMIN__"],
};

// Map sidebar items to required permissions
export const SIDEBAR_ITEMS_PERMISSIONS: Record<string, string> = {
  Dashboard: "",
  "Crear Productos": "",
  Almacén: "",
  Ventas: "",
  "Ventas por chat": "",
  Cotizaciones: "",
  "Registrar venta": "",
  Operaciones: "",
  Seguimiento: "",
  Finanzas: "",
  Clientes: "",
  Proveedores: "",
  Usuarios: "",
  Couriers: "",
  Configuración: "",
  "Atención al cliente": "",
  Facturación: "",
  Partners: "",
  Publicidad: "",
  "Partners Admin": "VIEW_PARTNERS_ADMIN",
  "Super Admin": "VIEW_SUPER_ADMIN",
};

// Helper function to check if user has required permission
export const hasPermission = (
  userPermissions: string[] | undefined,
  requiredPermission: string,
): boolean => {
  if (!requiredPermission || requiredPermission === "") return true;
  return userPermissions?.includes(requiredPermission) ?? false;
};

// Helper function to check if user has any of the required permissions
export const hasAnyPermission = (
  userPermissions: string[] | undefined,
  requiredPermissions: string[],
): boolean => {
  if (!requiredPermissions.length) return true; // Sin restricción → acceso libre
  return requiredPermissions.some((p) => hasPermission(userPermissions, p));
};

// Verificar si el usuario es admin para rutas de configuración
export const hasAdminAccess = (role?: string): boolean => {
  if (!role) return false;
  return ADMIN_ROLES.includes(role);
};

// Get required permissions for a route
export const getRoutePermissions = (pathname: string): string[] => {
  // APPROVE_PAYMENTS («Aprobar pagos» en un rol personalizado) abre solo la pantalla /finanzas, no sus
  // subrutas. Sin VIEW_FINANCES esa pantalla muestra únicamente la cola de pagos por validar.
  if (pathname === "/finanzas" || pathname === "/finanzas/") return ["VIEW_FINANCES", "APPROVE_PAYMENTS"];
  const route = Object.keys(ROUTE_PERMISSIONS).find(
    (route) => pathname === route || pathname.startsWith(route + "/"),
  );
  return route ? ROUTE_PERMISSIONS[route] : [];
};

export interface RouteAccessUser {
  email?: string;
  role?: string;
  permissions?: string[];
  /** Superadmin de la plataforma: dato del token de ms-auth (FEAT-37 T3-1). */
  platformAdmin?: boolean;
}

// Rol que edita el inventario además del Administrador. Decisión de Octa (2026-11-10), respaldada con
// prod (90 días): solo Administrador y Operaciones hicieron ajustes manuales de stock y compras.
// Es por ROL y no por permiso: CALLER tiene MANAGE_INVENTORY y VIEW_FINANCES y no debe heredarlos.
const hasInventoryRole = (role?: string): boolean => role?.trim().toUpperCase() === "OPERACIONES";

/** ¿Puede editar el inventario (ajustes, mermas, transferencias, importar Excel, compras)? */
export const canEditInventory = (user?: RouteAccessUser): boolean =>
  !!user && (isSuperadmin(user) || hasAdminAccess(user.role) || hasInventoryRole(user.role));

/**
 * ¿Puede ver el costo de los productos (`priceBase`, "Precio Compra")? Los ven Administrador y
 * Operaciones, que son quienes registran compras. Ventas, CALLER, Agentes, Usuario y los roles
 * personalizados no. Un solo lugar para cambiar la regla.
 */
export const canSeeProductCosts = (user?: RouteAccessUser): boolean => canEditInventory(user);

/**
 * FEAT-32 M3 (spec §6.13, `promociones.gestionar`) — ¿puede crear, editar, pausar o eliminar promociones?
 * Administrador u Operaciones, igual que ms-ventas (`canManagePromos` de `src/promos/promo-access.ts`).
 */
export const canManagePromotions = (user?: RouteAccessUser): boolean => canEditInventory(user);

/**
 * FEAT-32 M5 (spec §7.15) — ¿puede crear y editar packs y aprobar los de creadoras? Administrador u Operaciones,
 * igual que ms-products (escribir en `/packs`).
 */
export const canManagePacks = (user?: RouteAccessUser): boolean => canEditInventory(user);

/**
 * FEAT-24 H8-D5 — rol COURIER: el personal del courier, con su almacén asignado. Su portal es /almacen: ve el
 * stock, cuenta, recibe traslados y ve la conciliación de su almacén. Todo lo demás se le cierra (menú y
 * rutas): el backend igual valida, pero las rutas viejas siguen la regla de H6 y le dejarían ver todo.
 */
export const COURIER_ROLE = "COURIER";
export const COURIER_HOME = "/almacen";
export const isCourierRole = (role?: string | null): boolean =>
  role?.trim().toUpperCase() === COURIER_ROLE;

const underRoute = (pathname: string, route: string) =>
  pathname === route || pathname.startsWith(`${route}/`);
// Dentro del modo almacén, lo que no es suyo: consultar el catálogo entero, picking, compras y devoluciones.
const COURIER_BLOCKED_ROUTES = [
  "/almacen/consultar",
  "/almacen/picking",
  "/almacen/recibir/compras",
  "/almacen/recibir/devoluciones",
];
// Avisos de la cuenta (sin plan, suspendida): el gate de suscripción también puede llevarlo ahí.
const COURIER_ROUTES = [COURIER_HOME, "/sin-plan", "/cuenta-suspendida"];

/** ¿El courier puede abrir esta ruta? Solo su portal (/almacen, sin lo que no le toca) y los avisos de la cuenta. */
export const isCourierRoute = (pathname: string): boolean =>
  COURIER_ROUTES.some((route) => underRoute(pathname, route)) &&
  !COURIER_BLOCKED_ROUTES.some((route) => underRoute(pathname, route));

/** Pestaña de notificaciones por WhatsApp (Configuración › WhatsApp): menú, tarjeta, campanita y ruta. */
export const WHATSAPP_TAB_ROUTE = "/configuracion/whatsapp";

/**
 * Misma regla que CRM_ACCESS_EMAILS en ms-crm: lista de correos separada por comas; sin variable (o vacía)
 * solo entra joel@aranni.com.pe y "*" la abre a todos. Orden de Jairo (26-nov). Solo oculta la pestaña:
 * los avisos automáticos, el envío de comprobantes y las integraciones no dependen de esta lista.
 */
export const DEFAULT_WHATSAPP_ACCESS_EMAILS = "joel@aranni.com.pe";

export const canSeeWhatsAppTab = (
  email?: string | null,
  raw: string | undefined = process.env.NEXT_PUBLIC_WHATSAPP_ACCESS_EMAILS,
): boolean => {
  const list = (raw?.trim() ? raw : DEFAULT_WHATSAPP_ACCESS_EMAILS)
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (list.includes("*")) return true;
  return !!email && list.includes(email.trim().toLowerCase());
};

/** Módulo Repartidor (item 140): «Links repartidores» y «Códigos de entrega» (menú, rutas y pantallas). */
export const DELIVERY_MODULE_ROUTES = [
  "/operaciones/links-repartidores",
  "/operaciones/codigos-entrega",
];

/**
 * Misma regla que canSeeWhatsAppTab: lista de correos separada por comas; sin variable (o vacía) solo entra
 * joel@aranni.com.pe y "*" la abre a todos. Orden de Jairo (2-dic). ms-ventas aplica la misma lista
 * (DELIVERY_MODULE_ACCESS_EMAILS) a los endpoints de gestión; el portal público del repartidor no se restringe.
 */
export const DEFAULT_DELIVERY_MODULE_ACCESS_EMAILS = "joel@aranni.com.pe";

export const canSeeDeliveryModule = (
  email?: string | null,
  raw: string | undefined = process.env.NEXT_PUBLIC_DELIVERY_MODULE_ACCESS_EMAILS,
): boolean => {
  const list = (raw?.trim() ? raw : DEFAULT_DELIVERY_MODULE_ACCESS_EMAILS)
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (list.includes("*")) return true;
  return !!email && list.includes(email.trim().toLowerCase());
};

/**
 * Módulo Equipo (cuotas, comisiones, campañas y notas al equipo). Quién lo ve no se decide aquí: lo dice
 * ms-ventas en GET /equipo/acceso (lista TEAM_MODULE_ACCESS_EMAILS), sin variable en Vercel. El menú se
 * oculta si esa llamada falla o responde que no (useEquipoAcceso), y las pantallas muestran el 403.
 */
export const TEAM_MODULE_ROUTE = "/equipo";

/**
 * Entrega validada (7-dic): «Entregas por validar» y el modo de revisión. Misma regla que canSeeDeliveryModule con su
 * propia variable (NEXT_PUBLIC_DELIVERY_REVIEW_ACCESS_EMAILS); sin variable o vacía solo joel@aranni.com.pe. ms-ventas
 * aplica la misma lista (DELIVERY_REVIEW_ACCESS_EMAILS) a /delivery-links/settings, /reviews y /deposits.
 */
export const DELIVERY_REVIEW_ROUTE = "/operaciones/entregas-por-validar";
export const DEFAULT_DELIVERY_REVIEW_ACCESS_EMAILS = "joel@aranni.com.pe";

export const canSeeDeliveryReview = (
  email?: string | null,
  raw: string | undefined = process.env.NEXT_PUBLIC_DELIVERY_REVIEW_ACCESS_EMAILS,
): boolean => {
  const list = (raw?.trim() ? raw : DEFAULT_DELIVERY_REVIEW_ACCESS_EMAILS)
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (list.includes("*")) return true;
  return !!email && list.includes(email.trim().toLowerCase());
};

/** Marca del rastreo (logo, colores, nombre y dominio propio): pantalla en Configuración. */
export const TRACKING_BRAND_ROUTE = "/configuracion/rastreo-marca";

/**
 * Módulo en prueba: misma regla que canSeeDeliveryModule (lista de correos separada por comas; sin variable o
 * vacía solo entra joel@aranni.com.pe y "*" la abre a todos). ms-ventas aplica la misma lista
 * (TRACKING_BRAND_ACCESS_EMAILS) a sus endpoints. El rastreo público no depende de esta lista.
 */
export const DEFAULT_TRACKING_BRAND_ACCESS_EMAILS = "joel@aranni.com.pe";

export const canSeeTrackingBrand = (
  email?: string | null,
  raw: string | undefined = process.env.NEXT_PUBLIC_TRACKING_BRAND_ACCESS_EMAILS,
): boolean => {
  const list = (raw?.trim() ? raw : DEFAULT_TRACKING_BRAND_ACCESS_EMAILS)
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (list.includes("*")) return true;
  return !!email && list.includes(email.trim().toLowerCase());
};

export const hasRouteAccess = (pathname: string, user: RouteAccessUser | undefined): boolean => {
  // Van antes que superadmin a propósito: los demás superadmins tampoco ven estas pestañas.
  if (underRoute(pathname, WHATSAPP_TAB_ROUTE) && !canSeeWhatsAppTab(user?.email)) return false;
  if (
    DELIVERY_MODULE_ROUTES.some((route) => underRoute(pathname, route)) &&
    !canSeeDeliveryModule(user?.email)
  )
    return false;
  if (underRoute(pathname, DELIVERY_REVIEW_ROUTE) && !canSeeDeliveryReview(user?.email))
    return false;
  if (underRoute(pathname, TRACKING_BRAND_ROUTE) && !canSeeTrackingBrand(user?.email)) return false;
  if (isSuperadmin(user)) return true;
  if (isCourierRole(user?.role)) return isCourierRoute(pathname);
  const requiredPermissions = getRoutePermissions(pathname);
  if (requiredPermissions.includes("__ADMIN_ROLE__")) return hasAdminAccess(user?.role);
  if (requiredPermissions.includes("__INVENTORY_ROLE__")) return canEditInventory(user);
  return hasAnyPermission(user?.permissions, requiredPermissions);
};

// Rutas por permiso cuyo enlace del sidebar se oculta a quien no puede abrirlas.
const SIDEBAR_HIDDEN_WITHOUT_ACCESS = [
  "/finanzas",
  "/administracion",
  WHATSAPP_TAB_ROUTE,
  ...DELIVERY_MODULE_ROUTES,
  TEAM_MODULE_ROUTE,
  DELIVERY_REVIEW_ROUTE,
  TRACKING_BRAND_ROUTE,
];

/**
 * ¿El sidebar debe ocultar el enlace de esta ruta a quien no puede abrirla? Sí para las que se deciden
 * por rol y para las de finanzas (por permiso). No se aplica a todas las rutas con permisos a propósito:
 * Leads y otros enlaces del sidebar ya se deciden con sus propias capacidades.
 */
export const isAccessGatedRoute = (pathname: string): boolean =>
  getRoutePermissions(pathname).some((p) => p === "__ADMIN_ROLE__" || p === "__INVENTORY_ROLE__") ||
  SIDEBAR_HIDDEN_WITHOUT_ACCESS.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );

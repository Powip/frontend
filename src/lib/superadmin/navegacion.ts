/**
 * Navegación del superadmin (FEAT-37 T6-1): las 23 secciones del menú lateral,
 * el título de la barra superior y los roles de «Ver como».
 *
 * Módulo puro: no importa React ni lucide. Los íconos son el NOMBRE del ícono
 * de lucide-react; el menú los traduce a componentes.
 *
 * Fuente: `NAV`, `ROLES` y `TITLES` de `powip_superadmin_mockup.html`
 * (líneas 562–601). Las rutas de hoy se conservan.
 */

export type ClaveSeccion =
  | "dashboard"
  | "adquisicion"
  | "activacion"
  | "seguimiento"
  | "empresas"
  | "oportunidades"
  | "operacion"
  | "partners"
  | "finanzas"
  | "unit"
  | "usuarios"
  | "suscripciones"
  | "facturacion"
  | "equipo"
  | "integraciones"
  | "marketplace"
  | "campanas"
  | "agentes"
  | "soporte"
  | "reportes"
  | "logs"
  | "config"
  | "auditoria";

/** Nombres de ícono de lucide-react que usa el menú. */
export type IconoSeccion =
  | "LayoutGrid"
  | "Target"
  | "LogIn"
  | "Activity"
  | "Building2"
  | "TrendingUp"
  | "Package"
  | "Link2"
  | "DollarSign"
  | "Users"
  | "RefreshCw"
  | "FileText"
  | "Shield"
  | "Plug"
  | "Store"
  | "Mail"
  | "Bot"
  | "HelpCircle"
  | "Download"
  | "List"
  | "Settings"
  | "ShieldCheck";

export type InsigniaSeccion = "Live" | "Canal" | "Nuevo";

export interface SeccionSa {
  clave: ClaveSeccion;
  href: string;
  etiqueta: string;
  icono: IconoSeccion;
  insignia?: InsigniaSeccion;
  /** Título de la barra superior. */
  titulo: string;
  /** Línea chica bajo el título. */
  subtitulo: string;
  /** Sale del superadmin (se abre con su propio armazón). */
  externa?: boolean;
}

/** Las 23 entradas, en el orden del `NAV` del mockup. */
export const SECCIONES_SA: readonly SeccionSa[] = [
  {
    clave: "dashboard",
    href: "/superadmin",
    etiqueta: "Dashboard",
    icono: "LayoutGrid",
    titulo: "Dashboard Super Administrador",
    subtitulo: "Centro de control de todo el ecosistema Powip",
  },
  {
    clave: "adquisicion",
    href: "/superadmin/crm",
    etiqueta: "Adquisición",
    icono: "Target",
    insignia: "Live",
    titulo: "Adquisición Web",
    subtitulo: "Leads y pagos que llegan por la web — para abordar al momento",
  },
  {
    clave: "activacion",
    href: "/superadmin/altas",
    etiqueta: "Activación / Alta",
    icono: "LogIn",
    titulo: "Activación / Alta",
    subtitulo: "Onboarding unificado hasta activar el negocio",
  },
  {
    clave: "seguimiento",
    href: "/superadmin/seguimiento",
    etiqueta: "Seguimiento",
    icono: "Activity",
    titulo: "Seguimiento",
    subtitulo: "Gestión de leads y cuentas activas — qué tocar hoy",
  },
  {
    clave: "empresas",
    href: "/superadmin/clientes",
    etiqueta: "Empresas",
    icono: "Building2",
    titulo: "Empresas",
    subtitulo: "Gestión y estado de todos los negocios activos en Powip",
  },
  {
    clave: "oportunidades",
    href: "/superadmin/oportunidades",
    etiqueta: "Oportunidades",
    icono: "TrendingUp",
    titulo: "Oportunidades",
    subtitulo: "Upsell, recaudo, couriers y alertas de toda la red",
  },
  {
    clave: "operacion",
    href: "/superadmin/operacion",
    etiqueta: "Operación de Red",
    icono: "Package",
    titulo: "Operación de Red",
    subtitulo: "Caja COD, SUNAT global y fraude de toda la red",
  },
  {
    clave: "partners",
    href: "/partners/admin",
    etiqueta: "Partners",
    icono: "Link2",
    insignia: "Canal",
    titulo: "Partners",
    subtitulo: "Programa de referidos — canal de adquisición",
    externa: true,
  },
  {
    clave: "finanzas",
    href: "/superadmin/ingresos",
    etiqueta: "Finanzas POWIP",
    icono: "DollarSign",
    titulo: "Finanzas POWIP",
    subtitulo: "Cómo vamos este mes y con cuánto cerramos",
  },
  {
    clave: "unit",
    href: "/superadmin/unit-economics",
    etiqueta: "Unit Economics",
    icono: "Activity",
    titulo: "Unit Economics",
    subtitulo: "CAC, LTV, margen por cliente y costo de servir",
  },
  {
    clave: "usuarios",
    href: "/superadmin/usuarios",
    etiqueta: "Usuarios",
    icono: "Users",
    titulo: "Usuarios",
    subtitulo: "Permisos, roles y acceso global de la plataforma",
  },
  {
    clave: "suscripciones",
    href: "/superadmin/suscripciones",
    etiqueta: "Suscripciones",
    icono: "RefreshCw",
    titulo: "Suscripciones",
    subtitulo: "Gestión y monitoreo de todas las suscripciones",
  },
  {
    clave: "facturacion",
    href: "/superadmin/facturacion",
    etiqueta: "Facturación",
    icono: "FileText",
    titulo: "Facturación",
    // El del mockup («Comprobantes, guías y notas de crédito SUNAT») no
    // corresponde a esta sección: son las facturas de Powip a sus clientes.
    subtitulo: "Facturas de Powip a sus clientes y cobranza",
  },
  {
    clave: "equipo",
    href: "/superadmin/equipo",
    etiqueta: "Equipo & Permisos",
    icono: "Shield",
    titulo: "Equipo & Permisos",
    subtitulo: "Roles internos y qué puede ver cada quien",
  },
  {
    clave: "integraciones",
    href: "/superadmin/integraciones",
    etiqueta: "Integraciones",
    icono: "Plug",
    titulo: "Integraciones",
    subtitulo: "Estado de conexiones e infraestructura",
  },
  {
    clave: "marketplace",
    href: "/superadmin/marketplace",
    etiqueta: "Marketplace",
    icono: "Store",
    titulo: "Marketplace",
    subtitulo: "Partners, apps y couriers integrados",
  },
  {
    clave: "campanas",
    href: "/superadmin/campanas",
    etiqueta: "Campañas",
    icono: "Mail",
    titulo: "Campañas",
    subtitulo: "Broadcast segmentado por WhatsApp y email",
  },
  {
    clave: "agentes",
    href: "/superadmin/agentes",
    etiqueta: "Agentes IA",
    icono: "Bot",
    insignia: "Nuevo",
    titulo: "Agentes IA",
    subtitulo: "Automatización y asistentes inteligentes",
  },
  {
    clave: "soporte",
    href: "/superadmin/soporte",
    etiqueta: "Soporte",
    icono: "HelpCircle",
    titulo: "Soporte",
    subtitulo: "Tickets, CSAT y experiencia de clientes",
  },
  {
    clave: "reportes",
    href: "/superadmin/reportes",
    etiqueta: "Reportes",
    icono: "Download",
    titulo: "Reportes",
    subtitulo: "Centro de descargas y reportes programados",
  },
  {
    clave: "logs",
    href: "/superadmin/logs",
    etiqueta: "Logs del sistema",
    icono: "List",
    titulo: "Logs del sistema",
    subtitulo: "Registro técnico de eventos",
  },
  {
    clave: "config",
    href: "/superadmin/configuracion",
    etiqueta: "Configuración",
    icono: "Settings",
    titulo: "Configuración",
    subtitulo: "Ajustes globales de la plataforma",
  },
  {
    clave: "auditoria",
    href: "/superadmin/historial",
    etiqueta: "Auditoría",
    icono: "ShieldCheck",
    titulo: "Auditoría",
    subtitulo: "Trazabilidad de acciones sensibles",
  },
];

/* ───────────────────────── «Ver como» ───────────────────────── */

export type RolVerComo = "super" | "ventas" | "soporte" | "onboarding" | "finanzas" | "csm";

export const ROLES_VER_COMO: Record<RolVerComo, { etiqueta: string; secciones: "*" | ClaveSeccion[] }> = {
  super: { etiqueta: "Super Admin", secciones: "*" },
  ventas: { etiqueta: "Ventas / Comercial", secciones: ["dashboard", "adquisicion", "seguimiento", "partners"] },
  soporte: { etiqueta: "Soporte", secciones: ["dashboard", "soporte", "empresas"] },
  onboarding: { etiqueta: "Onboarding", secciones: ["dashboard", "empresas", "seguimiento", "integraciones"] },
  finanzas: { etiqueta: "Finanzas", secciones: ["dashboard", "finanzas", "unit", "facturacion", "suscripciones"] },
  csm: { etiqueta: "CSM / Postventa", secciones: ["dashboard", "seguimiento", "empresas", "oportunidades"] },
};

/** ¿El rol elegido en «Ver como» ve esta sección? */
export function puedeVer(rol: RolVerComo, clave: ClaveSeccion): boolean {
  const { secciones } = ROLES_VER_COMO[rol];
  return secciones === "*" || secciones.includes(clave);
}

/** Valida lo que viene de `localStorage` o de la URL. */
export function esRolVerComo(valor: unknown): valor is RolVerComo {
  return typeof valor === "string" && Object.prototype.hasOwnProperty.call(ROLES_VER_COMO, valor);
}

/* ───────────────────────── Ruta → sección ───────────────────────── */

/**
 * Rutas que no están en el menú pero cuelgan de una sección. `titulo` y
 * `subtitulo` son opcionales: sin ellos se usan los de la sección.
 */
const RUTAS_EXTRA: ReadonlyArray<{ href: string; clave: ClaveSeccion; titulo?: string; subtitulo?: string }> = [
  {
    href: "/superadmin/seguridad",
    clave: "config",
    titulo: "Seguridad",
    subtitulo: "Verificación en dos pasos de tu cuenta",
  },
  { href: "/superadmin/plataforma", clave: "integraciones" },
];

const DASHBOARD = SECCIONES_SA[0];

/** `/superadmin` solo coincide exacto; el resto, igual o con `/` detrás. */
function coincide(href: string, ruta: string): boolean {
  if (ruta === href) return true;
  if (href === DASHBOARD.href) return false;
  return ruta.startsWith(`${href}/`);
}

interface Candidata {
  href: string;
  seccion: SeccionSa;
  titulo?: string;
  subtitulo?: string;
}

const CANDIDATAS: readonly Candidata[] = [
  ...SECCIONES_SA.map((seccion): Candidata => ({ href: seccion.href, seccion })),
  ...RUTAS_EXTRA.map((extra): Candidata => {
    const seccion = SECCIONES_SA.find((s) => s.clave === extra.clave) ?? DASHBOARD;
    return { href: extra.href, seccion, titulo: extra.titulo, subtitulo: extra.subtitulo };
  }),
];

/**
 * La sección activa de una ruta y el título a mostrar en la barra superior.
 * Gana la `href` más larga. Una ruta que no es de ninguna sección cae en el
 * dashboard.
 */
export function seccionDe(pathname: string): { seccion: SeccionSa; titulo: string; subtitulo: string } {
  const sinAdornos = pathname.split(/[?#]/)[0];
  const ruta = sinAdornos.length > 1 ? sinAdornos.replace(/\/+$/, "") : sinAdornos;

  let mejor: Candidata = { href: "", seccion: DASHBOARD };
  for (const c of CANDIDATAS) {
    if (coincide(c.href, ruta) && c.href.length > mejor.href.length) mejor = c;
  }

  return {
    seccion: mejor.seccion,
    titulo: mejor.titulo ?? mejor.seccion.titulo,
    subtitulo: mejor.subtitulo ?? mejor.seccion.subtitulo,
  };
}

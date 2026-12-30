import {
  Bell,
  Boxes,
  CalendarDays,
  ChartColumn,
  Clock,
  Eye,
  FileText,
  Megaphone,
  MessageSquare,
  Phone,
  Settings,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

/** Grupos del menú de Ventas por chat (documentación v16, capítulo 5), en orden. */
export const CRM_GROUPS = ["Hoy", "Qué vendemos", "Automático", "Resultados", "Ajustes"] as const;
export type CrmGroup = (typeof CRM_GROUPS)[number];

export interface VentasChatTab {
  label: string;
  href: string;
  /** Ícono de la pantalla en el menú lateral y en el selector «Pantalla» del celular. */
  icon: LucideIcon;
  /** Grupo del menú (capítulo 5 de la v16). */
  group: CrmGroup;
  /** Solo la ven los administradores (pantallas de supervisor y configuración). */
  adminOnly?: boolean;
  /** Etiqueta «Nuevo» del menú (cap. 5.1) hasta esta fecha (30 días [ASUMIDO]). */
  badge?: string;
  badgeUntil?: string;
}

// CRM v19 (cap. 5.1): «Nuevo» por 30 días [ASUMIDO] desde el despliegue; fecha fija hasta que haya fecha de subida.
const NUEVO = { badge: "Nuevo", badgeUntil: "2027-01-31T23:59:59-05:00" } as const;

/** Raíz del módulo: el CRM es un módulo más del menú lateral de Powip. */
export const VENTAS_CHAT_ROOT = "/comercial/ventas-chat";

/** Pestaña de Pau: solo se muestra con Pau pagado (add-on crm_pau). */
export const PAU_TAB_HREF = "/comercial/ventas-chat/pau";

// Orden y grupos de la v16 (capítulo 5). «Ventas» no es pantalla del CRM: vive en Comercial › Ventas del Core.
export const VENTAS_CHAT_TABS: VentasChatTab[] = [
  { label: "Bandeja", href: "/comercial/ventas-chat/bandeja", icon: MessageSquare, group: "Hoy" },
  { label: "Llamadas", href: "/comercial/ventas-chat/llamadas", icon: Phone, group: "Hoy" },
  { label: "Agenda", href: "/comercial/ventas-chat/agenda", icon: CalendarDays, group: "Hoy" },
  { label: "Embudo", href: "/comercial/ventas-chat/embudo", icon: ChartColumn, group: "Hoy" },
  { label: "Rompe vistos", href: "/comercial/ventas-chat/rompe-vistos", icon: Clock, group: "Hoy", ...NUEVO },
  // v19 (cap. 5.1, orden del mockup): Productos en venta (Nuevo) · Guion y material · Objeciones y respuestas · Ficha de venta.
  // v16 capítulo 15: la ve todo el equipo; la cambia supervisora o administradora.
  { label: "Productos en venta", href: "/comercial/ventas-chat/productos", icon: Boxes, group: "Qué vendemos", ...NUEVO },
  // La vendedora también entra: ve y agrega material de venta; el guion solo lo edita la administradora.
  { label: "Guion y material", href: "/comercial/ventas-chat/guion", icon: FileText, group: "Qué vendemos" },
  {
    // v16 (tabla 2.1): misma pantalla, nombre más claro.
    label: "Objeciones y respuestas",
    href: "/comercial/ventas-chat/objeciones",
    icon: TriangleAlert,
    group: "Qué vendemos",
    adminOnly: true,
  },
  // v19 (cap. 34.2): ícono de ojo para que no se repita la caja de Productos en venta.
  { label: "Ficha de venta", href: "/comercial/ventas-chat/ficha", icon: Eye, group: "Qué vendemos" },
  { label: "Seguimientos", href: "/comercial/ventas-chat/seguimientos", icon: Bell, group: "Automático" },
  { label: "Difusiones", href: "/comercial/ventas-chat/difusiones", icon: Megaphone, group: "Automático" },
  { label: "Pau", href: PAU_TAB_HREF, icon: Sparkles, group: "Automático" },
  { label: "Equipo", href: "/comercial/ventas-chat/equipo", icon: Users, group: "Resultados", adminOnly: true },
  { label: "Auditoría", href: "/comercial/ventas-chat/auditoria", icon: ShieldCheck, group: "Resultados", adminOnly: true },
  // v16 capítulo 6: quién atiende qué (persona × tiendas × colas).
  { label: "Equipo y colas", href: "/comercial/ventas-chat/colas", icon: UsersRound, group: "Ajustes", adminOnly: true, ...NUEVO },
  { label: "Ajustes", href: "/comercial/ventas-chat/ajustes", icon: Settings, group: "Ajustes", adminOnly: true },
];

/** Ajustes: además del admin, entra quien tiene «Descargar la base de clientes» (solo ve esa tarjeta). */
export const AJUSTES_TAB_HREF = "/comercial/ventas-chat/ajustes";

/** Pantallas que ve este usuario: las de administración solo el admin y Pau solo con Pau pagado. */
export function visibleCrmTabs({
  isAdmin,
  pauPaid,
  canExport = false,
}: {
  isAdmin: boolean;
  pauPaid: boolean;
  canExport?: boolean;
}): VentasChatTab[] {
  return VENTAS_CHAT_TABS.filter(
    (t) => (!t.adminOnly || isAdmin || (canExport && t.href === AJUSTES_TAB_HREF)) && (t.href !== PAU_TAB_HREF || pauPaid),
  );
}

/** Pantalla activa: la ruta exacta o una subruta suya. */
export function isCrmTabActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

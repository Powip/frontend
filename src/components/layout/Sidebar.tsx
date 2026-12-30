"use client";
import Image from "next/image";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { PAGINAS_FUERA_DE_MENU, SECCIONES_ADMIN } from "@/app/administracion/_components/secciones";
import Link from "next/link";
import { useState, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getCommercialLeadCapabilities } from "@/services/commercialLeadsService";
import { adsGet, type AdsSettings } from "@/services/advertisingV22Service";
import { getLiveAvailability } from "@/lib/liveAvailability";
import { useTheme } from "next-themes";
import {
  Bot,
  Menu,
  Sun,
  Moon,
  LogOut,
  LayoutDashboard,
  Package,
  ShoppingCart,
  FileText,
  Users,
  Building2,
  Link2,
  Truck,
  UserCog,
  DollarSign,
  BarChart,
  BarChart2,
  Headphones,
  Settings,
  Tags,
  MapPin,
  PackagePlus,
  ShieldCheck,
  History,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileSpreadsheet,
  Wallet,
  Zap,
  Megaphone,
  Landmark,
  BadgeCheck,
  Handshake,
  LayoutList,
  Plug,
  Radio,
  MessageCircle,
  ScanLine,
  Smartphone,
  Barcode,
  BadgeDollarSign,
  Trophy,
  Target,
  StickyNote,
  SlidersHorizontal,
  TrendingUp,
  PiggyBank,
} from "lucide-react";

import { Button } from "../ui/button";
import { Badge } from "@/components/ui/badge";
import { InventoryAlertsBadge } from "@/components/inventory/reports/InventoryAlertsBadge";
import { QuotationsToConvertBadge } from "@/components/quotations/QuotationsToConvertBadge";
import { isBadgeActive } from "@/utils/navBadge";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/layout/avatar";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { useVerPau } from "@/features/agente/useAgenteAcceso";
import { useCrmAccess } from "@/hooks/useCrmPlan";
import { useCrmMe } from "@/hooks/useCrmMe";
import { VENTAS_CHAT_ROOT, visibleCrmTabs } from "@/app/comercial/ventas-chat/tabs";
import { useSaleAccess } from "@/components/ventas-chat/salePermissions";
import { confirmLeaveIfUnsaved } from "@/hooks/useUnsavedChangesGuard";
import { CRM_VIEW_EVENT, CRM_WIDE_MIN_WIDTH, readCrmFocused } from "@/components/ventas-chat/VistaContext";
import { CrmNavCount } from "@/components/ventas-chat/CrmNavCounts";
import { useRouter, usePathname } from "next/navigation";
import {
  SIDEBAR_ITEMS_PERMISSIONS,
  isSuperadmin,
  hasRouteAccess,
  isAccessGatedRoute,
  isCourierRole,
} from "@/config/permissions.config";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { WhatsAppIcon } from "@/components/shared/WhatsAppIcon";
import { WhatsAppNotificationsBell } from "@/components/whatsapp/WhatsAppNotificationsBell";
import { useCreditNoteApprovalSettings } from "@/features/sunat/credit-note-request/use-credit-note-requests";
import { isCompanyAdminRole } from "@/lib/purchaseOrders";
import { useCompRol, useEquipoAcceso } from "@/features/equipo/EquipoUi";
import { usePosAcceso } from "@/features/pos/PosUi";
import { AnticiposMetaBadge, useAnticiposAcceso } from "@/features/anticipos/AnticiposUi";
import PowipLogoMini from "./logo-mini";
import PowipLogo from "./logo";

// Punto de Venta: pantallas que solo ve el dueño; vender, cajas, ventas y cuentas por cobrar las ve el cajero.
const POS_SOLO_ADMIN = ["dashboard", "puntos-venta", "caja-chica", "auditoria", "mi-plan"].map(
  (p) => `/punto-de-venta/${p}`,
);

interface SidebarProps {
  className?: string;
  /** Oculta la barra bajo sm (la pantalla ya trae barra inferior); se abre como panel con el evento OPEN_NAV_EVENT. */
  mobileHidden?: boolean;
}

/** Evento de window que abre el menú completo en móvil cuando la barra lateral está oculta. */
export const OPEN_NAV_EVENT = "powip:open-nav";

/** Nombre del módulo del CRM en el menú lateral (el mismo que usa la v16 y la pantalla). */
const CRM_MODULE_NAME = "Ventas por chat";

interface NavigationItem {
  name: string;
  href?: string;
  icon: React.ElementType;
  /** Módulo que se contrata aparte: lleva la etiqueta «Add-on» junto al nombre. */
  addon?: boolean;
  /** Enlace directo que sigue activo en todas las rutas bajo este prefijo. */
  activePrefix?: string;
  children?: {
    name: string;
    href: string;
    icon?: React.ElementType;
    group?: string;
    badge?: string;
    badgeUntil?: string;
    /** Módulo que se contrata aparte (mockup 152: «Add-on»). */
    addon?: boolean;
  }[];
}

const navBadgeClass =
  "ml-auto shrink-0 h-4 px-1.5 text-[9px] font-bold uppercase leading-none border-transparent bg-primary text-white hover:bg-primary dark:hover:bg-primary";

// En la página del propio ítem se muestra el texto completo ("Nuevo"); en el
// resto de la navegación un puntito basta y no compite por espacio con el
// nombre del ítem.
function NavItemBadge({
  child,
  isCurrentPage,
}: {
  child: { badge?: string; badgeUntil?: string };
  isCurrentPage: boolean;
}) {
  if (!isBadgeActive(child.badgeUntil)) return null;
  if (isCurrentPage) {
    return <Badge className={navBadgeClass}>{child.badge}</Badge>;
  }
  return (
    <span className="ml-auto h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
  );
}

/** Etiqueta «Add-on» del mockup 152 para módulos que se contratan aparte. */
function AddonBadge({ compact = false }: { compact?: boolean }) {
  return (
    <span
      className={cn(
        "ml-auto shrink-0 whitespace-nowrap rounded-md bg-primary py-px font-bold text-white",
        // En la fila del módulo (más ancha de contenido) se achica para que el nombre entre completo.
        compact ? "px-1 text-[9px]" : "px-1.5 text-[9.5px]",
      )}
    >
      Add-on
    </span>
  );
}

// El módulo de inventario tiene una ruta por pestaña (/inventario/stock, /movimientos, /unificacion):
// su entrada del menú sigue activa en cualquiera de ellas. El resto de entradas compara la ruta exacta.
const SECTION_ROOTS = ["/inventario"];

// Administración (FEAT-34): cada entrada es una sección con varias subpestañas; sigue activa en cualquiera de ellas.
const ADMIN_SECCION_DE = new Map<string, string>(
  [
    ...SECCIONES_ADMIN.flatMap((seccion) => seccion.paginas.map((p) => [p.href, seccion.paginas[0].href] as const)),
    ...PAGINAS_FUERA_DE_MENU.map((p) => {
      const seccion = SECCIONES_ADMIN.find((s) => s.id === p.seccion);
      return [p.href, seccion?.paginas[0].href ?? p.href] as const;
    }),
  ],
);

/** El hijo abre un grupo nuevo del desplegable (p. ej. «Hoy», «Qué vendemos» en Ventas por chat). */
function startsGroup(children: { group?: string }[], i: number): boolean {
  const group = children[i]?.group;
  return !!group && (i === 0 || children[i - 1]?.group !== group);
}

export function isChildActive(pathname: string, href: string) {
  if (pathname === href) return true;
  if (SECTION_ROOTS.includes(href) && pathname.startsWith(`${href}/`)) return true;
  // Pantallas del CRM: siguen activas en sus subrutas (p. ej. una conversación abierta).
  if (href.startsWith(`${VENTAS_CHAT_ROOT}/`) && pathname.startsWith(`${href}/`)) return true;
  const raizAdmin = ADMIN_SECCION_DE.get(pathname);
  return raizAdmin !== undefined && raizAdmin === href;
}

export function Sidebar({ className, mobileHidden = false }: SidebarProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openSubmenus, setOpenSubmenus] = useState<Record<string, boolean>>({});
  const { auth, logout, hasPermission, selectedStoreId } = useAuth();
  const liveAccess = useQuery({
    queryKey: ["live-availability", auth?.user.id, auth?.company?.id, auth?.user.role, selectedStoreId],
    queryFn: ({ signal }) => getLiveAvailability(selectedStoreId!, signal),
    enabled: !!auth?.accessToken && !!auth.company?.id && !!selectedStoreId,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const canAccessLive = liveAccess.isSuccess && liveAccess.data?.available === true;
  // «Ventas por chat» solo con acceso confirmado por ms-crm (correo permitido y pago); si la
  // consulta falla o tarda, el menú no lo muestra.
  const crmAccess = useCrmAccess(!!auth?.company?.id);
  const canAccessCrm = crmAccess.isSuccess && crmAccess.data?.allowed === true;
  // «WhatsApp y canales» va con el CRM (misma respuesta de ms-crm).
  const routeExtras = useMemo(() => ({ crm: canAccessCrm }), [canAccessCrm]);
  // Módulo propio del menú (v16, capítulo 5): sus pantallas por grupo, con el mismo filtro que
  // aplicaba el CRM a sus pestañas (administración solo admin, Pau solo con Pau pagado).
  const crmMe = useCrmMe(canAccessCrm);
  const crmPauPaid = crmAccess.data?.pau === true;
  const crmExport = useSaleAccess(canAccessCrm && !crmMe.isAdmin).can("crm.data.export") === true;
  const crmChildren = useMemo(
    () =>
      canAccessCrm
        ? visibleCrmTabs({ isAdmin: crmMe.isAdmin, pauPaid: crmPauPaid, canExport: crmExport }).map((t) => ({
            name: t.label,
            href: t.href,
            icon: t.icon,
            group: t.group,
            badge: t.badge,
            badgeUntil: t.badgeUntil,
          }))
        : [],
    [canAccessCrm, crmMe.isAdmin, crmPauPaid, crmExport],
  );
  const commercialAccess = useQuery({
    queryKey: ["commercial-leads-capabilities", auth?.user.id, auth?.company?.id, auth?.user.role, auth?.user.permissions],
    queryFn: getCommercialLeadCapabilities,
    enabled: !!auth?.accessToken && !!auth?.company?.id,
    retry: false, staleTime: 0, gcTime: 0,
  });
  const commercialCaps = commercialAccess.data;
  const canViewCommercialLeads = Boolean(commercialCaps?.enabled && commercialCaps.canView);
  const canManageCommercialLeadTypes = Boolean(commercialCaps?.enabled && commercialCaps.canManageTypes);
  const advertisingAccess = useQuery({
    queryKey: ["ads-v22", auth?.user.id, auth?.company?.id, "settings"],
    queryFn: ({ signal }) =>
      adsGet<AdsSettings>(
        { token: auth!.accessToken!, companyId: auth!.company!.id },
        "/v22/settings",
        undefined,
        signal,
      ),
    enabled: !!auth?.accessToken && !!auth.company?.id,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const router = useRouter();
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();
  // Con cambios sin guardar en una pantalla que lo pide (editor de etiquetas), primero pregunta.
  const handleLogout = () =>
    confirmLeaveIfUnsaved(() => {
      logout();
      router.push("/login");
    });

  // Dentro del CRM su menú propio ya lista las pantallas: aquí queda una sola entrada.
  const insideCrm = !!pathname?.startsWith(VENTAS_CHAT_ROOT);

  const navigation: NavigationItem[] = useMemo(
    () => [
      {
        name: "Dashboard",
        icon: LayoutDashboard,
        children: [
          // Ventas, Leads, Inventario, Operaciones, Call Center, Courier y Clientes (/metricas/*)
          // ya están en el Panel de Control: fuera del menú (las rutas siguen existiendo).
          { name: "Principal", href: "/panel-control", icon: LayoutDashboard },
          { name: "Seguimiento", href: "/metricas/seguimientos", icon: MapPin },
          {
            name: "Atención Cliente",
            href: "/metricas/atencion-cliente",
            icon: Headphones,
          },
        ],
      },
      { name: "Pau", icon: Bot, href: "/pau" },
      {
        name: "Comercial",
        icon: ShoppingCart,
        children: [
          ...((canViewCommercialLeads || canManageCommercialLeadTypes) ? [{name: "Leads", href: "/leads-comerciales", icon: Users}] : []),
          {
            name: "Ventas",
            href: "/ventas",
            icon: ShoppingCart,
          },
          {
            name: "Cotizaciones",
            href: "/cotizaciones",
            icon: FileText,
            badge: "Nuevo",
            badgeUntil: "2026-11-28T23:59:59-05:00",
          },
          // Anticipos: módulo en prueba; lo muestra ms-ventas (GET /anticipos/acceso).
          { name: "Anticipos", href: "/anticipos", icon: PiggyBank, badge: "Nuevo", badgeUntil: "2027-01-31T23:59:59-05:00" },
          {
            name: "Registrar venta",
            href: "/registrar-venta",
            icon: FileText,
          },
          {
            // FEAT-32 M4 (spec §7.0): packs, promociones y bundles anteriores en un solo lugar.
            name: "Packs y promociones",
            href: "/packs-promos",
            icon: PackagePlus,
            badge: "Nuevo",
            badgeUntil: "2026-12-24T23:59:59-05:00",
          },
          { name: "Clientes", href: "/clientes", icon: Users },
          ...(canAccessLive ? [{ name: "POWIP Live", href: "/live", icon: Radio }] : []),
          // 🔴 KILL SWITCH (hotfix checkouts abandonados) — revertir: descomentar
          // {
          //   name: "Carritos Abandonados",
          //   href: "/carritos-abandonados",
          //   icon: ShoppingCart,
          // },
          {
            name: "Conecta Google Sheets",
            href: "/google-sheets",
            icon: FileSpreadsheet,
          },
        ],
      },
      // CRM: un módulo más del menú, con sus pantallas en desplegable por grupo (v16, capítulo 5).
      // Solo con acceso confirmado por ms-crm (correo permitido y pago). Dentro del CRM el menú
      // propio muestra las pantallas, así que aquí queda un solo enlace a la bandeja (v19).
      ...(crmChildren.length > 0
        ? [
            insideCrm
              ? {
                  name: CRM_MODULE_NAME,
                  icon: MessageCircle,
                  addon: true,
                  href: crmChildren[0]?.href ?? `${VENTAS_CHAT_ROOT}/bandeja`,
                  activePrefix: VENTAS_CHAT_ROOT,
                }
              : { name: CRM_MODULE_NAME, icon: MessageCircle, addon: true, children: crmChildren },
          ]
        : []),
      {
        name: "Operaciones",
        icon: Truck,
        children: [
          {
            name: "Tablero",
            href: "/operaciones",
            icon: LayoutDashboard,
          },
          {
            name: "Pedidos",
            href: "/operaciones/pedidos",
            icon: Package,
          },
          {
            name: "Picking",
            href: "/operaciones/picking",
            icon: ScanLine,
          },
          {
            name: "Guías & Courier",
            href: "/operaciones/guias",
            icon: PackagePlus,
          },
          {
            name: "Liquidaciones",
            href: "/operaciones/liquidaciones",
            icon: Wallet,
          },
          {
            // Módulo Repartidor (item 140): visible para todos los roles de la empresa.
            name: "Links repartidores",
            href: "/operaciones/links-repartidores",
            icon: Link2,
          },
          {
            // Entrega validada (7-dic): la tienda aprueba o rechaza lo que reportó el repartidor. Quién puede
            // usarla lo valida el servidor.
            name: "Entregas por validar",
            href: "/operaciones/entregas-por-validar",
            icon: ClipboardCheck,
          },
        ],
      },
      {
        name: "Productos",
        icon: Package,
        children: [
          { name: "Lista de productos", href: "/productos", icon: Tags },
          { name: "Categorías", href: "/productos/categorias", icon: LayoutList },
          { name: "Etiquetas", href: "/productos/etiquetas", icon: Barcode },
          // FEAT-24 H9: listas de precios. Los packs pasaron a Comercial › Packs y promociones (FEAT-32 M4).
          { name: "Listas de precios", href: "/productos/listas-precios", icon: BadgeDollarSign },
          { name: "Inventario", href: "/inventario", icon: Package },
          // FEAT-24 H6: la app del celular para el almacén (PWA instalable).
          { name: "Modo almacén", href: "/almacen", icon: Smartphone },
          { name: "Compras", href: "/compras", icon: PackagePlus },
          { name: "Proveedores", href: "/proveedores", icon: Building2 },
        ],
      },
      {
        name: "Atención al cliente",
        icon: Headphones,
        children: [
          {
            name: "Gestión COD",
            href: "/atencion-cliente",
            icon: Headphones,
            badge: "Nuevo",
            badgeUntil: "2026-08-09",
          },
          { name: "Agentes", href: "/atencion-cliente/agentes", icon: Users },
        ],
      },
      {
        name: "Finanzas",
        icon: DollarSign,
        children: [
          { name: "Resumen", href: "/finanzas", icon: BarChart },
          { name: "Validar pagos", href: "/finanzas/validar-pagos", icon: BadgeCheck },
          {
            name: "Facturación",
            href: "/facturacion",
            icon: FileText,
          },
          {
            name: "Cuentas por cobrar",
            href: "/punto-de-venta/cuentas-por-cobrar",
            icon: Landmark,
          },
        ],
      },
      {
        // Punto de Venta (mostrador): solo si ms-ventas lo abre (GET /pos/acceso).
        name: "Punto de Venta",
        icon: Barcode,
        children: [
          { name: "Vender (mostrador)", href: "/punto-de-venta/vender", icon: ShoppingCart },
          { name: "Cajas y arqueo", href: "/punto-de-venta/cajas", icon: Wallet },
          { name: "Reportes POS", href: "/punto-de-venta/reportes", icon: FileSpreadsheet },
          { name: "Dashboard POS", href: "/punto-de-venta/dashboard", icon: LayoutDashboard },
          { name: "Puntos de Venta", href: "/punto-de-venta/puntos-venta", icon: MapPin },
          { name: "Caja Chica", href: "/punto-de-venta/caja-chica", icon: BadgeDollarSign },
          { name: "Auditoría", href: "/punto-de-venta/auditoria", icon: History },
          { name: "Mi Plan", href: "/punto-de-venta/mi-plan", icon: Zap },
        ],
      },
      {
        // Módulo Equipo (cuotas, comisiones, campañas, notas): solo si ms-ventas lo abre (GET /equipo/acceso).
        name: "Equipo",
        icon: Trophy,
        children: [
          { name: "Cuotas y comisiones", href: "/equipo/cuotas", icon: Target },
          { name: "Campañas", href: "/equipo/campanas", icon: Trophy },
          { name: "Notas al equipo", href: "/equipo/notas", icon: StickyNote },
          { name: "Config. colaboradores", href: "/equipo/configuracion", icon: SlidersHorizontal },
          { name: "Lo que llega a Administración", href: "/equipo/administracion", icon: Landmark },
          { name: "Mi rendimiento", href: "/equipo/mi-rendimiento", icon: TrendingUp },
        ],
      },
      {
        name: "Configuración",
        icon: Settings,
        children: [
          { name: "Usuarios y roles", href: "/usuarios", icon: UserCog },
          { name: "Configuración", href: "/configuracion", icon: Settings },
          {
            name: "WhatsApp y canales",
            href: "/configuracion/whatsapp",
            icon: WhatsAppIcon,
            badge: "Nuevo",
            badgeUntil: "2026-12-08",
          },
        ],
      },
      {
        name: "Administración",
        icon: BarChart2,
        // FEAT-34: las 5 secciones de Administración; cada una abre su primera subpestaña.
        children: [
          { name: "Resultados", href: "/administracion/resumen", icon: BarChart },
          { name: "Ventas", href: "/administracion/reporte", icon: Zap },
          { name: "Costos", href: "/administracion/gastos", icon: DollarSign },
          { name: "Inversión publicitaria", href: "/administracion/pauta", icon: Megaphone },
          { name: "Caja", href: "/administracion/flujo", icon: Landmark },
        ],
      },
      {
        name: "Publicidad",
        icon: Megaphone,
        href: "/publicidad",
      },
      {
        name: "Partners",
        icon: Handshake,
        href: "/partners",
      },
      {
        name: "Partners Admin",
        icon: LayoutList,
        href: "/partners/admin",
      },
      {
        name: "Super Admin",
        icon: ShieldCheck,
        href: "/superadmin",
      },
    ],
    [canViewCommercialLeads, canManageCommercialLeadTypes, canAccessLive, crmChildren, insideCrm],
  );

  // Auto-colapsar en móviles y en la vista enfocada de Ventas por chat (barra de íconos).
  // CRM v19: dentro de Ventas por chat, bajo 1440 px, también en vista completa (el chat no queda angosto).
  useEffect(() => {
    let inCrm = window.location.pathname.startsWith(VENTAS_CHAT_ROOT);
    let crmFocused = inCrm && readCrmFocused();
    const apply = () =>
      setIsCollapsed(window.innerWidth < 1024 || crmFocused || (inCrm && window.innerWidth < CRM_WIDE_MIN_WIDTH));
    const handleResize = () => apply();
    const handleView = (e: Event) => {
      const d = (e as CustomEvent<{ focused: boolean; inCrm?: boolean }>).detail;
      crmFocused = Boolean(d?.focused);
      if (typeof d?.inCrm === "boolean") inCrm = d.inCrm;
      apply();
    };

    apply();
    window.addEventListener("resize", handleResize);
    window.addEventListener(CRM_VIEW_EVENT, handleView);
    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener(CRM_VIEW_EVENT, handleView);
    };
  }, []);

  // Menú completo en móvil cuando la barra lateral está oculta (pantallas con barra inferior).
  useEffect(() => {
    if (!mobileHidden) return;
    const open = () => {
      setMobileOpen(true);
      setIsCollapsed(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener(OPEN_NAV_EVENT, open);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(OPEN_NAV_EVENT, open);
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileHidden]);

  // Al navegar desde el menú abierto en móvil, se cierra.
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo reacciona al cambio de ruta
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  // Mantener submenú abierto si el path actual es hijo
  useEffect(() => {
    const activeSubmenu = navigation.find((item) =>
      item.children?.some(
        (child) =>
          pathname === child.href ||
          pathname.startsWith(child.href + "/") ||
          isChildActive(pathname, child.href),
      ),
    );
    if (activeSubmenu) {
      setOpenSubmenus((prev) => ({ ...prev, [activeSubmenu.name]: true }));
    }
  }, [pathname, navigation]);

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark");
  };

  const toggleSubmenu = (name: string) => {
    setOpenSubmenus((prev) => ({
      ...prev,
      [name]: !prev[name],
    }));
  };

  // FEAT-24 H8-D5: al rol COURIER solo le queda su portal (Modo almacén); el resto del menú se le cierra.
  const courierOnly = isCourierRole(auth?.user.role);
  // Campanita de alertas (WhatsApp, Shalom caído, clave secreta vista): todo administrador de empresa.
  // El backend solo entrega a cada admin los avisos de su empresa; los módulos de WhatsApp van con el acceso al CRM.
  const isCompanyAdmin = isCompanyAdminRole(auth?.user.role);
  // Notas de crédito con aprobación de la dueña: quien no es admin también recibe en la campanita
  // si su solicitud se aprobó o se rechazó (el backend solo le entrega los avisos con su usuario).
  const creditNoteApproval = useCreditNoteApprovalSettings(!isCompanyAdmin && !courierOnly);
  // FEAT-43: quien pide un cambio de un pedido recibe en la campanita la respuesta del administrador.
  const guiasV23 = useGuiasV23(!isCompanyAdmin && !courierOnly);
  const showWhatsAppBell =
    isCompanyAdmin || (!courierOnly && (creditNoteApproval.data?.approvalRequired === true || guiasV23));

  // Equipo: lo decide ms-ventas (GET /equipo/acceso). Si la llamada falla o responde que no, el grupo queda oculto.
  const equipoAcceso = useEquipoAcceso(!courierOnly);
  const isTeamAdmin = equipoAcceso.data?.esAdmin === true;
  // Quien aprueba comisiones (lo marca el dueño en Reglas generales) ve Cuotas y Configuración en solo lectura.
  const compRol = useCompRol(!!equipoAcceso.data && !isTeamAdmin);
  const isTeamAprobador = isTeamAdmin || compRol.data?.esAprobador === true;
  // Punto de Venta: misma regla, lo decide ms-ventas (GET /pos/acceso).
  const posAcceso = usePosAcceso(!courierOnly);
  // Anticipos: misma regla, lo decide ms-ventas (GET /anticipos/acceso, lista ANTICIPOS_ACCESS_EMAILS).
  const anticiposAcceso = useAnticiposAcceso(!courierOnly);

  // Pantalla de la Pau principal: solo quien ya usa Pau (lo decide ms-agente).
  const verPau = useVerPau();

  // Filtrar navegación por permisos y mostrar Superadmin solo a autorizados
  const filteredNavigation = navigation
    .filter((item: NavigationItem) => {
      if (courierOnly)
        return item.href ? hasRouteAccess(item.href, auth?.user, routeExtras) : (item.children ?? []).some((child) => hasRouteAccess(child.href, auth?.user, routeExtras));
      if (item.name === "Publicidad")
        return !advertisingAccess.isError && advertisingAccess.data?.capabilities.view === true;
      // Super Admin: el dato platformAdmin del token de ms-auth (FEAT-37 T3-1)
      if (item.name === "Super Admin") {
        return isSuperadmin(auth?.user);
      }

      if (item.name === "Pau") return verPau;
      if (item.name === "Equipo") return !!equipoAcceso.data;
      if (item.name === "Punto de Venta") return !!posAcceso.data;

      // Administración: el grupo se muestra a quien puede abrir /administracion (permiso VIEW_FINANCES o superadmin).
      if (item.name === "Administración") {
        return hasRouteAccess("/administracion", auth?.user, routeExtras);
      }

      if (item.name === "Partners Admin") {
        return hasPermission("VIEW_PARTNERS_ADMIN") || hasPermission("PARTNERS_VIEW");
      }

      const requiredPermission = SIDEBAR_ITEMS_PERMISSIONS[item.name];
      if (!requiredPermission) return true;
      return hasPermission(requiredPermission);
    })
    .map((item: NavigationItem) => {
      if (item.name === "Partners Admin" && item.href && !hasRouteAccess(item.href, auth?.user, routeExtras)) {
        return { ...item, href: "/partners/admin/solicitudes" };
      }
      if (item.children) {
        return {
          ...item,
          children: item.children.filter((child: { name: string; href?: string }) => {
            if (courierOnly) return !!child.href && hasRouteAccess(child.href, auth?.user, routeExtras);
            // Módulo Repartidor: solo la lista de correos del módulo (Joel) y, en Códigos de entrega, además el dueño.
            // Equipo: las pantallas de administración solo al dueño; «Mi rendimiento» a todo el equipo habilitado.
            if (child.href === "/equipo/cuotas" || child.href === "/equipo/configuracion")
              return isTeamAprobador;
            if (child.href?.startsWith("/equipo/") && child.href !== "/equipo/mi-rendimiento")
              return isTeamAdmin;
            if (child.href?.startsWith("/punto-de-venta/"))
              return (
                !!posAcceso.data &&
                (posAcceso.data.esAdmin || !POS_SOLO_ADMIN.includes(child.href))
              );
            if (child.href === "/anticipos") return anticiposAcceso.data?.acceso === true;
            // Enlaces que se deciden por rol (Finanzas, Compras, Administración…): se ocultan con la
            // misma regla que AuthGuard aplica a la ruta (ROUTE_PERMISSIONS). Se filtra por href y no
            // por nombre porque "Resumen" existe en Finanzas y en Administración.
            if (child.href && isAccessGatedRoute(child.href)) return hasRouteAccess(child.href, auth?.user, routeExtras);
            // También filtramos sub-ítems que puedan ser de superadmin si existieran
            if (
              child.name.toLowerCase().includes("superadmin") ||
              child.name.toLowerCase().includes("super admin")
            ) {
              return isSuperadmin(auth?.user);
            }
            const childPermission = SIDEBAR_ITEMS_PERMISSIONS[child.name];
            if (!childPermission) return true;
            return hasPermission(childPermission);
          }),
        };
      }
      return item;
    });

  const toggleMenu = () => {
    if (mobileOpen) setMobileOpen(false);
    else setIsCollapsed(!isCollapsed);
  };

  return (
    <>
    {mobileHidden && mobileOpen && (
      <div
        aria-hidden="true"
        className="fixed inset-0 z-40 bg-black/40 sm:hidden"
        onClick={() => setMobileOpen(false)}
      />
    )}
    <div
      className={cn(
        "flex shrink-0 flex-col px-3 pt-6 pb-6 h-full bg-white dark:bg-gray-900 border-r border-gray-200 dark:border-gray-700 transition-[width,opacity,transform] duration-300",
        isCollapsed ? "w-16 px-1" : "w-64 px-3",
        mobileHidden && !mobileOpen && "max-sm:hidden",
        mobileHidden && mobileOpen && "max-sm:fixed max-sm:inset-y-0 max-sm:left-0 max-sm:z-50 max-sm:shadow-xl",
        className,
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        {isCollapsed ? (
          <div className="flex flex-col items-center w-full gap-4">
            <Link
              href="/"
              className="flex h-14 w-14 items-center justify-center p-0"
            >
              <PowipLogoMini className="size-6 text-primary" />
            </Link>
            {showWhatsAppBell && <WhatsAppNotificationsBell />}
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleMenu}
              className="h-8 w-8"
            >
              <Menu className="h-5 w-5 text-primary" />
            </Button>
          </div>
        ) : (
          <>
            <Link href="/" className="flex items-center gap-2 pl-3">
              <PowipLogo className="w-[90px] h-auto text-primary" />
            </Link>
            <div className="flex items-center gap-1">
              {showWhatsAppBell && <WhatsAppNotificationsBell />}
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleMenu}
                className="h-7 w-7"
              >
                <Menu className="h-4 w-4 text-primary" />
              </Button>
            </div>
          </>
        )}
      </div>

      {/* Menu items */}
      <div className="flex-1 overflow-y-auto scrollbar-none">
        <nav
          className={cn("flex flex-col gap-1", isCollapsed && "items-center")}
        >
          {filteredNavigation.map((item) => {
            const Icon = item.icon;
            const hasChildren = item.children && item.children.length > 0;
            const isOpen = openSubmenus[item.name] || false;
            const isActive = item.href
              ? pathname === item.href ||
                (!!item.activePrefix && !!pathname?.startsWith(item.activePrefix))
              : item.children?.some(
                  (c: { href: string }) => isChildActive(pathname, c.href),
                );
            const hasNewBadgeChild = item.children?.some((c) =>
              isBadgeActive(c.badgeUntil),
            );

            return (
              <div
                key={item.name}
                className={cn(
                  "w-full mb-1",
                  isCollapsed && "flex flex-col items-center",
                )}
              >
                {hasChildren && isCollapsed ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        className={cn(
                          "flex items-center justify-center h-10 w-10 p-0 rounded-lg transition duration-200",
                          isActive
                            ? "bg-primary/10 text-primary shadow-sm"
                            : "text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-100",
                        )}
                      >
                        <span className="relative">
                          <Icon
                            className={cn(
                              "h-4 w-4",
                              isActive ? "text-primary" : "text-gray-400",
                            )}
                          />
                          {hasNewBadgeChild && (
                            <span className="absolute -top-1 -right-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white dark:ring-gray-900" />
                          )}
                        </span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      side="right"
                      sideOffset={10}
                      className="w-48 bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800"
                    >
                      <DropdownMenuLabel className="text-gray-500 dark:text-gray-400 text-xs font-semibold uppercase px-2 py-1.5">
                        {item.name}
                        {item.addon && " · Add-on"}
                      </DropdownMenuLabel>
                      <DropdownMenuSeparator className="bg-gray-100 dark:bg-gray-800" />
                      {item.children?.map((child, i, all) => [
                        startsGroup(all, i) && (
                          <DropdownMenuLabel
                            key={`grupo-${child.group}`}
                            className="px-2 pb-0.5 pt-2 text-[10.5px] font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500"
                          >
                            {child.group}
                          </DropdownMenuLabel>
                        ),
                        <DropdownMenuItem key={child.name} asChild>
                          <Link
                            href={child.href}
                            aria-current={isChildActive(pathname, child.href) ? "page" : undefined}
                            className={cn(
                              "flex items-center gap-2.5 px-2 py-2 cursor-pointer rounded-md transition-colors",
                              isChildActive(pathname, child.href)
                                ? "bg-primary/5 text-primary font-semibold shadow-sm"
                                : "text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800",
                            )}
                          >
                            {child.icon ? (
                              <child.icon
                                className={cn(
                                  "h-4 w-4 shrink-0",
                                  isChildActive(pathname, child.href)
                                    ? "text-primary"
                                    : "text-gray-400",
                                )}
                              />
                            ) : (
                              <div
                                className={cn(
                                  "w-1.5 h-1.5 rounded-full shrink-0",
                                  isChildActive(pathname, child.href)
                                    ? "bg-primary"
                                    : "bg-gray-300 dark:bg-gray-600",
                                )}
                              />
                            )}
                            <span className="text-sm truncate min-w-0" title={child.name}>
                              {child.name}
                            </span>
                            {child.addon && <AddonBadge />}
                            <NavItemBadge
                              child={child}
                              isCurrentPage={isChildActive(pathname, child.href)}
                            />
                            {child.href === "/inventario" ? <InventoryAlertsBadge /> : child.href === "/cotizaciones" ? <QuotationsToConvertBadge /> : child.href === "/anticipos" ? <AnticiposMetaBadge /> : child.href.startsWith(`${VENTAS_CHAT_ROOT}/`) ? <CrmNavCount href={child.href} /> : null}
                          </Link>
                        </DropdownMenuItem>,
                      ])}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : hasChildren && !isCollapsed ? (
                  <>
                    <Button
                      variant="ghost"
                      onClick={() => toggleSubmenu(item.name)}
                      title={item.addon ? `${item.name} · Add-on` : undefined}
                      className={cn(
                        "flex items-center justify-between h-10 w-full px-3 rounded-lg transition duration-200",
                        item.addon ? "gap-1.5" : "gap-2",
                        isActive
                          ? "bg-primary/5 text-primary font-semibold shadow-sm"
                          : "text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-100",
                      )}
                    >
                      <div className={cn("flex items-center min-w-0", item.addon ? "gap-2" : "gap-2.5")}>
                        <span className="relative shrink-0">
                          <Icon
                            className={cn(
                              "h-4 w-4",
                              isActive ? "text-primary" : "text-gray-400",
                            )}
                          />
                          {hasNewBadgeChild && !isOpen && (
                            <span className="absolute -top-1 -right-1 h-1.5 w-1.5 rounded-full bg-primary ring-2 ring-white dark:ring-gray-900" />
                          )}
                        </span>
                        <span className="text-[13.5px] truncate">
                          {item.name}
                        </span>
                      </div>
                      {item.addon && <AddonBadge compact />}
                      {isOpen ? (
                        <ChevronUp className="h-3 w-3 opacity-50" />
                      ) : (
                        <ChevronDown className="h-3 w-3 opacity-50" />
                      )}
                    </Button>
                    {isOpen && (
                      <div className="ml-5 flex flex-col gap-1 mt-1 border-l-2 pl-3 border-gray-100 dark:border-gray-800">
                        {item.children?.map((child, i, all) => (
                          <div key={child.name}>
                            {startsGroup(all, i) && (
                              <p
                                className={cn(
                                  "px-3 pb-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500",
                                  i > 0 && "pt-2",
                                )}
                              >
                                {child.group}
                              </p>
                            )}
                            <Link
                              href={child.href}
                              className="w-full"
                              aria-current={isChildActive(pathname, child.href) ? "page" : undefined}
                            >
                              <Button
                                variant="ghost"
                                className={cn(
                                  "flex items-center gap-2.5 h-9 w-full justify-start text-[13px] rounded-md transition",
                                  isChildActive(pathname, child.href)
                                    ? "text-primary font-semibold bg-primary/5 shadow-sm"
                                    : "text-gray-500 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-transparent",
                                )}
                              >
                                {child.icon ? (
                                  <child.icon
                                    className={cn(
                                      "h-4 w-4 shrink-0",
                                      isChildActive(pathname, child.href)
                                        ? "text-primary"
                                        : "text-gray-400",
                                    )}
                                  />
                                ) : (
                                  <div
                                    className={cn(
                                      "w-1.5 h-1.5 rounded-full shrink-0 transition",
                                      isChildActive(pathname, child.href)
                                        ? "bg-primary scale-125"
                                        : "bg-gray-300 dark:bg-gray-600 group-hover:bg-gray-400",
                                    )}
                                  />
                                )}
                                <span className="truncate min-w-0" title={child.name}>
                                  {child.name}
                                </span>
                                {child.addon && <AddonBadge />}
                                <NavItemBadge
                                  child={child}
                                  isCurrentPage={isChildActive(pathname, child.href)}
                                />
                                {child.href === "/inventario" ? <InventoryAlertsBadge /> : child.href === "/cotizaciones" ? <QuotationsToConvertBadge /> : child.href === "/anticipos" ? <AnticiposMetaBadge /> : child.href.startsWith(`${VENTAS_CHAT_ROOT}/`) ? <CrmNavCount href={child.href} /> : null}
                              </Button>
                            </Link>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <Link
                    href={item.href || "#"}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(isCollapsed ? "w-auto" : "w-full")}
                  >
                    <Button
                      variant="ghost"
                      className={cn(
                        "flex items-center gap-2.5 h-10 px-3 rounded-lg transition duration-200",
                        isCollapsed
                          ? "justify-center w-10 h-10 p-0"
                          : "justify-start w-full",
                        isActive
                          ? "bg-primary/5 text-primary font-semibold shadow-sm"
                          : "text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-100",
                      )}
                    >
                      <Icon
                        className={cn(
                          "h-4 w-4",
                          isActive ? "text-primary" : "text-gray-400",
                        )}
                      />
                      {!isCollapsed && (
                        <span className="text-[13.5px] font-medium">
                          {item.name}
                        </span>
                      )}
                      {!isCollapsed && item.addon && <AddonBadge compact />}
                    </Button>
                  </Link>
                )}
              </div>
            );
          })}
        </nav>
      </div>

      {/* Footer (modo claro/oscuro + usuario) */}
      <div className="space-y-3 pt-3 border-t border-gray-200 dark:border-gray-700">
        <div className="flex items-center">
          {isCollapsed ? (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 mx-auto"
              onClick={toggleTheme}
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </Button>
          ) : (
            <div className="flex items-center justify-between w-full">
              <div className="flex items-center gap-2">
                {theme === "dark" ? (
                  <Moon className="h-4 w-4" />
                ) : (
                  <Sun className="h-4 w-4" />
                )}
                <span className="text-sm">
                  {theme === "dark" ? "Modo oscuro" : "Modo claro"}
                </span>
              </div>
              <button
                onClick={toggleTheme}
                className={cn(
                  "w-10 h-6 rounded-full relative transition-colors",
                  theme === "dark" ? "bg-primary" : "bg-gray-300",
                )}
              >
                <div
                  className={cn(
                    "w-4 h-4 bg-white rounded-full absolute top-1 transition",
                    theme === "dark" ? "right-1" : "left-1",
                  )}
                />
              </button>
            </div>
          )}
        </div>

        {/* Usuario */}
        <div className="flex items-center">
          {isCollapsed ? (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 mx-auto"
              onClick={handleLogout}
            >
              <LogOut className="h-4 w-4 text-red" />
            </Button>
          ) : (
            <div className="flex items-center justify-between gap-2 w-full min-w-0">
              <div className="flex items-center min-w-0 flex-1">
                <Avatar className="h-8 w-8 shrink-0">
                  <AvatarImage
                    src="https://www.svgrepo.com/show/17068/user.svg"
                    alt={auth?.user.name || "Usuario"}
                  />
                  <AvatarFallback>
                    {auth?.user.name
                      ? auth.user.name.substring(0, 1).toUpperCase() +
                        (auth.user.surname
                          ? auth.user.surname.substring(0, 1).toUpperCase()
                          : "")
                      : "US"}
                  </AvatarFallback>
                </Avatar>
                <div className="ml-2 min-w-0 flex-1 overflow-hidden">
                  <div
                    className="text-sm font-medium truncate"
                    title={
                      auth?.user.name
                        ? `${auth.user.name} ${auth.user.surname || ""}`.trim()
                        : "Usuario"
                    }
                  >
                    {auth?.user.name
                      ? `${auth.user.name} ${auth.user.surname || ""}`.trim()
                      : "Usuario"}
                  </div>
                  <div className="text-[10px] text-gray-500 dark:text-gray-400 capitalize truncate">
                    {auth?.user.role?.toLowerCase()}
                  </div>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0"
                aria-label="Cerrar sesión"
                onClick={handleLogout}
              >
                <LogOut className="h-4 w-4 text-red" />
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
    </>
  );
}

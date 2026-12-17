'use client';
import Header from "@/components/header/Header";
import { HeaderConfig } from "@/components/header/HeaderConfig";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { WhatsAppIcon } from "@/components/shared/WhatsAppIcon";
import {
  canSeePauSeguridad,
  canSeeTrackingBrand,
  canSeeWhatsAppTab,
  hasAdminAccess,
  PAU_SEGURIDAD_ROUTE,
  TRACKING_BRAND_ROUTE,
  WHATSAPP_TAB_ROUTE,
} from "@/config/permissions.config";
import { useAuth } from "@/contexts/AuthContext";
import { useCrmAccess } from "@/hooks/useCrmPlan";
import AgenteCostoAviso from "@/features/agente/AgenteCostoAviso";
import { RUTA_CLAVE_AGENTE } from "@/features/agente/agenteApi";
import { useAgenteClave } from "@/features/agente/useAgenteClave";
import { useOrderLabelsEnabled } from "@/hooks/useOrderLabels";
import { cn } from "@/lib/utils";
import { isBadgeActive } from "@/utils/navBadge";
import { Building2, Store, User, Blocks, CreditCard, Warehouse, Palette, ShieldCheck, KeyRound, Tag, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ComponentType } from "react";
import { HelpHeaderLink, HelpSection } from "./_components/HelpSection";

interface ConfigSection {
  title: string;
  description: string;
  icon: LucideIcon | ComponentType<{ className?: string }>;
  href: string;
  color: string;
  bgColor: string;
  /** Texto de la insignia (ej. «Nuevo»); se muestra solo mientras `badgeUntil` no haya pasado. */
  badge?: string;
  /** ISO 8601 con zona (ej. `2027-01-31T23:59:59-05:00`, hora de Lima). Sin fecha, la insignia no se muestra. */
  badgeUntil?: string;
}

export default function ConfiguracionPage() {
  const { auth } = useAuth();
  // «WhatsApp y canales» va con el CRM: lo decide ms-crm, sin listas de correos.
  const crmAccess = useCrmAccess(!!auth?.company?.id);
  const labelsEnabled = useOrderLabelsEnabled();
  const isAdmin = auth?.user?.role === "ADMINISTRADOR";
  // Quién ve la clave de Pau principal lo decide ms-agente (dueño o administrador de la empresa).
  const { puede: puedeClaveAgente } = useAgenteClave();
  const configSections: ConfigSection[] = [
    {
      title: "Datos Personales",
      description: "Administra tu información de perfil",
      icon: User,
      href: "/configuracion/editar-usuario",
      color: "text-blue-600",
      bgColor: "bg-blue-50",
    },
    {
      title: "Empresa",
      description: "Información y datos de facturación de la empresa",
      icon: Building2,
      href: "/configuracion/empresa",
      color: "text-teal-600",
      bgColor: "bg-teal-50",
    },
    ...(isAdmin
      ? [
          {
            title: "Plan y facturación",
            description: "Tu plan, add-ons y próximos cobros",
            icon: CreditCard,
            href: "/configuracion/plan",
            color: "text-primary",
            bgColor: "bg-primary/5",
          },
          // FEAT-24 H6: qué almacenes ve y opera cada usuario.
          {
            title: "Usuarios y almacenes",
            description: "Qué almacenes ve cada usuario y en cuáles mueve stock",
            icon: Warehouse,
            href: "/configuracion/usuarios-almacenes",
            color: "text-amber-600",
            bgColor: "bg-amber-50",
          },
        ]
      : []),
    {
      title: "Gestión de Tiendas",
      description: "Crea y administra tus tiendas",
      icon: Store,
      href: "/configuracion/tiendas",
      color: "text-green-600",
      bgColor: "bg-green-50",
    },
    {
      title: "Integraciones",
      description: "Conexiones con servicios externos",
      icon: Blocks,
      href: "/configuracion/integraciones",
      color: "text-indigo-600",
      bgColor: "bg-indigo-50",
    },
    ...(canSeeWhatsAppTab(crmAccess.data?.allowed)
      ? [
          {
            title: "WhatsApp y canales",
            description: "Números, plantillas, avisos de envío, horarios y canales de mensajes",
            icon: WhatsAppIcon,
            href: WHATSAPP_TAB_ROUTE,
            color: "text-emerald-600",
            bgColor: "bg-emerald-50",
          },
        ]
      : []),
    // Módulo en prueba: solo las cuentas de NEXT_PUBLIC_TRACKING_BRAND_ACCESS_EMAILS.
    ...(canSeeTrackingBrand(auth?.user?.email)
      ? [
          {
            title: "Marca del rastreo",
            description: "Logo, colores y dominio propio de la página de seguimiento",
            icon: Palette,
            href: TRACKING_BRAND_ROUTE,
            color: "text-primary",
            bgColor: "bg-primary/5",
          },
        ]
      : []),
    // Módulo en prueba: solo dueños o administradores de NEXT_PUBLIC_PAU_PANTALLAS_ACCESS_EMAILS.
    ...(isAdmin && canSeePauSeguridad(auth?.user?.email)
      ? [
          {
            title: "Seguridad de Pau",
            description: "Estado de Pau CRM y registro de lo que hace",
            icon: ShieldCheck,
            href: PAU_SEGURIDAD_ROUTE,
            color: "text-primary",
            bgColor: "bg-primary/5",
          },
        ]
      : []),
    ...(puedeClaveAgente
      ? [
          {
            title: "Clave API del agente Pau principal",
            description: "La clave de IA con la que responde Pau, agente IA de Powip",
            icon: KeyRound,
            href: RUTA_CLAVE_AGENTE,
            color: "text-primary",
            bgColor: "bg-primary/5",
          },
        ]
      : []),
    // FEAT-40: editor de etiquetas. Solo un admin y con la bandera de la empresa prendida; va al final, como en el mockup.
    ...(hasAdminAccess(auth?.user?.role) && labelsEnabled
      ? [
          {
            title: "Etiquetas e impresión",
            description: "Diseña tus etiquetas de picking y despacho, el tamaño de papel y lo que pide cada courier",
            icon: Tag,
            href: "/configuracion/etiquetas",
            color: "text-primary",
            bgColor: "bg-primary/5",
            badge: "Nuevo",
            badgeUntil: "2027-01-31T23:59:59-05:00",
          },
        ]
      : []),
  ];

  return (
    <main className="flex-1 p-8">
      <HeaderConfig
        title="Configuración"
        description="Administra los parámetros de tu cuenta y empresa"
      >
        <HelpHeaderLink />
      </HeaderConfig>
      <div className="px-6 pt-6">
        <AgenteCostoAviso />
      </div>
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4 p-6">
        {configSections.map((section) => {
          const Icon = section.icon;
          // La insignia se decide al renderizar con la hora de ese momento: pasada la fecha desaparece sola.
          const showBadge = Boolean(section.badge) && isBadgeActive(section.badgeUntil);
          return (
            <Link key={section.href} href={section.href}>
              <Card
                className={cn(
                  "h-full cursor-pointer transition hover:shadow-lg",
                  showBadge ? "relative border-[1.5px] border-primary" : "hover:border-teal-300",
                )}
              >
                {showBadge && (
                  <Badge className="absolute top-4 right-4 border-primary/30 bg-primary/10 text-primary">
                    {section.badge}
                  </Badge>
                )}
                <CardContent className="p-6">
                  <div
                    className={`${section.bgColor} w-fit rounded-lg p-3 mb-4`}
                  >
                    <Icon className={`h-6 w-6 ${section.color}`} />
                  </div>
                  <h3 className="font-semibold text-lg mb-2">
                    {section.title}
                  </h3>
                  <p className="text-sm text-gray-600">{section.description}</p>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
      <div className="px-6 pb-6">
        <HelpSection />
      </div>
    </main>
  );
}

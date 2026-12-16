'use client';
import Header from "@/components/header/Header";
import { HeaderConfig } from "@/components/header/HeaderConfig";
import { Card, CardContent } from "@/components/ui/card";
import { WhatsAppIcon } from "@/components/shared/WhatsAppIcon";
import {
  canSeePauSeguridad,
  canSeeTrackingBrand,
  canSeeWhatsAppTab,
  PAU_SEGURIDAD_ROUTE,
  TRACKING_BRAND_ROUTE,
  WHATSAPP_TAB_ROUTE,
} from "@/config/permissions.config";
import { useAuth } from "@/contexts/AuthContext";
import AgenteCostoAviso from "@/features/agente/AgenteCostoAviso";
import { RUTA_CLAVE_AGENTE } from "@/features/agente/agenteApi";
import { useAgenteClave } from "@/features/agente/useAgenteClave";
import { Building2, Store, User, Blocks, CreditCard, Warehouse, Palette, ShieldCheck, KeyRound } from "lucide-react";
import Link from "next/link";
import { HelpHeaderLink, HelpSection } from "./_components/HelpSection";

export default function ConfiguracionPage() {
  const { auth } = useAuth();
  const isAdmin = auth?.user?.role === "ADMINISTRADOR";
  // Quién ve la clave de Pau principal lo decide ms-agente (AGENTE_CLAVE_EMAILS).
  const { puede: puedeClaveAgente } = useAgenteClave();
  const configSections = [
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
    ...(canSeeWhatsAppTab(auth?.user?.email)
      ? [
          {
            title: "Notificaciones por WhatsApp",
            description: "Avisos de envío por WhatsApp y conversaciones con tus clientes",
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
          return (
            <Link key={section.href} href={section.href}>
              <Card className="h-full cursor-pointer transition hover:shadow-lg hover:border-teal-300">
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

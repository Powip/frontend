"use client";

import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import Header from "@/components/header/Header";
import { TooltipProvider } from "@/components/ui/tooltip";
import { isSuperadmin } from "@/config/permissions.config";
import { useAuth } from "@/contexts/AuthContext";
import {
  useAdminClients,
  useAdminOverview,
  usePlatformUsage,
  useRefreshSuperadmin,
  useSuperadminCompanies,
  useUsersSummary,
} from "@/hooks/useSuperadminData";
import { horaLima } from "@/lib/superadmin/fechas";
import { cn } from "@/lib/utils";
import { StepUpProvider } from "./_components/acciones/StepUpDialog";

// FEAT-37 — /superadmin pasa a secciones con rutas propias, con la navegación por pestañas de Administración.

const SECCIONES = [
  { href: "/superadmin", label: "Resumen" },
  { href: "/superadmin/clientes", label: "Clientes" },
  { href: "/superadmin/altas", label: "Altas" },
  { href: "/superadmin/ingresos", label: "Ingresos" },
  { href: "/superadmin/unit-economics", label: "Unit Economics" },
  { href: "/superadmin/oportunidades", label: "Oportunidades" },
  { href: "/superadmin/usuarios", label: "Usuarios" },
  { href: "/superadmin/historial", label: "Historial" },
  { href: "/superadmin/integraciones", label: "Integraciones" },
  { href: "/superadmin/configuracion", label: "Configuración" },
  { href: "/superadmin/seguridad", label: "Seguridad" },
  { href: "/superadmin/crm", label: "CRM" },
];

function esActiva(href: string, pathname: string) {
  return href === "/superadmin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

function Actualizado() {
  const bloques = [useAdminOverview(), useAdminClients(), usePlatformUsage(), useUsersSummary(), useSuperadminCompanies()];
  const refrescar = useRefreshSuperadmin();
  const tiempos = bloques.map((b) => b.dataUpdatedAt).filter((t) => t > 0);
  const masViejo = tiempos.length > 0 ? Math.min(...tiempos) : null;
  return (
    <div className="flex items-center gap-2 text-[12px] text-pc-text-muted">
      {masViejo !== null && <span>Actualizado {horaLima(new Date(masViejo))}</span>}
      <button
        type="button"
        onClick={refrescar}
        aria-label="Actualizar datos"
        title="Actualizar datos"
        className="grid size-8 place-items-center rounded-lg border border-pc-border bg-pc-card outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary"
      >
        <RefreshCw className="size-4" aria-hidden />
      </button>
    </div>
  );
}

export default function SuperadminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/superadmin";
  const router = useRouter();
  const { auth, loading } = useAuth();
  const permitido = !!auth && isSuperadmin(auth.user);

  useEffect(() => {
    if (!loading && !permitido) router.replace("/");
  }, [loading, permitido, router]);

  if (loading || !permitido) return null;

  return (
    <div className="flex h-full min-w-0 max-w-full flex-col bg-pc-bg">
      <Header />
      <TooltipProvider delayDuration={200}>
        <div className="min-w-0 flex-1 overflow-auto bg-pc-bg font-sans text-[13px] text-pc-text">
          <header className="border-b border-pc-border bg-pc-card px-4 py-3 sm:px-6">
            <div className="flex flex-wrap items-center gap-2">
              <div className="mr-auto min-w-0">
                <h1 className="whitespace-nowrap text-lg font-extrabold tracking-wide text-pc-text sm:text-xl">SUPERADMIN</h1>
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-pc-text-muted">
                  Cómo está Powip · clientes, ingresos y uso
                </p>
              </div>
              <Actualizado />
            </div>
          </header>

          <nav aria-label="Secciones del superadmin" className="sticky top-0 z-20 border-b border-pc-border bg-pc-card">
            <ul className="flex gap-0.5 overflow-x-auto px-4 sm:px-5">
              {SECCIONES.map((seccion) => {
                const activa = esActiva(seccion.href, pathname);
                return (
                  <li key={seccion.href}>
                    <Link
                      href={seccion.href}
                      aria-current={activa ? "page" : undefined}
                      className={cn(
                        "block whitespace-nowrap border-b-[3px] px-3.5 py-3 text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-pc-primary",
                        activa
                          ? "border-pc-primary font-semibold text-pc-text"
                          : "border-transparent font-medium text-pc-text-muted hover:text-pc-primary",
                      )}
                    >
                      {seccion.label}
                    </Link>
                  </li>
                );
              })}
              <li className="ml-auto">
                <Link
                  href="/partners/admin"
                  className="block whitespace-nowrap px-3.5 py-3 text-[13px] font-medium text-pc-text-muted outline-none hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary"
                >
                  Partners →
                </Link>
              </li>
            </ul>
          </nav>

          {/* FEAT-37 T5-8: un solo diálogo del código de la 2FA para todas las acciones con dinero del panel. */}
          <StepUpProvider>
            <main className="space-y-5 p-4 sm:p-6">{children}</main>
          </StepUpProvider>
        </div>
      </TooltipProvider>
    </div>
  );
}

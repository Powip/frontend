"use client";

import {
  Activity,
  Bot,
  Building2,
  CircleHelp,
  DollarSign,
  Download,
  FileText,
  LayoutGrid,
  Link2,
  List,
  LogIn,
  Mail,
  Package,
  Plug,
  RefreshCw,
  Settings,
  Shield,
  ShieldCheck,
  Store,
  Target,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { useAvisosPanel } from "@/hooks/useAvisosPanel";
import { type IconoSeccion, puedeVer, type RolVerComo, SECCIONES_SA, seccionDe } from "@/lib/superadmin/navegacion";
import { cn } from "@/lib/utils";
import { AvatarInicial } from "../ui";

/**
 * FEAT-37 T6-1 — El menú lateral oscuro del mockup (`.sidebar`): marca, las 23 secciones que ve el rol de «Ver como»,
 * la tarjeta «Centro de Acción» con los avisos reales y el usuario con su menú. Desde `lg` queda fijo a la izquierda;
 * más angosto es un cajón que se abre con ☰ (`abierto`) y se cierra al elegir una sección, con Escape o tocando afuera.
 */

/** `navegacion.ts` guarda el NOMBRE del ícono; acá el componente. `HelpCircle` es el alias viejo de `CircleHelp`. */
const ICONOS: Record<IconoSeccion, LucideIcon> = {
  LayoutGrid,
  Target,
  LogIn,
  Activity,
  Building2,
  TrendingUp,
  Package,
  Link2,
  DollarSign,
  Users,
  RefreshCw,
  FileText,
  Shield,
  Plug,
  Store,
  Mail,
  Bot,
  HelpCircle: CircleHelp,
  Download,
  List,
  Settings,
  ShieldCheck,
};

/** Nombre y apellido de la sesión; sin nombre, el correo. */
export function nombreDeUsuario(user: { name?: string; surname?: string; email?: string } | null | undefined): string {
  const nombre = [user?.name, user?.surname].map((p) => p?.trim()).filter(Boolean).join(" ");
  return nombre || user?.email || "Superadmin";
}

export function MenuLateral({
  rol,
  pathname,
  abierto,
  onCerrar,
}: {
  rol: RolVerComo;
  pathname: string;
  abierto: boolean;
  onCerrar: () => void;
}) {
  const { auth, logout } = useAuth();
  const { avisos, esperando, incompleto } = useAvisosPanel();
  const activa = seccionDe(pathname).seccion.clave;
  const visibles = SECCIONES_SA.filter((s) => puedeVer(rol, s.clave));
  const nombre = nombreDeUsuario(auth?.user);
  const pendientes = avisos.length;
  // Mientras alguna consulta carga va «…» (cargar no es fallar). Ya asentado, sin todos los datos una lista vacía no es
  // «0 tareas»: va «—» y el aviso de que faltó leer algo.
  const textoPendientes = esperando
    ? "…"
    : incompleto && pendientes === 0
      ? "—"
      : `${pendientes} ${pendientes === 1 ? "tarea pendiente" : "tareas pendientes"}`;

  // Escape cierra el cajón (en pantalla chica).
  useEffect(() => {
    if (!abierto) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCerrar();
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [abierto, onCerrar]);

  return (
    <>
      {/* Fondo del cajón: solo debajo de `lg` y con el cajón abierto. */}
      {abierto && <div aria-hidden="true" onClick={onCerrar} className="fixed inset-0 z-40 bg-[rgba(16,20,40,0.42)] lg:hidden" />}

      <aside
        aria-label="Menú del superadmin"
        data-abierto={abierto ? "true" : "false"}
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[230px] shrink-0 flex-col bg-[var(--sa-sidebar)] text-[#C7CBD8] transition-transform duration-200",
          // Desde `lg`, sin `translate`: así no arma un bloque contenedor para el menú del usuario (posición fija).
          "lg:static lg:z-auto lg:h-full lg:translate-none lg:visible",
          abierto ? "translate-x-0" : "invisible -translate-x-full",
        )}
      >
        <div className="flex items-center gap-2.5 px-5 pb-[18px] pt-5">
          <div
            aria-hidden="true"
            className="grid size-[34px] place-items-center rounded-[10px] bg-[linear-gradient(135deg,#039A9B,#015E5F)] text-[15px] font-extrabold text-white shadow-[0_4px_12px_rgba(2,119,120,0.4)]"
          >
            P
          </div>
          <div className="text-[18px] font-extrabold tracking-[-0.3px] text-white">powip</div>
        </div>
        <div className="px-[22px] pb-1.5 pt-2 text-[11px] font-bold uppercase tracking-[1.2px] text-[#5A6178]">Super Admin</div>

        <nav
          aria-label="Secciones del superadmin"
          className="min-h-0 flex-1 overflow-y-auto px-3 py-0.5 [scrollbar-color:#2A3048_transparent] [scrollbar-width:thin]"
        >
          <ul>
            {visibles.map((seccion) => {
              const Icono = ICONOS[seccion.icono];
              const esActiva = seccion.clave === activa;
              return (
                <li key={seccion.clave}>
                  <Link
                    href={seccion.href}
                    onClick={onCerrar}
                    aria-current={esActiva ? "page" : undefined}
                    className={cn(
                      "mb-0.5 flex items-center gap-[11px] rounded-[9px] px-3 py-[9px] text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#039A9B]",
                      esActiva
                        ? "bg-[var(--sa-primary)] text-white shadow-[0_4px_12px_rgba(2,119,120,0.35)]"
                        : "text-[#AEB4C6] hover:bg-[var(--sa-sidebar-2)] hover:text-white",
                    )}
                  >
                    <Icono aria-hidden="true" className="size-[17px] shrink-0" />
                    <span className="truncate">{seccion.etiqueta}</span>
                    {seccion.insignia && (
                      <span className="ml-auto rounded-full bg-[#039A9B] px-[7px] py-0.5 text-[11px] font-bold leading-none text-white">
                        {seccion.insignia}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="border-t border-[#1E2439] p-3.5">
          <Link
            href="/superadmin#centro-de-accion"
            onClick={onCerrar}
            className="block rounded-[11px] bg-[var(--sa-sidebar-2)] p-3 outline-none hover:bg-[#1c2238] focus-visible:ring-2 focus-visible:ring-[#039A9B]"
          >
            <span className="mb-2 block text-[11px] text-[#9198AC]">Centro de Acción</span>
            <span className="flex items-center justify-between gap-2">
              <b className="text-[13px] text-white">{textoPendientes}</b>
              <span className="rounded-full bg-[var(--sa-primary)] px-[9px] py-[3px] text-[11px] font-bold text-white">Ver</span>
            </span>
            {incompleto && !esperando && (
              <span className="mt-1.5 block text-[11px] leading-snug text-[#F8A5AE]">No se pudieron leer todos los datos</span>
            )}
          </Link>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="mt-3 flex w-full items-center gap-2.5 rounded-[9px] px-1.5 py-1 text-left outline-none hover:bg-[var(--sa-sidebar-2)] focus-visible:ring-2 focus-visible:ring-[#039A9B]"
              >
                <AvatarInicial nombre={nombre} id={auth?.user?.id ?? nombre} />
                <span className="min-w-0">
                  <span className="block truncate text-[12px] font-semibold text-white">{nombre}</span>
                  <span className="block text-[11px] text-[#7C8296]">Super Admin</span>
                </span>
              </button>
            </DropdownMenuTrigger>
            {/* Sin Portal: el menú es hijo del `aside` y heredaría su gris claro. Lleva la tinta del panel. */}
            <DropdownMenuContent side="top" align="start" className="min-w-[200px] p-1.5 text-pc-text">
              <DropdownMenuItem
                asChild
                className="rounded-lg px-2.5 py-2 text-[12.5px] font-medium text-pc-text hover:text-pc-text focus:text-pc-text"
              >
                <Link href="/" onClick={onCerrar}>
                  Volver a Powip
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => logout()}
                className="rounded-lg px-2.5 py-2 text-[12.5px] font-medium text-pc-bad hover:text-pc-bad focus:text-pc-bad"
              >
                Cerrar sesión
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>
    </>
  );
}

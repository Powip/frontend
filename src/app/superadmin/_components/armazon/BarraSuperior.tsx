"use client";

import { CircleHelp, Crown, Menu, Moon, RefreshCw, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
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
import { esRolVerComo, ROLES_VER_COMO, type RolVerComo, seccionDe } from "@/lib/superadmin/navegacion";
import { AvatarInicial } from "../ui";
import { BuscadorGlobal } from "./BuscadorGlobal";
import { Campana } from "./Campana";
import { nombreDeUsuario } from "./MenuLateral";
import type { TituloPropio } from "./tituloPagina";

/**
 * FEAT-37 T6-1 — La barra superior del mockup (`.topbar`): título y subtítulo de la sección, «Actualizado» con refrescar,
 * el buscador global, «Ver como», la campana, ayuda, modo oscuro y el usuario. En pantalla chica suma ☰ para el menú.
 * Si la página puso su propio título (`tituloPropio`, ver `useTituloPagina`), va en lugar del de la sección.
 */

const BOTON_ICONO =
  "grid size-[34px] shrink-0 place-items-center rounded-[9px] border border-pc-border bg-pc-card text-pc-text-muted outline-none hover:bg-pc-surface-muted focus-visible:ring-2 focus-visible:ring-pc-primary";

const ROLES = Object.keys(ROLES_VER_COMO) as RolVerComo[];

/** Hora del dato más viejo de los bloques del panel y el botón para pedir todo de nuevo (el de hoy, sin cambios). */
function Actualizado() {
  const bloques = [useAdminOverview(), useAdminClients(), usePlatformUsage(), useUsersSummary(), useSuperadminCompanies()];
  const refrescar = useRefreshSuperadmin();
  const tiempos = bloques.map((b) => b.dataUpdatedAt).filter((t) => t > 0);
  const masViejo = tiempos.length > 0 ? Math.min(...tiempos) : null;
  return (
    <div className="flex shrink-0 items-center gap-2 text-[12px] text-pc-text-muted">
      {masViejo !== null && <span className="whitespace-nowrap">Actualizado {horaLima(new Date(masViejo))}</span>}
      <button type="button" onClick={refrescar} aria-label="Actualizar datos" title="Actualizar datos" className={BOTON_ICONO}>
        <RefreshCw className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export function BarraSuperior({
  pathname,
  tituloPropio,
  rol,
  onRol,
  onAbrirMenu,
}: {
  pathname: string;
  /** El título y el subtítulo que puso la página; sin ellos, los de la sección. */
  tituloPropio?: TituloPropio | null;
  rol: RolVerComo;
  onRol: (rol: RolVerComo) => void;
  onAbrirMenu: () => void;
}) {
  const { auth } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const { seccion, titulo: tituloSeccion, subtitulo: subtituloSeccion } = seccionDe(pathname);
  const titulo = tituloPropio?.titulo ?? tituloSeccion;
  const subtitulo = tituloPropio?.subtitulo ?? subtituloSeccion;
  const oscuro = resolvedTheme === "dark";
  const nombre = nombreDeUsuario(auth?.user);

  return (
    <header className="sticky top-0 z-30 flex shrink-0 flex-wrap items-center gap-x-[18px] gap-y-2.5 border-b border-pc-border bg-pc-card px-4 py-[13px] sm:px-[26px]">
      <button type="button" aria-label="Abrir menú" onClick={onAbrirMenu} className={`${BOTON_ICONO} lg:hidden`}>
        <Menu className="size-4" aria-hidden="true" />
      </button>

      <div className="min-w-0 max-w-full lg:max-w-[300px] 2xl:max-w-none">
        <h1 className="flex items-center gap-[7px] text-[17px] font-extrabold leading-tight tracking-[-0.3px] text-pc-text">
          <span className="truncate">{titulo}</span>
          {seccion.clave === "dashboard" && !tituloPropio && <Crown aria-hidden="true" className="size-4 shrink-0 text-[var(--sa-amber)]" />}
        </h1>
        <p title={subtitulo} className="mt-px truncate text-[11px] font-medium text-pc-text-muted">
          {subtitulo}
        </p>
      </div>

      <Actualizado />

      {/* En pantalla chica el buscador baja a su propia fila; desde `md` ocupa el espacio que queda. */}
      <div className="order-last flex min-w-0 basis-full md:order-none md:min-w-[180px] md:flex-1 md:basis-0">
        <BuscadorGlobal />
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-2.5 sm:gap-3.5">
        <label className="flex items-center gap-[7px] rounded-[9px] border border-pc-border bg-pc-card px-2.5 py-[5px] text-[11.5px] font-semibold text-pc-text focus-within:ring-2 focus-within:ring-pc-primary">
          <span className="hidden font-medium text-pc-text-muted sm:inline">Ver como:</span>
          <select
            aria-label="Ver como"
            value={rol}
            onChange={(e) => {
              if (esRolVerComo(e.target.value)) onRol(e.target.value);
            }}
            className="cursor-pointer border-none bg-transparent text-[11.5px] font-bold text-pc-primary outline-none"
          >
            {ROLES.map((clave) => (
              <option key={clave} value={clave}>
                {ROLES_VER_COMO[clave].etiqueta}
              </option>
            ))}
          </select>
        </label>

        <Campana />

        <button
          type="button"
          aria-label="Ayuda"
          title="Ayuda"
          onClick={() => toast("Centro de ayuda — documentación y soporte")}
          className={BOTON_ICONO}
        >
          <CircleHelp className="size-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          aria-label={oscuro ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
          title={oscuro ? "Modo claro" : "Modo oscuro"}
          onClick={() => setTheme(oscuro ? "light" : "dark")}
          className={BOTON_ICONO}
        >
          {oscuro ? <Sun className="size-4" aria-hidden="true" /> : <Moon className="size-4" aria-hidden="true" />}
        </button>

        {/* El avatar desde `lg`; el nombre y el rol recién desde `2xl`, donde entran sin apretar el buscador. */}
        <div title={nombre} className="hidden items-center gap-[9px] pl-1.5 lg:flex">
          <AvatarInicial nombre={nombre} id={auth?.user?.id ?? nombre} />
          <div className="hidden min-w-0 2xl:block">
            <div className="max-w-[160px] truncate text-[12.5px] font-bold leading-tight text-pc-text">{nombre}</div>
            <div className="text-[11px] text-pc-text-muted">Super Admin</div>
          </div>
        </div>
      </div>
    </header>
  );
}

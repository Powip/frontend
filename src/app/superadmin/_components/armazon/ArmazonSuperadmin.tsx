"use client";

import { Eye } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { isSuperadmin } from "@/config/permissions.config";
import { useAuth } from "@/contexts/AuthContext";
import { esRolVerComo, puedeVer, ROLES_VER_COMO, type RolVerComo, seccionDe } from "@/lib/superadmin/navegacion";
import { StepUpProvider } from "../acciones/StepUpDialog";
import { BarraSuperior } from "./BarraSuperior";
import { MenuLateral } from "./MenuLateral";
import { TituloPaginaContext, type TituloPropio } from "./tituloPagina";
import { useTemaEnBody } from "./useTemaEnBody";

/**
 * FEAT-37 T6-1 — El armazón del superadmin con el estilo del mockup: menú lateral, barra superior y el contenido, que
 * es lo único que scrollea. Solo para superadmins (el resto vuelve al inicio sin ver nada). La paleta y la fuente van en
 * `body` mientras está montado (`useTemaEnBody`), así los portales de Radix también la toman.
 *
 * «Ver como» es solo un filtro visual del menú (no un permiso): se recuerda en `localStorage` y, si el rol elegido no
 * ve la sección en la que se está, se va al Dashboard, como el mockup.
 *
 * Una página puede poner su propio título en la barra (`useTituloPagina`). Se guarda junto con la ruta en la que se puso y
 * la barra solo lo usa mientras esa sea la ruta actual: así, al navegar, nunca se ve un título de la página anterior, y
 * el de una página recién montada no se pierde (sus efectos corren antes que los de este armazón).
 */

const CLAVE_VER_COMO = "superadmin.verComo";

function leerRolGuardado(): RolVerComo {
  if (typeof window === "undefined") return "super";
  try {
    const guardado = window.localStorage.getItem(CLAVE_VER_COMO);
    return esRolVerComo(guardado) ? guardado : "super";
  } catch {
    return "super";
  }
}

function guardarRol(rol: RolVerComo) {
  try {
    window.localStorage.setItem(CLAVE_VER_COMO, rol);
  } catch {
    // Sin almacenamiento (modo privado, cuota): el rol vale solo hasta recargar.
  }
}

/** Un título propio y la ruta en la que se puso. */
interface TituloPuesto extends TituloPropio {
  pathname: string;
}

export function ArmazonSuperadmin({ claseFuente, children }: { claseFuente: string; children: ReactNode }) {
  const pathname = usePathname() ?? "/superadmin";
  const router = useRouter();
  const { auth, loading } = useAuth();
  const permitido = !!auth && isSuperadmin(auth.user);
  const [rol, setRol] = useState<RolVerComo>(leerRolGuardado);
  const [menuAbierto, setMenuAbierto] = useState(false);
  const cerrarMenu = useCallback(() => setMenuAbierto(false), []);
  const [tituloPuesto, setTituloPuesto] = useState<TituloPuesto | null>(null);
  // Cambia solo con la ruta: una página montada en la ruta nueva recibe la función nueva y pone su título con la ruta nueva.
  const ponerTitulo = useCallback(
    (t: TituloPropio | null) =>
      setTituloPuesto((actual) => {
        if (!t) return actual === null ? actual : null;
        if (actual && actual.pathname === pathname && actual.titulo === t.titulo && actual.subtitulo === t.subtitulo) return actual;
        return { pathname, titulo: t.titulo, subtitulo: t.subtitulo };
      }),
    [pathname],
  );
  const tituloPropio = tituloPuesto && tituloPuesto.pathname === pathname ? tituloPuesto : null;

  useTemaEnBody(claseFuente);

  useEffect(() => {
    if (!loading && !permitido) router.replace("/");
  }, [loading, permitido, router]);

  const cambiarRol = (nuevo: RolVerComo) => {
    setRol(nuevo);
    guardarRol(nuevo);
    if (!puedeVer(nuevo, seccionDe(pathname).seccion.clave)) router.push("/superadmin");
  };

  if (loading || !permitido) return null;

  return (
    <TooltipProvider delayDuration={200}>
      <div className="sa-armazon flex h-full min-h-0 bg-[var(--sa-bg)] text-[var(--sa-ink)]">
        <MenuLateral rol={rol} pathname={pathname} abierto={menuAbierto} onCerrar={cerrarMenu} />

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <BarraSuperior
            pathname={pathname}
            tituloPropio={tituloPropio}
            rol={rol}
            onRol={cambiarRol}
            onAbrirMenu={() => setMenuAbierto(true)}
          />

          {/* FEAT-37 T5-8: un solo diálogo del código de la 2FA para todas las acciones con dinero del panel. */}
          <StepUpProvider>
            <main className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-10 pt-4 sm:px-[26px] sm:pt-[22px]">
              {rol !== "super" && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-[10px] border border-[#F5D9A8] bg-[var(--sa-amber-soft)] px-3.5 py-2 text-[12px] text-[#8a5a08]"
                >
                  <Eye aria-hidden="true" className="size-3.5 shrink-0" />
                  <span>
                    Estás viendo la plataforma como <b>{ROLES_VER_COMO[rol].etiqueta}</b>. Este rol solo ve sus módulos
                    permitidos.
                  </span>
                </div>
              )}
              <TituloPaginaContext.Provider value={ponerTitulo}>{children}</TituloPaginaContext.Provider>
            </main>
          </StepUpProvider>
        </div>
      </div>
    </TooltipProvider>
  );
}

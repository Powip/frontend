"use client";
import Link from "next/link";
import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { Layers } from "lucide-react";
import { cn } from "@/lib/utils";
import { isBadgeActive } from "@/utils/navBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CRM_GROUPS, isCrmTabActive, type VentasChatTab } from "@/app/comercial/ventas-chat/tabs";
import { CrmNavCount } from "./CrmNavCounts";

/** Pantallas agrupadas en el orden del capítulo 5.1; lo que no tenga grupo conocido va al final. */
export function groupCrmTabs(tabs: VentasChatTab[]): { group: string; tabs: VentasChatTab[] }[] {
  const known = new Set<string>(CRM_GROUPS);
  const out = CRM_GROUPS.map((g) => ({ group: g as string, tabs: tabs.filter((t) => t.group === g) })).filter((g) => g.tabs.length > 0);
  const rest = tabs.filter((t) => !known.has(t.group));
  if (rest.length) out.push({ group: "Más", tabs: rest });
  return out;
}

// CRM v19 (cap. 5.1, pie del menú): dónde quedó lo que se movió. No se quitó ni se renombró nada.
const CAMBIOS: [string, string][] = [
  ["Productos en venta › Editar", "Mismo modal y pestañas; se suman Objeciones, Manual y guías, Difusiones y Cómo se reconoce"],
  ["Objeciones de un producto mezcladas con todas", "Cada objeción tiene su producto; en el chat salen primero las del producto"],
  ["Objeciones y respuestas", "Misma pantalla, con filtro y tabla por producto"],
  ["Rompe vistos y Seguimientos", "Siguen en el menú; arriba de ambas se cambia entre Rompe vistos de hoy · Reglas · Por producto"],
  ["Guion y material › Un producto", "Igual; también desde Productos en venta › Editar › Guion"],
  ["Ficha de venta", "Igual; suma manual, packs, upsell, rompe visto y objeciones del producto"],
  ["Embudo movido a mano", "Embudo: se mueve solo (se puede mover a mano)"],
  ["Difusiones", "Mismo modal, con producto y sus públicos"],
  ["Pantallas de Ventas por chat dentro del menú de Powip", "Siguen ahí; además, menú propio a la izquierda de cada pantalla"],
];

function CambiosDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Qué cambió y dónde quedó</DialogTitle>
          <DialogDescription>Versión 19 · sobre lo que ya está en POWIP · no se quitó ni se renombró nada</DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] overflow-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Antes estaba en</th>
                <th className="px-3 py-2 font-medium">Ahora está en</th>
              </tr>
            </thead>
            <tbody>
              {CAMBIOS.map(([antes, ahora]) => (
                <tr key={antes} className="border-t align-top">
                  <td className="px-3 py-2 text-muted-foreground">{antes}</td>
                  <td className="px-3 py-2 font-medium">{ahora}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>
            Entendido
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * CRM v19 (cap. 5): menú propio de Ventas por chat, a la izquierda del contenido.
 * Vista completa: 212 px con título, grupos, contadores y «Nuevo».
 * Vista enfocada: 60 px, solo íconos con el nombre en title.
 * Hasta 900 px se oculta: manda el selector «Pantalla» de la cabecera.
 */
/** Grupo que queda fijo al pie del menú: siempre a la vista, aunque la ventana sea baja. */
export const PINNED_CRM_GROUP = "Ajustes";

/**
 * Alto que de verdad se ve del área con scroll de la app (sin la barra de empresa ni avisos).
 * Revisión 4 · media 3: «max-h-screen» medía la ventana entera y el pie del menú quedaba fuera.
 */
function useVisibleHeight(ref: RefObject<HTMLElement | null>): number | null {
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const scroller = ref.current?.closest<HTMLElement>('[data-testid="app-scroll"]');
    const measure = () => setHeight(scroller?.clientHeight || window.innerHeight);
    measure();
    window.addEventListener("resize", measure);
    const ro = scroller && typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (scroller && ro) ro.observe(scroller);
    return () => {
      window.removeEventListener("resize", measure);
      ro?.disconnect();
    };
  }, [ref]);
  return height;
}

/**
 * CRM v19 (cap. 5): menú propio de Ventas por chat, a la izquierda del contenido.
 * Vista completa: 212 px con título, grupos, contadores y «Nuevo».
 * Vista enfocada: 60 px, solo íconos con el nombre en title.
 * Hasta 900 px se oculta: manda el selector «Pantalla» de la cabecera.
 * El grupo «Ajustes» y «Qué cambió y dónde quedó» van fijos al pie; si la ventana es baja,
 * solo se desliza la parte de arriba (Hoy, Qué vendemos, Automático, Resultados).
 */
export function CrmSideMenu({ tabs, pathname, focused }: { tabs: VentasChatTab[]; pathname: string; focused: boolean }) {
  const [cambios, setCambios] = useState(false);
  const asideRef = useRef<HTMLElement | null>(null);
  const visibleHeight = useVisibleHeight(asideRef);
  const groups = groupCrmTabs(tabs);
  const scrolling = groups.filter((g) => g.group !== PINNED_CRM_GROUP);
  const pinned = groups.filter((g) => g.group === PINNED_CRM_GROUP);
  const renderGroup = ({ group, tabs: items }: { group: string; tabs: VentasChatTab[] }, gi: number) => (
    <div key={group} role="group" aria-label={group} className={cn("flex flex-col gap-0.5", focused && "items-center")}>
      {focused ? (
        gi > 0 && <div aria-hidden className="my-1.5 w-9 border-t" />
      ) : (
        <div className="px-2 pb-0.5 pt-3 text-[11.5px] font-semibold text-muted-foreground [@media(max-height:820px)]:pt-1.5">{group}</div>
      )}
      {items.map((t) => {
        const active = isCrmTabActive(pathname, t.href);
        const Icon = t.icon;
        const nuevo = !focused && t.badge && isBadgeActive(t.badgeUntil);
        return (
          <Link
            key={t.href}
            href={t.href}
            title={t.label}
            aria-label={focused ? t.label : undefined}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex items-center rounded-[9px] text-[13.5px] transition-colors",
              focused ? "h-11 w-11 justify-center [@media(max-height:820px)]:h-10 [@media(max-height:820px)]:w-10" : "w-full gap-2 px-2 py-[7px] leading-tight [@media(max-height:820px)]:py-[5px]",
              active ? "bg-primary/10 font-semibold text-primary" : "text-foreground hover:bg-muted",
            )}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden />
            {/* A 212 px el nombre largo baja a una segunda línea en vez de cortarse. */}
            {!focused && <span className="min-w-0 break-words">{t.label}</span>}
            {nuevo && (
              <span className="ml-auto shrink-0 rounded-md bg-[var(--brand-accent)] px-1 py-px text-[10px] font-semibold text-white">{t.badge}</span>
            )}
            {focused ? (
              <span className="absolute -right-1 -top-0.5 [&>span]:ml-0">
                <CrmNavCount href={t.href} />
              </span>
            ) : (
              <CrmNavCount href={t.href} />
            )}
          </Link>
        );
      })}
    </div>
  );
  return (
    <aside
      ref={asideRef}
      data-testid="crm-side-menu"
      data-mode={focused ? "focus" : "full"}
      className={cn("shrink-0 border-r bg-card max-[900px]:hidden", focused ? "w-[60px]" : "w-[212px]")}
    >
      <nav
        aria-label="Ventas por chat"
        style={visibleHeight ? { maxHeight: visibleHeight } : undefined}
        className={cn(
          "sticky top-0 flex max-h-screen flex-col",
          focused ? "items-center px-2 py-3" : "px-2.5 pb-3 pt-3.5 [@media(max-height:820px)]:pb-2 [@media(max-height:820px)]:pt-2",
        )}
      >
        {!focused && (
          <div className="flex shrink-0 items-center gap-2 px-1.5 pb-2 text-[14.5px] font-bold">
            Ventas por chat
            <span className="rounded-md bg-primary px-1.5 py-px text-[9.5px] font-bold text-white">Add-on</span>
          </div>
        )}
        <div
          data-testid="crm-side-menu-scroll"
          className={cn("flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto", focused && "w-full items-center")}
        >
          {scrolling.map(renderGroup)}
        </div>
        {(pinned.length > 0 || !focused) && (
          <div
            data-testid="crm-side-menu-pinned"
            className={cn("flex shrink-0 flex-col gap-0.5 border-t", focused ? "mt-1.5 w-full items-center pt-0.5" : "mt-1 pt-0.5")}
          >
            {pinned.map((g) => renderGroup(g, 0))}
            {!focused && (
              <div className="px-1 pt-2">
                <Button type="button" variant="outline" size="sm" className="h-auto min-h-8 w-full justify-start gap-2 whitespace-normal py-1.5 text-left leading-tight" onClick={() => setCambios(true)}>
                  <Layers className="h-4 w-4" aria-hidden />
                  Qué cambió y dónde quedó
                </Button>
              </div>
            )}
          </div>
        )}
      </nav>
      {cambios && <CambiosDialog open={cambios} onOpenChange={setCambios} />}
    </aside>
  );
}

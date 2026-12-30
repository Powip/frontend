"use client";
import Link from "next/link";
import { useState } from "react";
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
export function CrmSideMenu({ tabs, pathname, focused }: { tabs: VentasChatTab[]; pathname: string; focused: boolean }) {
  const [cambios, setCambios] = useState(false);
  const groups = groupCrmTabs(tabs);
  return (
    <aside
      data-testid="crm-side-menu"
      data-mode={focused ? "focus" : "full"}
      className={cn("shrink-0 border-r bg-card max-[900px]:hidden", focused ? "w-[60px]" : "w-[212px]")}
    >
      <nav
        aria-label="Ventas por chat"
        className={cn(
          "sticky top-0 flex max-h-screen flex-col gap-0.5 overflow-y-auto",
          // Pantallas bajas (1366×768): todo el menú, «Ajustes» incluido, entra sin descubrir un scroll.
          focused ? "items-center px-2 py-3" : "px-2.5 pb-4 pt-3.5 [@media(max-height:820px)]:pb-2 [@media(max-height:820px)]:pt-2",
        )}
      >
        {!focused && (
          <div className="flex items-center gap-2 px-1.5 pb-2 text-[14.5px] font-bold">
            Ventas por chat
            <span className="rounded-md bg-primary px-1.5 py-px text-[9.5px] font-bold text-white">Add-on</span>
          </div>
        )}
        {groups.map(({ group, tabs: items }, gi) => (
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
        ))}
        {!focused && (
          <div className="mt-3 border-t px-1 pt-2.5 [@media(max-height:820px)]:mt-2 [@media(max-height:820px)]:pt-2">
            <Button type="button" variant="outline" size="sm" className="h-auto min-h-8 w-full justify-start gap-2 whitespace-normal py-1.5 text-left leading-tight" onClick={() => setCambios(true)}>
              <Layers className="h-4 w-4" aria-hidden />
              Qué cambió y dónde quedó
            </Button>
          </div>
        )}
      </nav>
      {cambios && <CambiosDialog open={cambios} onOpenChange={setCambios} />}
    </aside>
  );
}

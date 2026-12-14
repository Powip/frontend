"use client";

/**
 * FEAT-37 T6 — piezas de los datos de ejemplo del superadmin: lo que todavía no existe en el servidor se dibuja con datos
 * inventados, siempre marcado como tal. `NEXT_PUBLIC_SUPERADMIN_EJEMPLOS=off` los oculta (ver `flag.ts`) y las secciones
 * de muestra pasan a decir «Próximamente».
 */

import type { LucideIcon } from "lucide-react";
import { Construction, FlaskConical } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { ejemplosVisibles } from "@/lib/superadmin/ejemplo/flag";
import { cn } from "@/lib/utils";

/** La insignia gris que acompaña a todo bloque con datos de ejemplo. */
export function InsigniaEjemplo({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full bg-[var(--sa-gray-soft,var(--pc-border-soft))] px-2.5 py-0.5 text-[11px] font-bold text-[color:var(--sa-gray-ink,var(--pc-text-muted))]",
        className,
      )}
    >
      Datos de ejemplo
    </span>
  );
}

/** La franja de arriba de una sección entera de muestra. */
export function FranjaMuestra() {
  return (
    <div
      role="note"
      className="mb-3.5 flex items-center gap-2 rounded-[10px] border border-pc-warn/30 bg-pc-warn-soft px-3.5 py-2 text-[12px] text-pc-warn"
    >
      <FlaskConical aria-hidden="true" className="size-4 shrink-0" />
      <span>Sección de muestra: todavía no está construida y los datos son de ejemplo</span>
    </div>
  );
}

/** `.placeholder` del mockup: lo que todavía no existe, con borde punteado. */
export function Proximamente({ titulo, descripcion, icono: Icono = Construction }: { titulo: string; descripcion?: string; icono?: LucideIcon }) {
  return (
    <section
      aria-label={titulo}
      className="rounded-[14px] border border-dashed border-pc-border bg-pc-card px-6 py-16 text-center text-pc-text-muted"
    >
      <div
        aria-hidden="true"
        className="mx-auto mb-3.5 grid size-[52px] place-items-center rounded-[14px] bg-pc-primary-soft text-pc-primary"
      >
        <Icono className="size-[26px]" />
      </div>
      <h3 className="mb-1.5 text-base font-bold text-pc-text">{titulo}</h3>
      <p className="text-[13px] font-semibold text-pc-primary">Próximamente</p>
      {descripcion && <p className="mx-auto mt-1.5 max-w-md text-[13px]">{descripcion}</p>}
    </section>
  );
}

/** El aviso de un botón de ejemplo: todavía no hace nada. */
export function todaviaNoDisponible(): void {
  toast("Todavía no disponible");
}

/** Muestra a sus hijos solo si los datos de ejemplo están prendidos. */
export function SoloEjemplo({ children }: { children: ReactNode }) {
  return ejemplosVisibles() ? <>{children}</> : null;
}

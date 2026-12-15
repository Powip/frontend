"use client";

import type { ReactNode } from "react";

// FEAT-37 — piezas de la ficha de un cliente que comparten sus secciones (ClienteFicha y la de T5-4, «Operación»).

export function Seccion({ titulo, extra, children }: { titulo: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="space-y-2 border-t border-pc-border-soft pt-4">
      <h3 className="flex flex-wrap items-baseline gap-x-2 text-[11px] font-bold uppercase tracking-[0.08em] text-pc-text-muted">
        {titulo}
        {extra && <span className="text-[11px] font-normal normal-case tracking-normal">{extra}</span>}
      </h3>
      {children}
    </section>
  );
}

export function Dato({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 text-[13px]">
      <dt className="text-pc-text-muted">{label}</dt>
      <dd className="text-right font-medium text-pc-text">{children || "—"}</dd>
    </div>
  );
}

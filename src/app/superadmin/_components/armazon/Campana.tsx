"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { useAvisosPanel } from "@/hooks/useAvisosPanel";
import type { InsightsAlert } from "@/lib/superadmin/types";
import { cn } from "@/lib/utils";

/**
 * FEAT-37 T6-1 — La campana de la barra superior (`.ico-btn .dot` + `.dd-notif` del mockup): el contador y la lista de los
 * mismos avisos de «Qué atender hoy» (`useAvisosPanel`). Cada aviso lleva a su sección; el punto de color es el tono que
 * calcula el servidor (rojo = urgente, ámbar = atender, azul = informativo).
 */

const PUNTO: Record<InsightsAlert["tone"], string> = {
  bad: "bg-[var(--sa-red)]",
  warn: "bg-[var(--sa-amber)]",
  info: "bg-[var(--sa-blue)]",
};

export function Campana() {
  const { avisos, esperando, incompleto } = useAvisosPanel();
  const [abierta, setAbierta] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const idPanel = useId();
  const cantidad = avisos.length;
  const etiqueta = `Avisos (${cantidad})`;

  // Un clic afuera o Escape la cierran.
  useEffect(() => {
    if (!abierta) return;
    const afuera = (e: MouseEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAbierta(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Si el foco estaba adentro del panel, vuelve al botón en lugar de perderse.
      if (raiz.current?.contains(document.activeElement)) boton.current?.focus();
      setAbierta(false);
    };
    document.addEventListener("mousedown", afuera);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", afuera);
      document.removeEventListener("keydown", escape);
    };
  }, [abierta]);

  return (
    <div ref={raiz} className="relative">
      <button
        ref={boton}
        type="button"
        aria-label={etiqueta}
        aria-haspopup="dialog"
        aria-expanded={abierta}
        aria-controls={abierta ? idPanel : undefined}
        onClick={() => setAbierta((a) => !a)}
        className="relative grid size-[34px] place-items-center rounded-[9px] border border-pc-border bg-pc-card text-pc-text-muted outline-none hover:bg-pc-surface-muted focus-visible:ring-2 focus-visible:ring-pc-primary"
      >
        <Bell aria-hidden="true" className="size-4" />
        {cantidad > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-[var(--sa-red)] px-1 text-[11px] font-bold leading-none text-white"
          >
            {cantidad > 99 ? "99+" : cantidad}
          </span>
        )}
      </button>

      {abierta && (
        <div
          id={idPanel}
          role="dialog"
          aria-label={etiqueta}
          className="absolute right-0 top-11 z-[70] max-h-[70vh] w-[340px] max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-pc-border bg-pc-card text-pc-text shadow-[0_12px_40px_rgba(16,20,40,0.18)]"
        >
          <div className="border-b border-pc-border px-3.5 py-3 text-[13px] font-bold">{etiqueta}</div>
          {cantidad === 0 ? (
            // Una lista vacía solo es un «todo bien» si ya llegó todo y se pudo leer todo: esperando o incompleta no lo es.
            <p className="px-3.5 py-4 text-[12px] text-pc-text-muted">
              {esperando ? "Cargando avisos…" : incompleto ? "Sin avisos con los datos que llegaron" : "No hay nada para atender hoy"}
            </p>
          ) : (
            <ul>
              {avisos.map((aviso) => (
                <li key={aviso.id} className="border-b border-pc-border-soft last:border-b-0">
                  <Link
                    href={aviso.href}
                    onClick={() => setAbierta(false)}
                    className="flex gap-2.5 px-3.5 py-[11px] text-[12px] font-medium outline-none hover:bg-pc-surface-muted focus-visible:bg-pc-surface-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pc-primary"
                  >
                    <span aria-hidden="true" data-tono={aviso.tone} className={cn("mt-[5px] size-2 shrink-0 rounded-full", PUNTO[aviso.tone])} />
                    <span>{aviso.text}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {/* Cargar no es fallar: mientras falta alguna consulta va una línea tenue; el rojo es solo para fallas ya asentadas. */}
          {esperando && cantidad > 0 && (
            <p className="border-t border-pc-border-soft px-3.5 py-2.5 text-[12px] text-pc-text-muted">Todavía cargando algunos datos</p>
          )}
          {!esperando && incompleto && (
            <p className="border-t border-pc-border-soft px-3.5 py-2.5 text-[12px] text-pc-bad">No se pudieron leer todos los datos.</p>
          )}
        </div>
      )}
    </div>
  );
}

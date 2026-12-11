"use client";

import { useState } from "react";
import { enlaceWhatsApp, estadoAviso, textoCanal, textoErrorAviso } from "@/lib/superadmin/cobranza";
import { diaCorto } from "@/lib/superadmin/fechas";
import type { AvisoCobro } from "@/lib/superadmin/types";
import { MarcarAvisadoDialog } from "./acciones/CobranzaDialogs";
import { Pastilla } from "./ui";

// FEAT-37 T5-5 — piezas de un recordatorio de cobro que comparten «Cobranza de hoy» (Ingresos) y la ficha del cliente.

const BOTON =
  "inline-flex items-center whitespace-nowrap rounded-lg border border-pc-border px-2 py-1 text-[12px] font-semibold outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary";

/** La línea chica debajo del estado: por qué no corresponde, a quién salió, qué falló o quién lo avisó. */
export function detalleAviso(a: AvisoCobro): string | null {
  switch (a.status) {
    case "SKIPPED":
      return a.skipText ?? a.skipReason;
    case "SENT":
      return [a.sentTo ? `a ${a.sentTo}` : null, a.sentAt ? `el ${diaCorto(a.sentAt)}` : null].filter(Boolean).join(" ") || null;
    case "FAILED":
      return [`${a.attempts} ${a.attempts === 1 ? "intento" : "intentos"}`, a.lastError ? textoErrorAviso(a.lastError) : null]
        .filter(Boolean)
        .join(" · ");
    case "MARKED":
      return a.marked
        ? [textoCanal(a.marked.channel), `el ${diaCorto(a.marked.at)}`, a.marked.note].filter(Boolean).join(" · ")
        : null;
    default:
      if (a.lastError) return `Esperando: ${textoErrorAviso(a.lastError)}`;
      return a.dryRunAt ? `Se habría mandado el ${diaCorto(a.dryRunAt)} (prueba)` : null;
  }
}

/** El estado del aviso con su color y, debajo, el detalle. */
export function EstadoDelAviso({ aviso }: { aviso: AvisoCobro }) {
  const { texto, tono } = estadoAviso(aviso);
  const detalle = detalleAviso(aviso);
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <Pastilla tono={tono}>{texto}</Pastilla>
      {detalle && <span className="text-[11.5px] text-pc-text-muted">{detalle}</span>}
    </span>
  );
}

/**
 * «Abrir WhatsApp» (solo con teléfono, con el texto fijo del backend) y «Marcar avisado» (no en uno ya marcado). `nombre` es
 * el que muestra el diálogo.
 */
export function AccionesAviso({ aviso, nombre }: { aviso: AvisoCobro; nombre: string }) {
  const [marcando, setMarcando] = useState(false);
  const enlace = enlaceWhatsApp(aviso);
  return (
    <span className="inline-flex flex-wrap justify-end gap-1.5">
      {enlace && (
        <a
          href={enlace}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Abrir WhatsApp con ${nombre}`}
          onClick={(e) => e.stopPropagation()}
          className={BOTON}
        >
          Abrir WhatsApp
        </a>
      )}
      {aviso.status !== "MARKED" && (
        <button
          type="button"
          aria-label={`Marcar avisado a ${nombre}`}
          onClick={(e) => {
            e.stopPropagation();
            setMarcando(true);
          }}
          className={BOTON}
        >
          Marcar avisado
        </button>
      )}
      {marcando && <MarcarAvisadoDialog aviso={aviso} nombre={nombre} onClose={() => setMarcando(false)} />}
    </span>
  );
}

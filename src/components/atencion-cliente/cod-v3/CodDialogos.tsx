"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { LeadCod } from "@/services/codService";
import { fechaLimaISO, linkWhatsApp, valorFechaLima } from "./codFormat";

/** Un estado que pide fecha: la misma para todos los leads elegidos. */
export function FechaDialogo({ estado, cantidad, onCerrar, onGuardar }: {
  estado: string; cantidad: number; onCerrar: () => void; onGuardar: (venceAt: string, nota?: string) => void;
}) {
  const [cuando, setCuando] = useState("");
  const [nota, setNota] = useState("");
  const venceAt = fechaLimaISO(cuando);
  const pasada = !!venceAt && new Date(venceAt) <= new Date();
  return (
    <Dialog open onOpenChange={(abierto) => { if (!abierto) onCerrar(); }}>
      <DialogContent className="cod-v3 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{`Pasar ${cantidad === 1 ? "1 lead" : `${cantidad} leads`} a «${estado}»`}</DialogTitle>
          <DialogDescription>Quedan en la agenda para esa fecha y hora.</DialogDescription>
        </DialogHeader>
        <div className="f">
          <label htmlFor="cod-cuando">¿Cuándo volver a llamar?</label>
          <input id="cod-cuando" type="datetime-local" min={valorFechaLima(new Date())} value={cuando} onChange={(e) => setCuando(e.target.value)} />
          {pasada ? <p className="e" role="alert">Elige una fecha que todavía no pasó.</p> : null}
        </div>
        <div className="f">
          <label htmlFor="cod-nota">Nota (opcional)</label>
          <textarea id="cod-nota" rows={2} maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} />
        </div>
        <DialogFooter>
          <button type="button" className="btn" onClick={onCerrar}>Cancelar</button>
          <button type="button" className="btn p" disabled={!venceAt || pasada} onClick={() => { if (venceAt) onGuardar(venceAt, nota.trim() || undefined); }}>Guardar</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** WhatsApp a varios: un enlace por cliente. Abrir muchas pestañas de golpe lo bloquea el navegador. */
export function WhatsAppDialogo({ leads, tiendaDe, onCerrar }: { leads: LeadCod[]; tiendaDe: (id: string) => string; onCerrar: () => void }) {
  const [abiertos, setAbiertos] = useState<ReadonlySet<string>>(new Set());
  return (
    <Dialog open onOpenChange={(abierto) => { if (!abierto) onCerrar(); }}>
      <DialogContent className="cod-v3 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>WhatsApp de confirmación</DialogTitle>
          <DialogDescription>{`Abre cada chat con el mensaje ya escrito. ${abiertos.size} de ${leads.length} abiertos.`}</DialogDescription>
        </DialogHeader>
        <ul className="wa-lista">
          {leads.map((l) => {
            const url = linkWhatsApp(l, tiendaDe(l.tiendaId));
            return (
              <li key={l.id}>
                <span><b>{l.cliente.nombre}</b><span className="mut xs"> · {l.numero}</span></span>
                {url
                  ? <a className={`btn xs ${abiertos.has(l.id) ? "" : "wa"}`} href={url} target="_blank" rel="noopener noreferrer"
                      onClick={() => setAbiertos((v) => new Set(v).add(l.id))}>{abiertos.has(l.id) ? "✓ Abierto" : "Abrir chat"}</a>
                  : <span className="tag t-bad">Sin teléfono</span>}
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useSolicitudes } from "@/hooks/useGuiasT4";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { NuevaSolicitudDialog } from "./NuevaSolicitudDialog";
import { SolicitudDialog } from "./SolicitudDialog";
import { abierta, ESTADOS, resumenSolicitud, TIPOS } from "./solicitudes";

/** FEAT-43 T4 — «¿Hay un error en estos datos?» en el detalle del pedido, con sus solicitudes. */
export function SolicitudesPedido({ orderId, cerrado, sale, faltaAgencia, onGuardada }: {
  orderId: string;
  cerrado: boolean;
  /** El pedido ya salió: el cambio lo hace el administrador. */
  sale: boolean;
  /** Texto escrito donde debería haber una agencia elegida. */
  faltaAgencia?: string | null;
  onGuardada?: () => void;
}) {
  const v23 = useGuiasV23();
  const { data } = useSolicitudes(orderId);
  const [abierto, setAbierto] = useState(false);
  const [detalle, setDetalle] = useState<string | null>(null);
  if (!v23) return null;
  const caja = "flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm";
  return (
    <div className="space-y-3" data-testid="solicitudes-pedido">
      {faltaAgencia && !cerrado && (
        <div className={`${caja} border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200`}>
          <p className="min-w-0 flex-[1_1_240px]">
            <b>Falta elegir la agencia.</b> «{faltaAgencia}» está escrito como texto. Así es fácil que salga a otra ciudad.
          </p>
          <Button size="sm" onClick={() => setAbierto(true)}>Elegir agencia</Button>
        </div>
      )}
      <div className={caja}>
        <p className="min-w-0 flex-[1_1_240px]">
          <b>¿Hay un error en estos datos?</b>
          <span className="block text-muted-foreground">
            {cerrado ? "El pedido ya está cerrado." : sale ? "Destino, segundo contacto o clave. Lo hace el administrador." : "Todavía no sale: corrígelo al instante."}
          </span>
        </p>
        {!cerrado && <Button size="sm" variant="outline" onClick={() => setAbierto(true)}>{sale ? "Pedir un cambio" : "Cambiar datos"}</Button>}
      </div>
      {data?.items?.map((s) => (
        <div key={s.id} className={`${caja} border-amber-200 bg-[#fff8e6] dark:border-amber-500/30 dark:bg-amber-500/10`}>
          <p className="min-w-0 flex-[1_1_240px]">
            <b>{TIPOS[s.tipo].titulo}: {ESTADOS[s.estado].titulo.toLowerCase()}</b>
            <span className="block">
              {resumenSolicitud(s)}
              {!abierta(s) ? (s.respuesta ? `. ${s.respuesta}` : "") : s.tipo !== "contacto" ? ". La clave y los recordatorios están en pausa." : ""}
            </span>
          </p>
          <Button size="sm" variant="outline" onClick={() => setDetalle(s.id)}>Ver solicitud</Button>
        </div>
      ))}
      {detalle && <SolicitudDialog id={detalle} orderId={orderId} onClose={() => { setDetalle(null); onGuardada?.(); }} />}
      {abierto && <NuevaSolicitudDialog orderId={orderId} onClose={() => setAbierto(false)} onGuardada={onGuardada} />}
    </div>
  );
}

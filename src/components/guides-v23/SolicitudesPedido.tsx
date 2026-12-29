"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { soles } from "@/components/liquidaciones-courier/liquidationFormat";
import { useCambiosPedido } from "@/hooks/useCambios";
import { useSolicitudes } from "@/hooks/useGuiasT4";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { NuevaSolicitudDialog } from "./NuevaSolicitudDialog";
import { SolicitudDialog } from "./SolicitudDialog";
import { accionCambio, type PedidoConCambios, TIPO_CAMBIO, tonoCambio } from "./cambios";
import { Pildora } from "./piezas";
import { abierta, ESTADOS, resumenSolicitud, TIPOS } from "./solicitudes";

/** FEAT-43 T4 — «¿Hay un error en estos datos?» en el detalle del pedido, con sus solicitudes. */
export function SolicitudesPedido({ orderId, pedido, cerrado, sale, faltaAgencia, onGuardada, onCambio }: {
  orderId: string;
  pedido: PedidoConCambios & { status: string };
  /** La ventana la abre quien muestra el pedido: al guardar se recarga y esta caja se desmonta. */
  onCambio: (cambioId?: string) => void;
  cerrado: boolean;
  /** El pedido ya salió: el cambio lo hace el administrador. */
  sale: boolean;
  /** Texto escrito donde debería haber una agencia elegida. */
  faltaAgencia?: string | null;
  onGuardada?: () => void;
}) {
  const v23 = useGuiasV23();
  const { data } = useSolicitudes(orderId);
  const { data: casos } = useCambiosPedido(orderId, !!pedido.cambios?.length);
  const [abierto, setAbierto] = useState(false);
  const [detalle, setDetalle] = useState<string | null>(null);
  if (!v23) return null;
  const accion = accionCambio(pedido);
  // Con un caso en curso, «Ver cambio» va en su propia tarjeta, más abajo.
  const nuevo = accion && !("id" in accion) ? accion : null;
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
            {cerrado ? `El pedido ya está cerrado.${nuevo ? " Si faltó algo o hay que cambiarlo, regístralo aquí." : ""}` : sale ? "Destino, segundo contacto o clave. Lo hace el administrador." : "Todavía no sale: corrígelo al instante."}
          </span>
        </p>
        {!cerrado && <Button size="sm" variant="outline" onClick={() => setAbierto(true)}>{sale ? "Pedir un cambio" : "Cambiar datos"}</Button>}
        {nuevo && <Button size="sm" variant="outline" onClick={() => onCambio()}>{nuevo.texto}</Button>}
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
      {casos?.cambios.filter((c) => c.estado !== "anulado").map((c) => (
        <div key={c.id} className={caja} data-testid={`caso-${c.codigo}`}>
          <p className="min-w-0 flex-[1_1_240px]">
            <b>{TIPO_CAMBIO[c.tipo].nombre} {c.codigo}</b> <Pildora tono={tonoCambio(c)}>{c.estadoTexto}</Pildora>
            <span className="block">{c.motivo}{c.vinculado && c.vinculadoId !== orderId && c.cobrar > 0 ? `. Aparte, ${soles(c.cobrar)} se cobran con ${c.vinculado}.` : ""}
              {c.aFavor > 0 && c.destinoAFavor === "saldo" ? ` Saldo a favor para su próxima compra: ${soles(c.aFavor)}.` : ""}</span>
          </p>
          <Button size="sm" variant="outline" onClick={() => onCambio(c.id)}>Ver cambio</Button>
        </div>
      ))}
      {detalle && <SolicitudDialog id={detalle} orderId={orderId} onClose={() => { setDetalle(null); onGuardada?.(); }} />}
      {abierto && <NuevaSolicitudDialog orderId={orderId} onClose={() => setAbierto(false)} onGuardada={onGuardada} />}
    </div>
  );
}

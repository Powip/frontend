"use client";

import { History } from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { useOrderDetailModal } from "@/components/orders/OrderDetailModal";
import type { CcPedidoPrevio } from "@/interfaces/IOrder";

const ESTADO_LABEL: Record<CcPedidoPrevio["status"], string> = {
  EN_ENVIO: "En camino",
  DESPACHADO: "Despachado",
  ENTREGADO: "Entregado",
};

/**
 * Aviso en la fila de Gestión CC: el mismo cliente ya tiene un pedido en camino,
 * despachado o entregado. Solo informa; la asesora decide si es la misma compra
 * (anular) o una recompra real (confirmar). El número abre el detalle de ese pedido.
 */
export function CcPedidoPrevioAviso({ previo }: { previo: CcPedidoPrevio | null | undefined }) {
  return previo ? <AvisoConPedido previo={previo} /> : null;
}

function AvisoConPedido({ previo }: { previo: CcPedidoPrevio }) {
  const { openOrderDetail } = useOrderDetailModal();
  const fecha = previo.createdAt ? format(new Date(previo.createdAt), "dd/MM/yy", { locale: es }) : null;
  return (
    <div
      data-testid="cc-pedido-previo"
      className="mt-1 flex max-w-[200px] items-start gap-1 whitespace-normal rounded-md border border-amber-200 bg-amber-50 px-1.5 py-1 text-[11px] leading-snug text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
      title="Revisa si es la misma compra antes de confirmar. Si es una recompra real, confírmala normal."
    >
      <History className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
      <span>
        Cliente ya tiene pedido{" "}
        <button
          type="button"
          className="font-mono font-semibold underline underline-offset-2 hover:text-amber-950 dark:hover:text-amber-100"
          aria-label={`Ver detalle del pedido ${previo.orderNumber}`}
          onClick={(e) => {
            e.stopPropagation();
            openOrderDetail(previo.id);
          }}
        >
          {previo.orderNumber}
        </button>
        <span className="block text-amber-700/80 dark:text-amber-400/80">
          {ESTADO_LABEL[previo.status]}
          {fecha ? ` · ${fecha}` : ""}
        </span>
      </span>
    </div>
  );
}

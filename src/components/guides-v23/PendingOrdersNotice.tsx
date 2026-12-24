"use client";

import { Loader2, Trash2, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";

interface PendingOrdersNoticeProps {
  /** Pedidos pendientes y cuántos de ellos están marcados. */
  pending: number;
  marked: number;
  /** Pedidos de la guía que ya salieron. */
  departed: number;
  /** Se está consultando a Shalom por los vencidos. */
  checking?: boolean;
  onRegister: () => void;
  onRemove: () => void;
  onToggleAll: (checked: boolean) => void;
}

/** Aviso sobre la lista de pedidos: cuántos no salieron en Shalom, registrarlos o quitarlos de la guía. */
export function PendingOrdersNotice({ pending, marked, departed, checking = false, onRegister, onRemove, onToggleAll }: PendingOrdersNoticeProps) {
  if (pending === 0) return null;
  const one = pending === 1;
  const title =
    departed === 0
      ? `${pending} ${one ? "pedido" : "pedidos"} por registrar en Shalom.`
      : `${pending} ${one ? "pedido no salió" : "pedidos no salieron"} en Shalom.`;
  return (
    <div
      role="region"
      aria-label="Pedidos por registrar en Shalom"
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[10px] border border-[#f0cf6b] bg-[#fff7e0] px-4 py-3 text-sm text-[#6d3206] dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <p className="min-w-0 flex-[1_1_300px]">
        <strong className="font-semibold">{title}</strong>
        <br />
        {departed === 0
          ? "Todavía no tienen guía de Shalom."
          : "Se registran solo estos. Los demás conservan su guía y no se envían otra vez."}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={onRegister} disabled={checking} className="bg-orange-500 text-white hover:bg-orange-600">
          {checking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Truck className="mr-2 h-4 w-4" />}
          Registrar en Shalom ({marked || pending})
        </Button>
        <Button type="button" variant="outline" onClick={onRemove} disabled={marked === 0} className="border-primary text-primary">
          <Trash2 className="mr-2 h-4 w-4" />
          Quitar de la guía ({marked})
        </Button>
      </div>
      <div className="flex basis-full flex-wrap items-center gap-x-4 gap-y-1">
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-gray-300"
            checked={marked === pending}
            onChange={(event) => onToggleAll(event.target.checked)}
          />
          {one ? "Marcar el pendiente" : `Marcar los ${pending} pendientes`}
        </label>
        <span className="text-[13px]">
          {marked > 0
            ? `${marked} ${marked === 1 ? "marcado: regístralo ahora o quítalo para que salga" : "marcados: regístralos ahora o quítalos para que salgan"} en otra guía.`
            : "Si no marcas ninguno, se registran todos. Marca los que quieras quitar."}
        </span>
      </div>
    </div>
  );
}

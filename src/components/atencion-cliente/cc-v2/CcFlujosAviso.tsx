"use client";

import { Bot } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FlujosConfirmation } from "@/interfaces/IOrder";

/**
 * Aviso de Gestión CC (fila de la lista y detalle del pedido): Flujos Inteligentes confirmó este
 * pedido de Shopify pero Powip no pudo confirmar la compra solo (`REVIEW`). El texto, que ya empieza
 * con «Confirmado por Flujos…», lo arma ms-ventas y se muestra tal cual. Solo informa: la asesora
 * revisa y confirma el pedido con el flujo de siempre. Con `CONFIRMED`, `ALREADY_HANDLED` o sin
 * vínculo no hay nada que avisar.
 */
export function CcFlujosAviso({
  confirmation,
  className,
}: {
  confirmation?: FlujosConfirmation | null;
  /** Para cambiar el ancho: en la fila de la tabla es angosto; en el detalle del pedido, el de la pantalla. */
  className?: string;
}) {
  const notice = confirmation?.outcome === "REVIEW" ? confirmation.notice : null;
  if (!notice?.trim()) return null;
  return (
    <div
      data-testid="cc-flujos-aviso"
      className={cn(
        "mt-1 flex max-w-[200px] items-start gap-1 whitespace-normal rounded-md border border-amber-200 bg-amber-50 px-1.5 py-1 text-[11px] leading-snug text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300",
        className,
      )}
    >
      <Bot className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{notice}</span>
    </div>
  );
}

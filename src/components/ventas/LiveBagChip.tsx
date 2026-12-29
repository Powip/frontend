import { accumulatingText, isAccumulating, type OrderLiveBag } from "@/utils/liveBagOrders";

/** «🛍 Acumulando» bajo el estado de la venta: la bolsa de Live sigue abierta. */
export function LiveBagChip({ liveBag, className = "" }: { liveBag?: OrderLiveBag | null; className?: string }) {
  if (!isAccumulating(liveBag)) return null;
  return (
    <span
      data-testid="live-bag-chip"
      title="El cliente sigue sumando compras a esta bolsa. Se cierra desde Live › Apartados › Bolsas abiertas."
      className={`inline-flex w-fit flex-col rounded-lg border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold leading-tight text-violet-800 dark:border-violet-800 dark:bg-violet-950/30 dark:text-violet-300 ${className}`}
    >
      <span>🛍 Acumulando</span>
      <span className="font-normal">{accumulatingText(liveBag)}</span>
    </span>
  );
}

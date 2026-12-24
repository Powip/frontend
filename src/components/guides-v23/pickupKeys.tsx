import type { ReactNode } from "react";
import { toast } from "sonner";
import { liquidationErrorMessage, markFreightPaid } from "@/services/courierLiquidationsService";

// FEAT-43 T3 — clave de recojo de Shalom y pago de sus fletes: piezas que comparten Rastreo y Liquidaciones.

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Aviso amarillo con su acción a la derecha. */
export function PickupNotice({ title, action, children, testId }: { title: ReactNode; action: ReactNode; children: ReactNode; testId: string }) {
  return (
    <div
      data-testid={testId}
      className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
    >
      <div className="min-w-0 flex-[1_1_300px]">
        <p className="font-bold">{title}</p>
        <p>{children}</p>
      </div>
      {action}
    </div>
  );
}

/** «Ya pagué»: marca los fletes y avisa lo que no se pudo marcar. Devuelve si cambió algo. */
export async function payFreights(companyId: string, orderIds: string[]): Promise<boolean> {
  try {
    let marked = 0;
    const skipped: string[] = [];
    // ms-courier acepta hasta 500 pedidos por llamada.
    for (let i = 0; i < orderIds.length; i += 500) {
      const result = await markFreightPaid(companyId, orderIds.slice(i, i + 500));
      marked += result.marcados;
      skipped.push(...result.omitidos.map((o) => o.motivo));
    }
    if (marked) toast.success(`${plural(marked, "flete marcado como pagado", "fletes marcados como pagados")}. Ya puedes enviar la clave.`);
    if (skipped.length) toast.warning(`${plural(skipped.length, "flete no se marcó", "fletes no se marcaron")}: ${[...new Set(skipped)].join(" · ")}`);
    return marked > 0;
  } catch (error) {
    toast.error(liquidationErrorMessage(error, "No se pudo marcar el flete como pagado."));
    return false;
  }
}

"use client";

import type { QuotationLayaway } from "@/types/quotations";
import { layawayDueLabel, money } from "./quotationHelpers";

/**
 * Barra Pagado / Falta de un apartado por abonos. La usan el vendedor (detalle y
 * registrar abono) y el cliente (POWIP Link); los montos vienen calculados del backend.
 */
export function LayawayProgress({
  layaway,
  expired = false,
  compact = false,
}: {
  layaway: QuotationLayaway;
  expired?: boolean;
  compact?: boolean;
}) {
  const total = Math.max(0, Number(layaway.total) || 0);
  const pct = (value: number) =>
    total > 0 ? Math.min(100, Math.max(0, (value / total) * 100)) : 0;
  const paidPct = pct(layaway.paid);
  const reviewPct = Math.min(100 - paidPct, pct(layaway.inReview));
  return (
    <div className="space-y-2" data-testid="layaway-progress">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span>
          <span className="text-muted-foreground">Pagado </span>
          <strong className="text-[#027778]" data-testid="layaway-paid">
            {money(layaway.paid)}
          </strong>
        </span>
        <span>
          <span className="text-muted-foreground">Falta </span>
          <strong data-testid="layaway-remaining">
            {money(Math.max(0, total - layaway.paid))}
          </strong>
        </span>
      </div>
      <div
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#C0DDDE]/60"
        role="progressbar"
        aria-label="Avance del apartado"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(paidPct)}
      >
        <div className="h-full bg-[#027778]" style={{ width: `${paidPct}%` }} />
        {reviewPct > 0 && (
          <div className="h-full bg-[#4C2FB5]/40" style={{ width: `${reviewPct}%` }} />
        )}
      </div>
      {!compact && (
        <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span>
            Total {money(total)}
            {layaway.inReview > 0 && ` · En revisión ${money(layaway.inReview)}`}
          </span>
          {layaway.dueAt && (
            <span className={expired ? "font-medium text-red-700" : undefined}>
              {expired ? "Plazo vencido el " : "Plazo hasta "}
              {layawayDueLabel(layaway.dueAt)}
            </span>
          )}
        </div>
      )}
      {expired && layaway.creditBalance > 0 && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800" role="note">
          Saldo a favor del cliente: {money(layaway.creditBalance)}. Se puede usar al renovar el
          apartado.
        </p>
      )}
    </div>
  );
}

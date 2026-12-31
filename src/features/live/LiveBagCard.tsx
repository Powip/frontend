import { bagBadge, bagDate, bagPurchasesLabel, bagUnitsLabel } from "./liveBag";
import { liveMoney } from "./liveService";
import type { LiveBagView } from "./types";

const TONE = {
  ok: "bg-[var(--b-ok-bg)] text-[var(--b-ok)]",
  wait: "bg-[var(--b-warn-bg)] text-[var(--b-warn)]",
  due: "bg-[var(--b-warn-bg)] text-[var(--b-warn)]",
} as const;

/** Punto 18: «Mi bolsa» en el catálogo del cliente: prendas, compras, cuándo se envía y cuánto falta pagar. */
export default function LiveBagCard({ bag, linkClassName }: { bag: LiveBagView; linkClassName: string }) {
  if (bag.status !== "OPEN" && bag.status !== "CLOSING") return null;
  const badge = bagBadge(bag);
  const link = bag.trackingUrl?.startsWith("/p/") ? bag.trackingUrl : null;
  return (
    <article
      data-testid="live-bag-card"
      className="mx-4 mt-3 rounded-2xl border border-[var(--acc)] bg-[var(--b-card)] p-3"
    >
      <div className="flex items-start gap-2.5">
        <span aria-hidden="true">🛍</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">
            Mi bolsa · {bagUnitsLabel(bag.units)} · {bagPurchasesLabel(bag.purchases.length)}
          </p>
          <p className="mt-0.5 text-xs text-[var(--b-mut)]">
            {bag.status === "CLOSING" ? "Pediste tu envío" : `Se envía el ${bagDate(bag.expiresAt)}`} ·{" "}
            {bag.due > 0 ? `falta pagar ${liveMoney(bag.due)}` : "todo pagado"}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${TONE[badge.tone]}`}>
          {badge.label}
        </span>
      </div>
      {link ? (
        <div className="mt-2">
          <a href={link} className={linkClassName}>
            Ver mi bolsa
          </a>
        </div>
      ) : null}
    </article>
  );
}

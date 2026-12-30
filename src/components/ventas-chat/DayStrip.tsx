"use client";
// CRM v19 (5.3): franja de una línea «Ventas de hoy» arriba de la Bandeja (vista enfocada).
// Mismos datos que «Mi día» (GET /crm/team/day) y que los indicadores (resumen de la bandeja): no hay cálculos nuevos.
import { useCrmMe } from "@/hooks/useCrmMe";
import { useTeamDay } from "@/hooks/useCrmTeam";
import { useInboxSummary } from "@/hooks/useCrmChat";
import { cn } from "@/lib/utils";
import type { InboxIndicator } from "./InboxIndicators";

const fmt = (v: number) => `S/ ${Math.round(v).toLocaleString("es-PE")}`;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

interface Props {
  storeId?: string;
  queue?: string;
  onDetail: () => void;
  onIndicator: (i: InboxIndicator) => void;
}

export default function DayStrip({ storeId, queue, onDetail, onIndicator }: Props) {
  const { isSupervisor } = useCrmMe();
  const day = useTeamDay(isSupervisor ? "all" : undefined).data;
  const inbox = useInboxSummary(storeId, queue).data;
  const unanswered = num(inbox?.unanswered);
  const overSla = num(inbox?.overSla);
  const pct = day && day.goal > 0 ? Math.min(100, Math.round((day.billed / day.goal) * 100)) : 0;
  const sep = <span aria-hidden className="text-muted-foreground">·</span>;
  return (
    <section
      aria-label="Ventas de hoy"
      data-testid="day-strip"
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl border bg-card px-4 py-2.5 text-[13px] shadow-sm max-md:flex-nowrap max-md:overflow-x-auto max-md:whitespace-nowrap max-md:[scrollbar-width:none]"
    >
      <b className="whitespace-nowrap">{day && day.who !== "all" ? "Mi día" : "Ventas de hoy"}</b>
      {day && (
        <>
          <span className="whitespace-nowrap">
            {day.count} {day.count === 1 ? "venta" : "ventas"}
          </span>
          {sep}
          <span className="whitespace-nowrap">{fmt(day.billed)} facturado</span>
          {sep}
          <span className="whitespace-nowrap">{fmt(day.deposits)} adelantos</span>
          {sep}
          <span className="whitespace-nowrap">{fmt(day.pending)} por cobrar</span>
          <span className="flex items-center gap-2">
            <span
              role="meter"
              aria-label="Avance de la meta"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              className="h-[7px] w-24 overflow-hidden rounded-full bg-muted"
            >
              <i className="block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
            </span>
            <span className="whitespace-nowrap text-muted-foreground">{pct} % de la meta</span>
          </span>
        </>
      )}
      {sep}
      <button
        type="button"
        onClick={() => onIndicator("unanswered")}
        className={cn("whitespace-nowrap font-semibold hover:underline", unanswered > 0 ? "text-red-600 dark:text-red-400" : "text-muted-foreground")}
      >
        {unanswered} sin responder
      </button>
      <button
        type="button"
        onClick={() => onIndicator("overSla")}
        className={cn("whitespace-nowrap font-semibold hover:underline", overSla > 0 ? "text-orange-600 dark:text-orange-400" : "text-muted-foreground")}
      >
        {overSla} fuera de tiempo
      </button>
      <button
        type="button"
        onClick={onDetail}
        className="ml-auto rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-muted"
      >
        Ver detalle
      </button>
    </section>
  );
}

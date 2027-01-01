"use client";

import { useState } from "react";
import Link from "next/link";
import type { AlertGroup, AlertTone } from "@/lib/reports/alerts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const DOT: Record<AlertTone, string> = { red: "bg-red-500", amber: "bg-amber-500", slate: "bg-slate-400" };
/** Filas a la vista por tipo cuando se ven todos juntos. */
const PREVIEW = 3;

/** FEAT-46 T2 — las alertas por tipo: filtro arriba y una tarjeta por tipo, lo urgente primero. */
export default function AlertGroups({ groups, onRetry, retryingId }: { groups: AlertGroup[]; onRetry: (orderId: string) => void; retryingId?: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  if (!groups.length) return <p className="rounded-md border bg-card p-6 text-center text-sm text-muted-foreground">No hay alertas. Todo en orden.</p>;
  // Si el tipo elegido se resolvió al actualizar, se vuelve a ver todo.
  const active = groups.find((group) => group.type === selected);

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Filtrar por tipo de alerta" className="flex flex-wrap gap-2">
        <Chip pressed={!active} onClick={() => setSelected(null)}>Todas</Chip>
        {groups.map((group) => (
          <Chip key={group.type} pressed={active === group} onClick={() => setSelected(group.type)}>
            <span aria-hidden className={cn("size-2 rounded-full", DOT[group.tone])} />
            {group.title} <span className="tabular-nums opacity-70">{group.count}</span>
          </Chip>
        ))}
      </div>
      {(active ? [active] : groups).map((group) => (
        <section key={group.type} aria-label={group.title} className="overflow-hidden rounded-md border bg-card">
          <header className="flex flex-wrap items-start gap-x-3 gap-y-1 border-b bg-muted/40 px-4 py-3">
            <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", DOT[group.tone])} />
            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-semibold">
                {group.title} <span className="font-normal tabular-nums text-muted-foreground">{group.count}</span>
              </h4>
              {group.hint ? <p className="text-xs text-muted-foreground">{group.hint}</p> : null}
            </div>
            {!active && group.rows.length > PREVIEW ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => setSelected(group.type)}>Ver más</Button>
            ) : null}
          </header>
          <ul>
            {(active ? group.rows : group.rows.slice(0, PREVIEW)).map((row) => (
              <li key={row.key} className="flex flex-col gap-2 border-b px-4 py-2.5 last:border-b-0 sm:flex-row sm:items-center sm:gap-3">
                <span className="min-w-0 flex-1 break-words text-sm">
                  {row.title !== group.title ? <strong className="font-medium">{row.title} · </strong> : null}
                  {row.description}
                </span>
                <span className="flex shrink-0 gap-2">
                  {row.retryOrderId ? (
                    <Button type="button" size="sm" disabled={retryingId !== undefined} onClick={() => onRetry(row.retryOrderId!)}>
                      {retryingId === row.retryOrderId ? "Enviando…" : "Reintentar"}
                    </Button>
                  ) : null}
                  <Button asChild size="sm" variant="outline">
                    <Link href={row.href}>{row.action}</Link>
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Chip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
        pressed ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

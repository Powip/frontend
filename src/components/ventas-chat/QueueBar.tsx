"use client";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { CrmStore } from "@/types/crm";
import { CHAT_QUEUES, QUEUE_LABELS, storeColor, type ChatQueue, type QueueCount, type StoreCount } from "@/types/crmQueues";

/** Aviso del mockup v16 al tocar una cola sin permiso. */
export const queueLockedMessage = (queue: ChatQueue) =>
  `Tu usuario no tiene permiso para la cola «${QUEUE_LABELS[queue].name}». Lo da el administrador en Equipo y colas.`;

/** Punto de color de la tienda con su nombre (lista de chats y matriz de Equipo y colas). */
export function StoreDot({ name, className }: { name: string; className?: string }) {
  return (
    <span
      data-testid="store-dot"
      className={cn(
        "inline-flex shrink-0 items-center rounded px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-white",
        className,
      )}
      style={{ backgroundColor: storeColor(name) }}
    >
      {name}
    </span>
  );
}

interface Props {
  /** Colas que el usuario puede ver, con sus chats abiertos. Las que faltan van con candado. */
  queues: QueueCount[];
  queue: ChatQueue;
  onQueueChange: (q: ChatQueue) => void;
  /** Tiendas del usuario y chats abiertos por tienda en la cola elegida. */
  stores: CrmStore[];
  storeCounts: StoreCount[];
  storeId?: string;
  onStoreChange?: (storeId: string) => void;
}

/**
 * Franja de la Bandeja con colas activas (CRM v16, capítulo 6): pestañas de tienda con su
 * color y contador, y botones de cola con nombre, ayuda y contador.
 */
export default function QueueBar({ queues, queue, onQueueChange, stores, storeCounts, storeId, onStoreChange }: Props) {
  const countOf = (id: string) => storeCounts.find((s) => s.storeId === id)?.count ?? 0;
  const total = storeCounts.reduce((acc, s) => acc + s.count, 0);
  return (
    <div className="mb-2 space-y-2" data-testid="queue-bar">
      {stores.length > 1 && onStoreChange && (
        // Revisión F6: las tiendas bajan de línea; en 390 px ya no quedan cortadas sin pista.
        <div role="group" aria-label="Tiendas" className="flex flex-wrap gap-1 max-md:-mx-1 max-md:flex-nowrap max-md:overflow-x-auto max-md:px-1 max-md:pb-1 max-md:[scrollbar-width:none]" data-testid="store-tabs">
          {[{ id: "", name: "Todas" }, ...stores].map((st) => {
            const on = (storeId ?? "") === st.id;
            return (
              <button
                key={st.id || "all"}
                type="button"
                aria-pressed={on}
                onClick={() => onStoreChange(st.id)}
                data-testid="store-tab"
                className={cn(
                  "inline-flex flex-none items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
                  on ? "border-primary bg-primary/10 text-primary" : "bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                {st.id && (
                  <i aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: storeColor(st.name) }} />
                )}
                {st.name}
                <b className="tabular-nums">{st.id ? countOf(st.id) : total}</b>
              </button>
            );
          })}
        </div>
      )}
      <div role="group" aria-label="Colas" className="grid grid-cols-2 gap-1.5">
        {CHAT_QUEUES.map((k) => {
          const row = queues.find((q) => q.queue === k);
          const locked = !row;
          const on = !locked && k === queue;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              aria-disabled={locked || undefined}
              title={locked ? "Sin permiso para esta cola" : QUEUE_LABELS[k].hint}
              data-testid={`queue-${k}`}
              onClick={() => (locked ? toast.info(queueLockedMessage(k)) : onQueueChange(k))}
              className={cn(
                "grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1.5 rounded-lg border px-2 py-1.5 text-left transition-colors",
                on && "border-primary bg-primary/10",
                !on && !locked && "bg-card hover:bg-accent/60",
                locked && "cursor-not-allowed bg-muted/50 opacity-70",
              )}
            >
              <b className={cn("text-[13px] leading-tight", on ? "text-primary" : "text-foreground")}>{QUEUE_LABELS[k].name}</b>
              <span
                className={cn(
                  "row-span-2 min-w-6 rounded-full px-1.5 text-center text-xs font-bold tabular-nums",
                  on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                )}
              >
                {locked ? <Lock className="mx-auto h-3 w-3" aria-label="Sin permiso" /> : row.count}
              </span>
              <span className="truncate text-[11px] text-muted-foreground">{QUEUE_LABELS[k].hint}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Cola activa de la Bandeja: con colas apagadas no hay cola (la lista no filtra). Si la
 * elegida no está permitida, toma la primera que el usuario sí puede ver.
 */
export function activeQueue(
  summary: { queuesEnabled?: boolean; queues?: QueueCount[] } | undefined,
  choice: ChatQueue,
): ChatQueue | undefined {
  if (!summary?.queuesEnabled) return undefined;
  const allowed = (summary.queues ?? []).map((q) => q.queue);
  if (allowed.length === 0) return undefined;
  return allowed.includes(choice) ? choice : allowed[0];
}

"use client";
import { AlertCircle } from "lucide-react";

import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { useCrmMe } from "@/hooks/useCrmMe";
import { useInboxSummary } from "@/hooks/useCrmChat";
import { useMoveQueue } from "@/hooks/useCrmQueues";
import type { Conversation } from "@/types/crm";
import { CHAT_QUEUES, QUEUE_LABELS, isChatQueue } from "@/types/crmQueues";
import { NATIVE_SELECT_CLASS } from "./format";

/**
 * «Por qué te llegó» (CRM v16): cola actual del chat, el motivo con el que entró y
 * «Mover a…». Solo con colas activas en el negocio. «Tomar» ya está en la cabecera.
 * v19: sin motivo que avisar no ocupa una franja propia; `inline` la pinta chica en la fila de
 * contexto y `onlyWithReason` deja la franja solo cuando hay un motivo.
 */
export default function QueueReasonBar({
  conversation,
  inline = false,
  onlyWithReason = false,
}: {
  conversation: Conversation;
  /** Versión de una línea para la fila de contexto; solo se pinta si no hay motivo. */
  inline?: boolean;
  /** La franja solo aparece cuando hay un motivo («Por qué te llegó»). */
  onlyWithReason?: boolean;
}) {
  const { auth } = useAuth();
  const myId = auth?.user?.id ? String(auth.user.id) : null;
  const { isSupervisor } = useCrmMe();
  const summary = useInboxSummary().data;

  const move = useMoveQueue(conversation.id);
  if (!summary?.queuesEnabled) return null;

  const queue = isChatQueue(conversation.queue) ? conversation.queue : "venta";
  const reason =
    conversation.queueReasonText ?? (conversation.pauHelpReason ? `Pau pidió ayuda: ${conversation.pauHelpReason}` : null);
  const mine = !!myId && conversation.assignedUserId === myId;
  const canMove = isSupervisor || mine;
  if (inline ? !!reason : onlyWithReason && !reason) return null;

  const moveSelect = canMove && (
    <select
      aria-label="Mover a otra cola"
      value=""
      disabled={move.isPending}
      onChange={(e) => {
        const next = e.target.value;
        if (isChatQueue(next)) move.mutate(next);
      }}
      className={cn(NATIVE_SELECT_CLASS, inline ? "h-6 w-auto max-w-[6.5rem] py-0 text-[11px]" : "h-7 w-auto py-0 text-xs")}
    >
      <option value="">Mover a…</option>
      {CHAT_QUEUES.filter((q) => q !== queue).map((q) => (
        <option key={q} value={q}>
          {QUEUE_LABELS[q].name}
        </option>
      ))}
    </select>
  );

  if (inline)
    return (
      <span data-testid="queue-reason-bar" className="inline-flex items-center gap-1.5 text-[11px]">
        <span
          title="Cola del chat"
          className="rounded-full border border-primary/30 bg-primary/5 px-2 py-px text-[11px] font-semibold text-primary"
        >
          <span className="sr-only">Cola del chat: </span>
          {QUEUE_LABELS[queue].name}
        </span>
        {moveSelect}
      </span>
    );

  return (
    <div
      data-testid="queue-reason-bar"
      className={cn(
        "flex flex-wrap items-center gap-2 border-b px-3 py-1.5 text-[13px]",
        reason ? "bg-amber-50 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100" : "bg-muted/40",
      )}
    >
      <span className="rounded-full border border-primary/30 bg-primary/5 px-2 py-px text-[11px] font-semibold text-primary">
        {QUEUE_LABELS[queue].name}
      </span>
      {reason && <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />}
      <span className="min-w-0 flex-1 truncate" title={reason ?? undefined}>
        {reason ? (
          <>
            <b>Por qué te llegó:</b> {reason}
          </>
        ) : (
          <span className="text-muted-foreground">Cola del chat</span>
        )}
      </span>

      {moveSelect}
    </div>
  );
}

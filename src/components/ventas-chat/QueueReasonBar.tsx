"use client";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { useCrmMe } from "@/hooks/useCrmMe";
import { useInboxSummary, useUpdateConversation } from "@/hooks/useCrmChat";
import { useMoveQueue } from "@/hooks/useCrmQueues";
import type { Conversation } from "@/types/crm";
import { CHAT_QUEUES, QUEUE_LABELS, isChatQueue } from "@/types/crmQueues";
import { NATIVE_SELECT_CLASS } from "./format";

/**
 * «Por qué te llegó» (CRM v16): cola actual del chat, el motivo con el que entró y
 * «Mover a…». Solo con colas activas en el negocio.
 */
export default function QueueReasonBar({ conversation }: { conversation: Conversation }) {
  const { auth } = useAuth();
  const myId = auth?.user?.id ? String(auth.user.id) : null;
  const { isSupervisor } = useCrmMe();
  const summary = useInboxSummary().data;
  const update = useUpdateConversation(conversation.id);
  const move = useMoveQueue(conversation.id);
  if (!summary?.queuesEnabled) return null;

  const queue = isChatQueue(conversation.queue) ? conversation.queue : "venta";
  const reason =
    conversation.queueReasonText ?? (conversation.pauHelpReason ? `Pau pidió ayuda: ${conversation.pauHelpReason}` : null);
  const mine = !!myId && conversation.assignedUserId === myId;
  const canMove = isSupervisor || mine;
  const canTake = !conversation.assignedUserId && conversation.status === "open" && !!myId;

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
      {canTake && (
        <Button
          size="sm"
          className="h-7"
          disabled={update.isPending}
          onClick={() => update.mutate({ assignedUserId: myId })}
        >
          Tomar
        </Button>
      )}
      {canMove && (
        <select
          aria-label="Mover a otra cola"
          value=""
          disabled={move.isPending}
          onChange={(e) => {
            const next = e.target.value;
            if (isChatQueue(next)) move.mutate(next);
          }}
          className={cn(NATIVE_SELECT_CLASS, "h-7 w-auto py-0 text-xs")}
        >
          <option value="">Mover a…</option>
          {CHAT_QUEUES.filter((q) => q !== queue).map((q) => (
            <option key={q} value={q}>
              {QUEUE_LABELS[q].name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

"use client";
import { useState } from "react";
import { Paperclip, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuickReplies } from "@/hooks/useCrmQuickReplies";
import type { QuickReply, QuickReplyMaterial } from "@/types/crmQuickReplies";
import QuickRepliesDialog from "./QuickRepliesDialog";
import { chipLabel, filterReplies, kindLabel } from "./quickReplies";

interface Props {
  storeId: string | null;
  text: string;
  disabled: boolean;
  /** Adjunto que viaja con el próximo mensaje. */
  pending: QuickReplyMaterial | null;
  onPick: (reply: QuickReply) => void;
  onClearPending: () => void;
  /** CRM v19 (38): «+ Respuestas» abre el panel al lado del chat; sin esto abre el gestor. */
  onOpenPanel?: () => void;
}

/**
 * Chips de «Respuestas rápidas» sobre la caja del mensaje (mockup v16, 17.4). Al tocar uno,
 * el texto va a la caja y su adjunto queda esperando hasta que la vendedora envíe.
 */
export default function QuickRepliesBar({ storeId, text, disabled, pending, onPick, onClearPending, onOpenPanel }: Props) {
  const [managing, setManaging] = useState(false);
  const replies = useQuickReplies(storeId);
  const shown = filterReplies(replies.data ?? [], text);

  return (
    <div className="mb-1 space-y-1.5" data-testid="quick-replies-bar">
      {pending && (
        <div
          className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-2.5 py-1.5 text-xs"
          role="status"
        >
          <Paperclip className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 flex-1 truncate">
            <strong>{`${kindLabel(pending.kind)} · ${pending.title}`}</strong> se enviará con tu mensaje
          </span>
          <button
            type="button"
            onClick={onClearPending}
            className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Quitar adjunto"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5" role="toolbar" aria-label="Respuestas rápidas">
        {shown.map((r) => (
          <button
            key={r.id}
            type="button"
            disabled={disabled}
            title={r.body}
            onClick={() => onPick(r)}
            className={cn(
              "inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-xs transition-colors",
              "hover:border-primary hover:text-primary disabled:pointer-events-none disabled:opacity-50",
              r.scope === "mine" ? "border-dashed bg-background" : "bg-muted/50",
            )}
          >
            {r.material && <Paperclip className="h-3 w-3" aria-label="con adjunto" />}
            {chipLabel(r)}
          </button>
        ))}
        <button
          type="button"
          onClick={() => (onOpenPanel ? onOpenPanel() : setManaging(true))}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/40 px-2.5 py-0.5 text-xs font-medium text-primary hover:bg-primary/5"
        >
          <Plus className="h-3 w-3" aria-hidden /> Respuestas
        </button>
      </div>
      <QuickRepliesDialog open={managing} onClose={() => setManaging(false)} storeId={storeId} />
    </div>
  );
}

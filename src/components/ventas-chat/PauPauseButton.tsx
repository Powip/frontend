"use client";
import { Pause, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useInboxSummary, useUpdateConversation } from "@/hooks/useCrmChat";
import { usePauSettings } from "@/hooks/useCrmPau";
import type { Conversation } from "@/types/crm";
import { storeMode } from "./pau";

export const PAU_PAUSED_TOAST = "Pau pausado en este chat. Sigue activo en los demás.";
export const PAU_RESUMED_TOAST = "Pau vuelve a responder en este chat";

/** Con colas activas y Pau en «auto» en el número de este chat, el botón de pausa va en la cabecera. */
export function usePauPauseInHeader(conversation: Conversation): boolean {
  const summary = useInboxSummary().data;
  const settings = usePauSettings();
  if (!summary?.queuesEnabled || !settings.data) return false;
  return storeMode(settings.data, conversation.storeId, conversation.channelAccountId) === "auto";
}

/**
 * «Pau activo / pausado en este chat» (CRM v16, capítulo 7). Pausa a Pau solo en este chat;
 * si el administrador no lo permite, ms-crm responde 403 y el aviso sale como toast.
 */
export default function PauPauseButton({ conversation }: { conversation: Conversation }) {
  const show = usePauPauseInHeader(conversation);
  const update = useUpdateConversation(conversation.id);
  if (!show) return null;
  const active = conversation.pauEnabled;
  const label = active ? "Pau activo en este chat" : "Pau pausado en este chat";
  return (
    <button
      type="button"
      data-testid="pau-pause-btn"
      aria-label={label}
      aria-pressed={!active}
      title={active ? "Pausa a Pau solo en este chat" : "Pau vuelve a responder en este chat"}
      disabled={update.isPending}
      onClick={() =>
        update.mutate(
          { pauEnabled: !active },
          { onSuccess: () => toast.success(active ? PAU_PAUSED_TOAST : PAU_RESUMED_TOAST) },
        )
      }
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors disabled:opacity-60",
        active
          ? "border-primary/30 bg-primary/10 text-primary hover:bg-primary/15"
          : "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200",
      )}
    >
      {active ? <Sparkles className="h-3.5 w-3.5" aria-hidden /> : <Pause className="h-3.5 w-3.5" aria-hidden />}
      <span className="hidden lg:inline">{label}</span>
    </button>
  );
}

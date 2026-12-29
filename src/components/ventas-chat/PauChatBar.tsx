"use client";
import { useRef, useState } from "react";
import { GraduationCap, HandHelping, HelpCircle, Loader2, Sparkles, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSuggestPauReply, usePauSettings } from "@/hooks/useCrmPau";
import { storeMode } from "./pau";
import { useMessages, useUpdateConversation } from "@/hooks/useCrmChat";
import type { Conversation } from "@/types/crm";
import ConfirmDialog from "./ConfirmDialog";
import TeachPauDialog from "./TeachPauDialog";
import PauProviderAlerts from "./PauProviderAlerts";
import { lastCustomerText } from "./format";
import { usePauPauseInHeader } from "./PauPauseButton";

interface Props {
  conversation: Conversation;
  /** Texto actual de la caja de mensaje. */
  text: string;
  /** Pone el texto en la caja SIN enviarlo. */
  onFill: (text: string) => void;
  /** La ventana de 24 h está cerrada: la caja está bloqueada. */
  windowOpen: boolean;
  /** En una sola fila con botones de ícono (para meterla en la barra de escribir). */
  compact?: boolean;
}

type Confirm = { kind: "before" } | { kind: "held"; text: string } | null;

/** Barra de Pau sobre la caja de mensaje. No se pinta con Pau apagado o sin leer su modo. */
export default function PauChatBar({ conversation, text, onFill, windowOpen, compact = false }: Props) {
  const settings = usePauSettings();
  const update = useUpdateConversation(conversation.id);
  const suggest = useSuggestPauReply(conversation.id);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [teaching, setTeaching] = useState(false);
  const messages = useMessages(conversation.id);
  const textRef = useRef(text);
  textRef.current = text;
  // Con colas activas el interruptor «Pau activo / pausado en este chat» vive en la cabecera.
  const toggleInHeader = usePauPauseInHeader(conversation);

  // Modo del número de este chat; sin modo propio, el de su tienda y luego el general.
  const mode = settings.data
    ? storeMode(settings.data, conversation.storeId, conversation.channelAccountId)
    : undefined;
  const showBar = !!mode && mode !== "off";
  // Con Pau apagado solo se pinta si pidió ayuda: ahí aún sirve enseñarle la respuesta.
  if (!showBar && !conversation.pauHelpReason) return null;

  const auto = mode === "auto";
  const active = conversation.pauEnabled;

  const run = () => {
    const startedWith = textRef.current.trim();
    suggest.mutate(undefined, {
      onSuccess: ({ text: draft }) => {
        const now = textRef.current.trim();
        // Si la vendedora escribió algo mientras Pau pensaba, no se pisa sin preguntar.
        if (now && now !== startedWith) setConfirm({ kind: "held", text: draft });
        else onFill(draft);
      },
    });
  };
  const ask = () => {
    if (suggest.isPending) return;
    if (text.trim()) setConfirm({ kind: "before" });
    else run();
  };

  return (
    <div
      role="region"
      aria-label="Pau"
      className={compact ? "flex min-w-0 flex-1 flex-wrap items-center gap-1.5" : "mb-2 space-y-2"}
      data-testid="pau-bar"
    >
      {conversation.pauHelpReason && (
        <p
          role="alert"
          className={`flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm font-medium text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200 ${compact ? "w-full" : ""}`}
        >
          <HelpCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Pau pidió ayuda: {conversation.pauHelpReason}</span>
        </p>
      )}
      <div className={compact ? "w-full empty:hidden" : "contents"}>
        <PauProviderAlerts conversationId={conversation.id} limit={1} />
      </div>
      {!showBar && (
        <Button size="sm" variant="outline" onClick={() => setTeaching(true)}>
          Enseñarle la respuesta
        </Button>
      )}
      {showBar && compact && (
        <div className="flex min-w-0 flex-1 items-center gap-1" data-testid="pau-compact">
          <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 max-w-[13rem] truncate text-[11px] font-medium" data-testid="pau-status">
            {suggest.isPending
              ? "Pau está escribiendo…"
              : !auto
                ? "Pau en modo copiloto · sugiere, tú envías"
                : active
                  ? "Pau responde este chat"
                  : "Pau en pausa · atiendes tú"}
          </span>
          {suggest.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {auto && !toggleInHeader && (
            <Button
              size="icon-sm"
              variant="outline"
              aria-label={active ? "Tomar" : "Devolver a Pau"}
              title={active ? "Tomar" : "Devolver a Pau"}
              disabled={update.isPending}
              onClick={() => update.mutate({ pauEnabled: !active })}
            >
              {active ? <HandHelping /> : <Undo2 />}
            </Button>
          )}
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Sugerir respuesta"
            disabled={suggest.isPending || !windowOpen}
            title={windowOpen ? "Sugerir respuesta" : "La ventana de respuesta está cerrada: no se puede responder"}
            onClick={ask}
          >
            <Sparkles />
          </Button>
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Enseñarle la respuesta"
            title="Enseñarle la respuesta"
            onClick={() => setTeaching(true)}
          >
            <GraduationCap />
          </Button>
        </div>
      )}
      {showBar && !compact && (
      <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 px-2 py-1.5">
        <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        {/* Ancho mínimo: con poco espacio bajan los botones, no se aplasta el texto. */}
        <span className="min-w-[12rem] flex-1 text-xs font-medium" data-testid="pau-status">
          {suggest.isPending
            ? "Pau está escribiendo…"
            : !auto
              ? "Pau en modo copiloto · sugiere, tú envías"
              : active
                ? "Pau responde este chat"
                : "Pau en pausa · atiendes tú"}
        </span>
        {suggest.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        {auto && !toggleInHeader && (
          <Button
            size="sm"
            variant="outline"
            disabled={update.isPending}
            onClick={() => update.mutate({ pauEnabled: !active })}
          >
            {active ? "Tomar" : "Devolver a Pau"}
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          disabled={suggest.isPending || !windowOpen}
          title={windowOpen ? undefined : "La ventana de respuesta está cerrada: no se puede responder"}
          onClick={ask}
        >
          Sugerir respuesta
        </Button>
        <Button size="sm" variant="outline" onClick={() => setTeaching(true)}>
          Enseñarle la respuesta
        </Button>
      </div>
      )}
      {teaching && (
        <TeachPauDialog
          initialQuestion={lastCustomerText(messages.data?.items)}
          onClose={() => setTeaching(false)}
        />
      )}
      <ConfirmDialog
        open={!!confirm}
        title="¿Reemplazar lo que escribiste?"
        description={
          confirm?.kind === "held"
            ? "Pau terminó su sugerencia, pero ya habías escrito otro texto. Si la usas, se reemplaza lo que hay en la caja."
            : "La caja ya tiene texto. La sugerencia de Pau lo reemplazará. No se envía nada: podrás revisarla antes."
        }
        confirmLabel={confirm?.kind === "held" ? "Usar sugerencia" : "Reemplazar y sugerir"}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const c = confirm;
          setConfirm(null);
          if (c?.kind === "held") onFill(c.text);
          else if (c) run();
        }}
      />
    </div>
  );
}

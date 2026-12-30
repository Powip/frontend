"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCheck,
  ChevronDown,
  Clock,
  Loader2,
  Lock,
  Send,
  Sparkles,
  StickyNote,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { useCrmMe } from "@/hooks/useCrmMe";
import { crmError } from "@/services/crmService";
import {
  useAutoLinkClient,
  useConversation,
  useConversationClient,
  useLoadOlder,
  useMarkRead,
  useMessages,
  useSendMessage,
  useSendNote,
  useUpdateConversation,
} from "@/hooks/useCrmChat";
import { useCallPermission } from "@/hooks/useCallSessions";
import { useChatSuggestion } from "@/hooks/useChatSuggestion";
import { useSendMaterialToChat } from "@/hooks/useCrmContent";
import type { QuickReplyMaterial } from "@/types/crmQuickReplies";
import type { Conversation, Message } from "@/types/crm";
import { CRM_UNREACHABLE } from "./ConversationList";
import ChatHeader from "./ChatHeader";
import { CallBubble, isCallNote } from "./CallBubble";
import WhatsAppCallButton from "./WhatsAppCallButton";
import ClientOrderPanel from "./ClientOrderPanel";
import { useVista } from "./VistaContext";
import { isWhatsAppMedia, WhatsAppMedia } from "./WhatsAppMedia";
import SaveTestimonyButton, { canSaveAsTestimony } from "./SaveTestimonyButton";
import { SendAudioButton } from "./SendAudioButton";
import { SendImageButton } from "./SendImageButton";
import { appendLine } from "./quotes";
import { PRODUCT_REQUIRED_NOTICE, chatPrice, fillVariables, firstName } from "./ContentLib";
import { useConversationContext } from "@/hooks/useCrmContext";
import { useStoreProducts } from "@/hooks/useCrmStoreProducts";
import ContentChatBar from "./ContentChatBar";
import QuickRepliesBar from "./QuickRepliesBar";
import QuickRepliesDialog from "./QuickRepliesDialog";
import QuickPanelSide, { QUICK_TEXT_TOAST, type QuickPanelOpen } from "./QuickPanelSide";
import { useMarkQuickUsed } from "@/hooks/useCrmSaleProduct";
import { useQuickReplies } from "@/hooks/useCrmQuickReplies";
import type { QuickItem } from "@/types/crmSaleProduct";
import { PresenceBanner } from "./Presence";
import ChatBanners from "./ChatBanners";
import QueueReasonBar from "./QueueReasonBar";
import ChatContextBar from "./ChatContextBar";
import PauPauseButton from "./PauPauseButton";
import { AdArrivalNote } from "./ChatAdSignalSection";
import { QuickChips, SaleStepsBar } from "./ChatSaleGuide";
import SendLinkButton from "./SendLinkButton";
import SuggestionCard from "./SuggestionCard";
import PauChatBar from "./PauChatBar";
import TemplateDialog from "./TemplateDialog";
import {
  ReactButton,
  ReactionBadges,
  SocialComposer,
  SocialContent,
  isSocialChannel,
  reactionsByTarget,
} from "./SocialParts";
import {
  STATUS_LABEL,
  formatResumeAt,
  formatTime,
  isInternalNote,
  groupByDay,
  isMetaChannel,
  isWindowOpen,
  messageText,
  phoneForCustomer,
  retakeNotice,
  windowClosedNotice,
} from "./format";

/** Canales donde la vendedora puede mandar una foto desde el chat. */
const IMAGE_CHANNELS = ["whatsapp", "messenger", "instagram"];

function StatusMark({ message }: { message: Message }) {
  if (message.direction !== "out") return null;
  const label = STATUS_LABEL[message.status];
  return (
    <span className="inline-flex items-center gap-0.5" title={label}>
      {message.status === "sending" && <Loader2 className="h-3 w-3 animate-spin" />}
      {message.status === "sent" && <Check className="h-3 w-3" />}
      {message.status === "delivered" && <CheckCheck className="h-3 w-3" />}
      {message.status === "read" && <CheckCheck className="h-3 w-3 text-sky-500" />}
      {message.status === "failed" && <AlertCircle className="h-3 w-3 text-destructive" />}
      <span>{label}</span>
    </span>
  );
}

/** Mensaje real enviado al cliente por un seguimiento o una difusión. */
function isAutomatic(m: Message) {
  return m.senderKind === "system" && (m.type === "text" || m.type === "template");
}

const SOCIAL_TYPES = new Set(["sticker", "image", "audio", "comment"]);

function Bubble({
  message,
  conversation,
  reactions,
}: {
  message: Message;
  conversation?: Conversation;
  reactions?: { emoji: string; mine: boolean }[];
}) {
  if (isInternalNote(message)) {
    return (
      <div
        data-testid="internal-note"
        className="mx-auto max-w-[85%] rounded-lg border border-amber-300 bg-crm-note px-3 py-2 text-sm text-crm-note-fg dark:border-amber-700"
      >
        <p className="mb-0.5 flex items-center gap-1 text-[11px] font-medium">
          <StickyNote className="h-3 w-3" aria-hidden /> Nota interna
          {message.senderName ? ` · ${message.senderName}` : ""} · {formatTime(message.createdAt)}
        </p>
        <p className="whitespace-pre-wrap break-words">{message.body}</p>
      </div>
    );
  }
  if (isCallNote(message)) return <CallBubble message={message} />;
  if (message.senderKind === "system" && !isAutomatic(message)) {
    return (
      <p
        data-testid="system-message"
        className="mx-auto w-fit max-w-[80%] rounded-md bg-background/80 px-2 py-0.5 text-center text-xs text-muted-foreground"
      >
        {messageText(message)}
        <span className="ml-1.5 opacity-70">{formatTime(message.createdAt)}</span>
      </p>
    );
  }
  const out = message.direction === "out";
  return (
    <div className={cn("flex", out ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[80%] rounded-lg px-3 py-2 text-sm shadow-xs",
          "text-crm-bubble-fg",
          out ? "bg-crm-bubble-out" : "bg-crm-bubble-in",
        )}
      >
        {message.senderKind === "pau" ? (
          <p data-testid="pau-label" className="mb-0.5 flex items-center gap-1 text-[11px] font-medium opacity-90">
            <Sparkles className="h-3 w-3" aria-hidden /> Pau
          </p>
        ) : isAutomatic(message) ? (
          <p className="mb-0.5 text-[11px] opacity-80">
            {message.senderName ? `Automático · ${message.senderName}` : "Automático"}
          </p>
        ) : message.origin === "phone" ? (
          <p data-testid="origin-phone" className="mb-0.5 text-[11px] font-medium opacity-80">
            Enviado desde el celular
          </p>
        ) : (
          out &&
          message.senderName && <p className="mb-0.5 text-[11px] opacity-80">{message.senderName}</p>
        )}
        {message.origin === "history" && (
          <p data-testid="origin-history" className="mb-0.5 text-[11px] font-medium opacity-70">
            Historial del celular
          </p>
        )}
        {conversation && isSocialChannel(conversation) && SOCIAL_TYPES.has(message.type) && (message.type !== "image" || message.mediaUrl) ? (
          <SocialContent message={message} conversation={conversation} />
        ) : isWhatsAppMedia(message) ? (
          <div className="space-y-1">
            <WhatsAppMedia message={message} />
            {canSaveAsTestimony(message) && <SaveTestimonyButton message={message} />}
            {message.body?.trim() && <p className="whitespace-pre-wrap break-words">{message.body}</p>}
          </div>
        ) : (
          <p className="whitespace-pre-wrap break-words">{messageText(message)}</p>
        )}
        <ReactionBadges reactions={reactions} />
        <div className="mt-1 flex items-center justify-end gap-2 text-[11px] opacity-80">
          {conversation && isSocialChannel(conversation) && message.direction === "in" && message.externalId && message.type !== "comment" && (
            <ReactButton
              conversationId={conversation.id}
              message={message}
              current={reactions?.find((r) => r.mine)?.emoji}
            />
          )}
          <span>{formatTime(message.createdAt)}</span>
          <StatusMark message={message} />
        </div>
        {message.status === "failed" && message.errorMessage && (
          <p className="mt-1 text-[11px] font-medium text-destructive">
            {message.errorMessage}
          </p>
        )}
      </div>
    </div>
  );
}

interface Props {
  conversationId: string;
  onBack: () => void;
}

export default function ChatPanel({ conversationId, onBack }: Props) {
  const { auth } = useAuth();
  const companyId = auth?.company?.id;
  const [panelOpen, setPanelOpen] = useState(false);
  // Vista enfocada: el panel derecho empieza plegado como riel de íconos (mockup 152).
  const { focused } = useVista();
  const [railCollapsed, setRailCollapsed] = useState(focused);
  const collapsedRail = focused && railCollapsed;
  // Al cambiar de vista, el panel vuelve a su forma: plegado en enfocada, abierto en completa.
  useEffect(() => setRailCollapsed(focused), [focused]);
  const { isSupervisor } = useCrmMe();
  const me = {
    id: auth?.user.id,
    name: [auth?.user.name, auth?.user.surname].filter(Boolean).join(" ") || undefined,
  };
  const convQuery = useConversation(conversationId);
  const msgsQuery = useMessages(conversationId);
  const send = useSendMessage(conversationId, me);
  const sendNote = useSendNote(conversationId);
  const update = useUpdateConversation(conversationId);
  const markRead = useMarkRead();
  const older = useLoadOlder(conversationId);

  const [text, setText] = useState("");
  /** Adjunto de una respuesta rápida: viaja con el próximo mensaje (texto como pie). */
  const [pendingMedia, setPendingMedia] = useState<QuickReplyMaterial | null>(null);
  const sendMaterial = useSendMaterialToChat(conversationId);
  useEffect(() => setPendingMedia(null), [conversationId]);
  // CRM v19 (38): panel «Respuestas rápidas» en la columna derecha (o en una hoja en pantallas angostas).
  const [quick, setQuick] = useState<QuickPanelOpen | null>(null);
  const [quickBig, setQuickBig] = useState(false);
  const [managingQuick, setManagingQuick] = useState(false);
  const markQuickUsed = useMarkQuickUsed(conversationId);
  const [mode, setMode] = useState<"message" | "note">("message");
  const [noteText, setNoteText] = useState("");
  const [templateOpen, setTemplateOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  /** El hilo está pegado al final (no lo subió la persona a mano). */
  const pinned = useRef(true);
  /** Llegó un mensaje mientras la persona leía más arriba: no se le mueve la pantalla, se le avisa. */
  const [newBelow, setNewBelow] = useState(false);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  // CRM v19 (cap. 37): el producto del anuncio llena {producto} y {precio} al poner un texto en la caja.
  const ctxQuery = useConversationContext(conversationId);
  // CRM v19 (cap. 35): producto de la conversación (elegido por la vendedora o del anuncio).
  const chatProduct = ctxQuery.data?.product;
  const chosenProduct = useStoreProducts(chatProduct?.source === "manual" ? (convQuery.data?.storeId ?? null) : null).data?.find(
    (p) => p.productId === chatProduct?.productId,
  );
  const chatProductId = chatProduct?.productId ?? ctxQuery.data?.adProduct?.productId ?? null;
  const noteRef = useRef<HTMLTextAreaElement>(null);
  // Caja de texto grande que crece al escribir (v16 cap. 14): de 84 px hasta 240 px; después hace scroll.
  useLayoutEffect(() => {
    for (const el of [boxRef.current, noteRef.current]) if (el) growComposer(el);
  }, [text, noteText, mode]);
  /** Deja un texto en la caja (en línea nueva si ya hay algo) sin enviarlo. */
  const insertInMessage = (t: string) => {
    setMode("message");
    setText((cur) => appendLine(cur, t));
  };
  const conversation = convQuery.data;
  const quickReplies = useQuickReplies(conversation?.storeId ?? null, !!quick);
  const wideQuery = focused ? "(min-width: 80rem)" : "(min-width: 87.5rem)";
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia(wideQuery);
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, [wideQuery]);
  const items = msgsQuery.data?.items;
  const lastId = items?.[items.length - 1]?.id;
  const prevLastId = useRef<string | undefined>(undefined);
  const unread = conversation?.unreadCount ?? 0;
  const markReadMutate = markRead.mutate;
  const clientQuery = useConversationClient(
    companyId,
    conversation ? (phoneForCustomer(conversation) ?? undefined) : undefined,
    conversationId,
  );
  useAutoLinkClient(conversation, clientQuery.data?.id);
  const callPermission = useCallPermission(conversation?.channel === "whatsapp" ? conversationId : null);
  const suggestion = useChatSuggestion(conversation, !!conversation && isWindowOpen(conversation));

  // Al abrir (o llegar mensajes mientras está abierta) con no leídos → marcar leída.
  useEffect(() => {
    if (unread > 0) markReadMutate(conversationId);
  }, [unread, conversationId, markReadMutate]);

  // Al abrir la conversación va al final. Con un mensaje nuevo solo baja si ya estaba al final;
  // si la persona subió a leer, no se mueve nada y aparece el botón «Mensajes nuevos».
  useLayoutEffect(() => {
    if (lastId && lastId !== prevLastId.current) {
      if (prevLastId.current === undefined || pinned.current) {
        pinned.current = true;
        setNewBelow(false);
        bottomRef.current?.scrollIntoView?.({ block: "end" });
      } else {
        setNewBelow(true);
      }
    }
    prevLastId.current = lastId;
  }, [lastId]);

  const goToBottom = () => {
    const el = messagesRef.current;
    pinned.current = true;
    setNewBelow(false);
    if (el) el.scrollTo?.({ top: el.scrollHeight, behavior: "smooth" });
    else bottomRef.current?.scrollIntoView?.({ block: "end" });
  };

  // El hilo se encoge cuando aparece la tarjeta de sugerencia o crece la caja de abajo. Sin esto, el
  // último mensaje (p. ej. el de Pau) queda tapado por debajo aunque el hilo estuviera al final.
  const hasConversation = !!conversation;
  useEffect(() => {
    const el = messagesRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (pinned.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasConversation, conversationId]);

  const fatal = convQuery.isError ? crmError(convQuery.error) : null;
  if (fatal) {
    return (
      <div role="alert" className="flex h-full flex-col items-start gap-2 p-4 text-sm">
        <Button variant="ghost" size="sm" className="md:hidden" onClick={onBack}>
          <ArrowLeft /> Volver
        </Button>
        <p className="font-medium text-destructive">
          {fatal.unreachable ? CRM_UNREACHABLE : fatal.message}
        </p>
        <Button size="sm" variant="outline" onClick={() => convQuery.refetch()}>
          Reintentar
        </Button>
      </div>
    );
  }
  if (!conversation) {
    return (
      <p role="status" className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Cargando conversación…
      </p>
    );
  }

  const mine = !!me.id && conversation.assignedUserId === me.id;
  const windowOpen = isWindowOpen(conversation);
  const closed = conversation.status === "closed";
  // Chat asignado a otra persona: el agente solo lo ve; puede tomarlo con el botón del aviso.
  const readOnlyOther = !isSupervisor && !!conversation.assignedUserId && !mine;
  const canType = windowOpen && !readOnlyOther;
  /** Texto de respuestas, guion o material con sus variables ya llenas (la vendedora ve el final). */
  const fillContent = (t: string) => {
    const ad = ctxQuery.data?.adProduct;
    if (chatProduct?.source === "manual") {
      return fillVariables(t, {
        nombre: firstName(conversation),
        producto: chatProduct.name ?? chosenProduct?.name ?? undefined,
        precio: chatPrice({ pauta: chosenProduct?.pautaPrice, tienda: chosenProduct?.storePrice }),
      }).text;
    }
    return fillVariables(t, { nombre: firstName(conversation), producto: ad?.name ?? undefined, precio: chatPrice({ pauta: ad?.price }) }).text;
  };
  const setContentText = (t: string) => setText(fillContent(t));
  /** 38.4: texto a la caja (no se envía solo); atajo igual que su chip; archivo sale directo. */
  const quickText = (item: QuickItem) => {
    if (item.origin === "shortcut") {
      const reply = (quickReplies.data ?? []).find((r) => `shortcut:${r.id}` === item.id);
      setContentText(reply?.body ?? item.body ?? "");
      setPendingMedia(reply?.material ?? null);
    } else {
      setContentText(item.body ?? item.title);
    }
    setMode("message");
    markQuickUsed.mutate({ itemId: item.id, title: item.title });
    toast.success(QUICK_TEXT_TOAST);
    boxRef.current?.focus();
  };
  const quickMedia = (item: QuickItem) => {
    const materialId = item.id.replace(/^material:/, "");
    pinned.current = true;
    sendMaterial.mutate(
      { materialId },
      {
        onSuccess: () => {
          markQuickUsed.mutate({ itemId: item.id, title: item.title });
          toast.success(`Enviado: ${item.title}`);
        },
      },
    );
  };
  const quickPanel = quick && conversation && (
    <QuickPanelSide
      conversationId={conversation.id}
      storeId={conversation.storeId ?? null}
      opened={quick}
      big={quickBig}
      windowOpen={canType}
      onToggleBig={() => setQuickBig((b) => !b)}
      onClose={() => setQuick(null)}
      onText={quickText}
      onSendMedia={quickMedia}
      onManage={() => setManagingQuick(true)}
      sendingMedia={sendMaterial.isPending}
    />
  );
  /** Quedó {producto} o {precio} sin llenar: no se puede enviar hasta elegir el producto. */
  const needsProduct = /\{(producto|precio)\}/.test(text);

  const submit = () => {
    const body = text.trim();
    if (!body || !canType || needsProduct || send.isPending || sendMaterial.isPending) return;
    // Lo que uno mismo envía siempre se ve: baja al final.
    pinned.current = true;
    if (pendingMedia) {
      // Respuesta rápida con adjunto: el material sale con el texto como pie de foto.
      const media = pendingMedia;
      sendMaterial.mutate(
        { materialId: media.id, caption: body },
        { onSuccess: () => { setText(""); setPendingMedia(null); } },
      );
      return;
    }
    setText("");
    send.mutate({ body, tempId: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` });
  };

  const submitNote = () => {
    const body = noteText.trim();
    if (!body || sendNote.isPending) return;
    sendNote.mutate(body, { onSuccess: () => setNoteText("") });
  };

  const groups = groupByDay(items ?? []);
  const reactions = reactionsByTarget(items ?? []);
  const isNote = mode === "note";
  const canTemplate = !windowOpen && !isMetaChannel(conversation);
  const canCall = canTemplate && !!callPermission.data?.canCall;

  return (
    // Celular: cabecera, contexto y caja de respuesta no caben con el hilo en 844 px; la columna
    // crece y la página scrollea, con el hilo a media pantalla para que siempre se lean los mensajes.
    <div className="flex h-full min-h-0 max-md:h-auto">
    <div
      className={cn(
        "flex h-full min-h-0 min-w-0 flex-1 flex-col max-md:h-auto",
      )}
      data-testid="chat-column"
    >
      <ChatHeader
        conversation={conversation}
        onBack={onBack}
        onOpenPanel={() => setPanelOpen(true)}
        panelButtonClassName={focused ? "xl:hidden" : "min-[87.5rem]:hidden"}
      />

      {conversation.resumeAt && (
        <div
          role="status"
          data-testid="thinking-banner"
          className="flex flex-wrap items-center gap-2 border-b border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <Clock className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="font-medium">
              Lo está pensando · retomar el {formatResumeAt(conversation.resumeAt)}
            </span>
            {conversation.resumeNote && <span className="block text-xs">{conversation.resumeNote}</span>}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={update.isPending}
            onClick={() => update.mutate({ resumeAt: null })}
          >
            Retomar ahora
          </Button>
        </div>
      )}

      {/* v19: la franja de cola solo con motivo; sin motivo, la cola va chica al final del contexto. */}
      <QueueReasonBar conversation={conversation} onlyWithReason />
      <ChatContextBar
        conversation={conversation}
        windowOpen={canType && !closed}
        onFill={(t) => {
          setMode("message");
          setText(t);
        }}
        extra={!closed ? <PauPauseButton conversation={conversation} /> : null}
        trailing={<QueueReasonBar conversation={conversation} inline />}
      />
      <SaleStepsBar conversation={conversation} text={text} onFill={setContentText} windowOpen={windowOpen && !closed} />
      <PresenceBanner conversation={conversation} />
      <ChatBanners
        conversation={conversation}
        windowOpen={windowOpen}
        canCall={canCall}
        lastInbound={items?.findLast((m) => m.direction === "in")}
        onInsert={insertInMessage}
      />

      <div className="relative flex min-h-0 flex-1 flex-col max-md:flex-none">
      <div
        ref={messagesRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          pinned.current = atEnd;
          if (atEnd) setNewBelow(false);
        }}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-crm-chat-bg p-3 max-md:h-[50dvh] max-md:flex-none"
        data-testid="messages"
      >
        {msgsQuery.isLoading && (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando mensajes…
          </p>
        )}
        {msgsQuery.isError && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {crmError(msgsQuery.error).unreachable ? CRM_UNREACHABLE : crmError(msgsQuery.error).message}
          </p>
        )}
        {msgsQuery.data?.hasMore && (
          <div className="flex justify-center">
            <Button size="sm" variant="ghost" onClick={older.load} disabled={older.loading}>
              {older.loading ? "Cargando…" : "Cargar anteriores"}
            </Button>
          </div>
        )}
        {msgsQuery.data && !msgsQuery.data.hasMore && <AdArrivalNote conversationId={conversation.id} />}
        {groups.map((g) => (
          <section key={g.day} className="space-y-2">
            <p className="text-center text-xs text-muted-foreground">
              <span className="rounded-full bg-background/90 px-2 py-0.5 shadow-xs">{g.label}</span>
            </p>
            {g.messages
              .filter((m) => m.type !== "reaction")
              .map((m) => (
                <Bubble
                  key={m.id}
                  message={m}
                  conversation={conversation}
                  reactions={m.externalId ? reactions.get(m.externalId) : undefined}
                />
              ))}
          </section>
        ))}
        {msgsQuery.data && items?.length === 0 && (
          <p className="text-center text-sm text-muted-foreground">Aún no hay mensajes.</p>
        )}
        <div ref={bottomRef} />
      </div>
      {newBelow && (
        <button
          type="button"
          onClick={goToBottom}
          data-testid="new-messages"
          className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground shadow-md hover:bg-primary/90"
        >
          Mensajes nuevos <ChevronDown className="h-3.5 w-3.5" aria-hidden />
        </button>
      )}
      </div>

      <div className={cn("border-t px-3 py-2", isNote && "bg-amber-50/60 dark:bg-amber-950/20")}>
        {!isNote && suggestion && (
          <SuggestionCard
            conversationId={conversation.id}
            suggestion={suggestion}
            // Mockup v19: la sugerencia va en una línea en las dos vistas; «Ver más» abre la tarjeta.
            compact
            text={text}
            onFill={setText}
            onEdit={(t) => {
              setText(t);
              requestAnimationFrame(() => boxRef.current?.focus());
            }}
            onInsert={insertInMessage}
          />
        )}
        <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <div role="group" aria-label="Tipo de escritura" className="inline-flex rounded-lg border bg-muted p-0.5">
            <button
              type="button"
              aria-pressed={!isNote}
              onClick={() => setMode("message")}
              className={cn(
                "rounded-md px-2.5 py-0.5 text-xs font-semibold",
                !isNote ? "bg-background text-foreground shadow-xs" : "text-muted-foreground",
              )}
            >
              Mensaje
            </button>
            <button
              type="button"
              aria-pressed={isNote}
              onClick={() => setMode("note")}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 text-xs font-semibold",
                isNote ? "bg-crm-note text-crm-note-fg shadow-xs" : "text-muted-foreground",
              )}
            >
              <StickyNote className="h-3.5 w-3.5" aria-hidden /> Nota interna
            </button>
          </div>
          {!isNote && (
            <PauChatBar conversation={conversation} text={text} onFill={setText} windowOpen={canType} compact />
          )}
          {!isNote && <QuickChips conversation={conversation} client={clientQuery.data} onInsert={insertInMessage} disabled={!windowOpen} />}
        </div>
        {!isNote && readOnlyOther && (
          <div role="status" className="mb-2 flex items-center gap-2 rounded-md border bg-muted px-2 py-1 text-xs text-muted-foreground">
            <Lock className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate" title="Este chat es de otra persona: puedes verlo, pero no escribir en él.">
              Este chat es de otra persona: puedes verlo, pero no escribir en él.
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 shrink-0"
              disabled={update.isPending || !me.id}
              onClick={() => update.mutate({ assignedUserId: me.id ?? null })}
            >
              Tomar conversación
            </Button>
          </div>
        )}
        {!isNote && !windowOpen && (
          <div role="status" className="mb-2 space-y-2 rounded-md border bg-muted p-2 text-xs text-muted-foreground">
            <p>{canTemplate ? retakeNotice(canCall) : windowClosedNotice(conversation)}</p>
            {canCall && <WhatsAppCallButton conversationId={conversationId} contactName={conversation.contactName} />}
            {canTemplate && (
              <Button type="button" size="sm" onClick={() => setTemplateOpen(true)}>
                Enviar plantilla
              </Button>
            )}
          </div>
        )}
        {isNote ? (
          <>
            <p className="mb-2 text-xs font-medium text-amber-800 dark:text-amber-300">
              Solo la ve tu equipo. No se envía al cliente.
            </p>
            <div className="flex items-end gap-2">
              <Textarea
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    submitNote();
                  }
                }}
                maxLength={2000}
                ref={noteRef}
                rows={3}
                placeholder="Escribe una nota para tu equipo (Enter guarda, Shift+Enter salto de línea)"
                aria-label="Nota interna"
                className="max-h-[240px] min-h-[84px] resize-y leading-relaxed border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/30"
              />
              <Button
                onClick={submitNote}
                disabled={!noteText.trim() || sendNote.isPending}
                aria-label="Guardar nota"
              >
                <Send />
              </Button>
            </div>
          </>
        ) : (
        <>
        {isSocialChannel(conversation) && <SocialComposer conversationId={conversation.id} disabled={!canType} />}
        <QuickRepliesBar
          storeId={conversation.storeId ?? null}
          text={text}
          disabled={!canType}
          pending={pendingMedia}
          onPick={(reply) => {
            setContentText(reply.body);
            setPendingMedia(reply.material);
            boxRef.current?.focus();
          }}
          onClearPending={() => setPendingMedia(null)}
          onOpenPanel={() => setQuick((q) => (q?.from === "respuestas" ? null : { tab: "todo", from: "respuestas" }))}
        />
        {/* En pantallas angostas (celular) los botones bajan a otra fila y el texto usa todo el ancho. */}
        <div className="flex flex-wrap items-end gap-2" data-testid="chat-composer">
          <Textarea
            ref={boxRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
              if (e.key === "Tab" && !e.shiftKey && suggestion && !text.trim()) {
                e.preventDefault();
                setText(suggestion.text);
                suggestion.use();
              }
            }}
            disabled={!canType}
            rows={3}
            placeholder={
              readOnlyOther
                ? "Chat de otra persona"
                : windowOpen
                  ? "Escribe un mensaje (Enter envía, Tab usa la sugerencia)"
                  : "Respuesta bloqueada"
            }
            aria-label="Mensaje"
            className="max-h-[240px] min-h-[84px] min-w-[11rem] flex-1 basis-[11rem] resize-y leading-relaxed md:min-h-[56px]"
          />
          <div className="ml-auto flex shrink-0 items-end gap-2">
            <ContentChatBar
              conversation={conversation}
              productId={chatProductId}
              text={text}
              onFill={setContentText}
              windowOpen={canType}
              compact
              onOpenObjections={() => setQuick({ tab: "texto", from: "objeciones" })}
            />
            {IMAGE_CHANNELS.includes(conversation.channel) && (
              <>
                <SendImageButton conversationId={conversation.id} disabled={!canType || closed} />
                <SendAudioButton conversationId={conversation.id} channel={conversation.channel} disabled={!canType || closed} />
              </>
            )}
            <Button
              onClick={submit}
              disabled={!canType || !text.trim() || needsProduct || sendMaterial.isPending}
              aria-label="Enviar mensaje"
            >
              <Send />
            </Button>
          </div>
        </div>
        {needsProduct && (
          <p role="alert" data-testid="needs-product" className="mt-1 text-xs font-medium text-amber-700">
            {PRODUCT_REQUIRED_NOTICE}
          </p>
        )}
        <SendLinkButton conversation={conversation} onInsert={insertInMessage} disabled={!canType} />
        </>
        )}
      </div>
    </div>
    <aside
      aria-label="Cliente y pedido"
      className={cn(
        // El panel scrollea por dentro (la página no): bajo 1400 px en vista completa va debajo con tope de alto.
        "hidden min-h-0 shrink-0 overflow-y-auto",
        focused
          ? cn("border-l xl:block", quick && wide ? (quickBig ? "w-[38rem]" : "w-[27.5rem]") : collapsedRail ? "w-16" : "w-[22rem]")
          : // Vista completa: bajo 1400 px el panel va debajo, a todo el ancho (mockup 152).
            cn(
              "min-[87.5rem]:block min-[87.5rem]:border-l",
              quick && wide ? (quickBig ? "min-[87.5rem]:w-[38rem]" : "min-[87.5rem]:w-[27.5rem]") : "min-[87.5rem]:w-[22.5rem]",
            ),
      )}
      data-testid="chat-side-panel"
    >
      {quick && wide ? <div className="h-full p-2">{quickPanel}</div> : null}
      <div className={quick && wide ? "hidden" : undefined}>
      <ClientOrderPanel
        conversation={conversation}
        companyId={companyId}
        client={clientQuery}
        onInsertMessage={insertInMessage}
        rail={focused ? { collapsed: railCollapsed, onCollapsedChange: setRailCollapsed } : undefined}
      />
      </div>
    </aside>
    <Sheet open={!!quick && !wide} onOpenChange={(o) => !o && setQuick(null)}>
      <SheetContent side="right" className="w-full max-w-md p-2">
        <SheetHeader className="sr-only">
          <SheetTitle>Respuestas rápidas</SheetTitle>
          <SheetDescription>Envía mensajes, imágenes, videos y audios con un solo clic.</SheetDescription>
        </SheetHeader>
        {!wide && quickPanel}
      </SheetContent>
    </Sheet>
    {conversation && (
      <QuickRepliesDialog open={managingQuick} onClose={() => setManagingQuick(false)} storeId={conversation.storeId ?? null} />
    )}
    {templateOpen && <TemplateDialog conversation={conversation} onClose={() => setTemplateOpen(false)} />}
    <Sheet open={panelOpen} onOpenChange={setPanelOpen}>
      <SheetContent side="right" className={cn("w-full max-w-sm p-0", focused ? "xl:hidden" : "min-[87.5rem]:hidden")}>
        <SheetHeader className="border-b p-3">
          <SheetTitle className="text-base">Cliente y pedido</SheetTitle>
          <SheetDescription className="sr-only">
            Datos del cliente y pedidos de esta conversación
          </SheetDescription>
        </SheetHeader>
        <ClientOrderPanel
          conversation={conversation}
          companyId={companyId}
          client={clientQuery}
          onInsertMessage={(t) => {
            insertInMessage(t);
            setPanelOpen(false);
          }}
        />
      </SheetContent>
    </Sheet>
    </div>
  );
}

/** Alto de la caja según el texto, entre COMPOSER_MIN y COMPOSER_MAX (px). */
export const COMPOSER_MIN = 84;
export const COMPOSER_MAX = 240;
export function growComposer(el: HTMLTextAreaElement) {
  el.style.height = "auto";
  el.style.height = `${Math.min(COMPOSER_MAX, Math.max(COMPOSER_MIN, el.scrollHeight))}px`;
}

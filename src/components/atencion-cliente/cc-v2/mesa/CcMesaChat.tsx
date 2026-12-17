"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { ExternalLink, MessageCircle, Phone, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useConversations, useMessages, useSendMessage } from "@/hooks/useCrmChat";
import { isWindowOpen, formatTime } from "@/components/ventas-chat/format";
import type { Conversation, Message } from "@/types/crm";
import type { MesaItem } from "@/services/atencionClienteService";
import { RESPUESTAS_RAPIDAS, primerNombre, telefonoBusqueda, textoRespuesta, type RespuestaRapida } from "./mesaRules";

interface Props {
  item: MesaItem;
  storeName: string;
  adelanto: number;
  /** Texto que la columna Pedido pide poner en la caja («Enviar link de pago»). */
  borrador?: { texto: string; n: number } | null;
  onLlamar: (via: "wa" | "tel") => void;
}

/** Chat de WhatsApp del cliente del pedido, buscado en la Bandeja por su teléfono. */
function useChatDelPedido(phone: string, storeId: string) {
  const search = telefonoBusqueda(phone);
  const enabled = search.length >= 7;
  const params = { status: "open" as const, assigned: "all" as const, search, storeId, limit: 5 };
  const open = useConversations(enabled ? params : { ...params, search: "__sin_telefono__" });
  const openMatch = enabled ? pick(open.data?.items, search) : null;
  const closedParams = { ...params, status: "closed" as const };
  const closed = useConversations(enabled && open.isSuccess && !openMatch ? closedParams : { ...closedParams, search: "__no__" });
  const conversation = openMatch ?? (enabled ? pick(closed.data?.items, search) : null);
  return {
    conversation,
    loading: enabled && (open.isLoading || (!openMatch && open.isSuccess && closed.isLoading)),
    error: open.isError,
    enabled,
  };
}

function pick(items: Conversation[] | undefined, digits: string): Conversation | null {
  return (items ?? []).find((c) => (c.channel ?? "whatsapp") === "whatsapp" && c.contactPhone.replace(/\D/g, "").endsWith(digits)) ?? null;
}

export function CcMesaChat({ item, storeName, adelanto, borrador, onLlamar }: Props) {
  const { order } = item;
  const { auth } = useAuth();
  const phone = order.customer?.phoneNumber ?? "";
  const nombre = order.customer?.fullName ?? "Cliente";
  const { conversation, loading, error, enabled } = useChatDelPedido(phone, order.storeId);
  const [text, setText] = useState("");
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => setText(""), [order.id]);
  useEffect(() => {
    if (!borrador) return;
    setText(borrador.texto);
    boxRef.current?.focus();
  }, [borrador]);

  const fill = (key: RespuestaRapida) => {
    setText(textoRespuesta(key, { nombre: primerNombre(nombre), pedido: order.orderNumber, adelanto, agencia: item.agencia }));
    boxRef.current?.focus();
  };

  return (
    <section aria-label="Conversación del pedido" className="flex min-h-[480px] min-w-0 flex-col max-[1200px]:h-[600px] overflow-hidden rounded-xl border bg-white dark:bg-slate-800 min-[1201px]:min-h-0">
      <header className="space-y-1.5 border-b px-3 py-2">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{nombre}</p>
            <p className="truncate text-xs text-muted-foreground">
              {phone || "Sin teléfono"} · WhatsApp {storeName}
            </p>
          </div>
          {conversation ? (
            <Button asChild size="sm" variant="ghost" className="h-8 shrink-0 px-2" title="Abrir en la Bandeja">
              <Link href={`/comercial/ventas-chat/bandeja?c=${conversation.id}`} aria-label="Abrir en la Bandeja">
                <ExternalLink className="h-4 w-4" />
              </Link>
            </Button>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" className="h-8 bg-teal-600 hover:bg-teal-700" disabled={!phone} onClick={() => onLlamar("wa")}>
            <MessageCircle className="mr-1 h-3.5 w-3.5" />
            Llamar por WhatsApp
          </Button>
          <Button size="sm" variant="outline" className="h-8" disabled={!phone} onClick={() => onLlamar("tel")}>
            <Phone className="mr-1 h-3.5 w-3.5" />
            Teléfono
          </Button>
        </div>
      </header>

      {!enabled ? (
        <Aviso>El pedido no tiene un teléfono válido para buscar su chat de WhatsApp.</Aviso>
      ) : loading ? (
        <Aviso>Buscando el chat de WhatsApp…</Aviso>
      ) : error ? (
        <Aviso>No se pudo abrir la Bandeja de WhatsApp (revisa que tengas acceso a Ventas por chat).</Aviso>
      ) : !conversation ? (
        <Aviso>
          Este cliente aún no tiene chat en la Bandeja. Pau le escribe al llegar el pedido; también puedes llamarlo.
        </Aviso>
      ) : (
        <ChatAbierto
          key={conversation.id}
          conversation={conversation}
          text={text}
          setText={setText}
          boxRef={boxRef}
          listRef={listRef}
          sender={{ id: auth?.user?.id, name: [auth?.user?.name, auth?.user?.surname].filter(Boolean).join(" ") || undefined }}
          onQuick={fill}
        />
      )}
    </section>
  );
}

function Aviso({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground">{children}</div>;
}

function ChatAbierto({
  conversation,
  text,
  setText,
  boxRef,
  listRef,
  sender,
  onQuick,
}: {
  conversation: Conversation;
  text: string;
  setText: (v: string) => void;
  boxRef: React.RefObject<HTMLTextAreaElement | null>;
  listRef: React.RefObject<HTMLDivElement | null>;
  sender: { id?: string; name?: string };
  onQuick: (key: RespuestaRapida) => void;
}) {
  const msgs = useMessages(conversation.id);
  const send = useSendMessage(conversation.id, sender);
  const items = useMemo(() => msgs.data?.items ?? [], [msgs.data]);
  const windowOpen = isWindowOpen(conversation);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items.length, listRef]);

  const submit = () => {
    const body = text.trim();
    if (!body || !windowOpen || send.isPending) return;
    setText("");
    send.mutate({ body, tempId: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` });
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <>
      <div ref={listRef} className="flex-1 space-y-2 overflow-y-auto bg-gray-50 p-3 dark:bg-slate-900" aria-label="Mensajes">
        {msgs.isLoading ? <p className="text-center text-xs text-muted-foreground">Cargando mensajes…</p> : null}
        {!msgs.isLoading && !items.length ? <p className="text-center text-xs text-muted-foreground">Sin mensajes todavía.</p> : null}
        {items.map((m) => (
          <Burbuja key={m.id} m={m} />
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5 border-t px-3 pt-2">
        {RESPUESTAS_RAPIDAS.map((r) => (
          <button
            key={r.key}
            type="button"
            onClick={() => onQuick(r.key)}
            className="rounded-full border px-2.5 py-1 text-xs hover:bg-primary/5 hover:text-primary"
          >
            {r.label}
          </button>
        ))}
      </div>
      {!windowOpen ? (
        <p className="mx-3 mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          Ventana cerrada · usa una plantilla.{" "}
          <Link className="underline" href={`/comercial/ventas-chat/bandeja?c=${conversation.id}`}>
            Enviar plantilla en la Bandeja
          </Link>
        </p>
      ) : null}
      <div className="flex items-end gap-2 p-3">
        <Textarea
          ref={boxRef}
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          placeholder={windowOpen ? "Escribe por WhatsApp…" : "Ventana cerrada: solo plantillas"}
          disabled={!windowOpen}
          className="min-h-[56px] flex-1 resize-none text-sm"
          aria-label="Mensaje por WhatsApp"
        />
        <Button onClick={submit} disabled={!windowOpen || !text.trim() || send.isPending}>
          <Send className="mr-1 h-4 w-4" />
          Enviar
        </Button>
      </div>
    </>
  );
}

function Burbuja({ m }: { m: Message }) {
  if (m.type === "note" || m.senderKind === "system") {
    return <p className="text-center text-[11px] text-muted-foreground">{m.body} · {formatTime(m.createdAt)}</p>;
  }
  const out = m.direction === "out";
  const quien = m.senderKind === "pau" ? "Pau" : out ? m.senderName ?? "Equipo" : null;
  return (
    <div className={`flex ${out ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] whitespace-pre-wrap break-words rounded-xl px-3 py-2 text-sm ${
          out ? "bg-primary/10 text-foreground" : "bg-white text-foreground shadow-sm dark:bg-slate-800"
        }`}
      >
        {m.body || (m.mediaName ? `📎 ${m.mediaName}` : m.type === "image" ? "📷 Imagen" : `(${m.type})`)}
        <span className="mt-1 block text-right text-[10px] text-muted-foreground">
          {quien ? `${quien} · ` : ""}
          {formatTime(m.createdAt)}
          {m.status === "failed" ? " · no se envió" : ""}
        </span>
      </div>
    </div>
  );
}

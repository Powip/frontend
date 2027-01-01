"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCrmEvents, useInboxSummary } from "@/hooks/useCrmChat";
import { isChatQueue, type ChatQueue } from "@/types/crmQueues";
import { activeQueue } from "./QueueBar";
import { useCrmMe } from "@/hooks/useCrmMe";
import ConversationList from "./ConversationList";
import InboxIndicators, { type InboxIndicator } from "./InboxIndicators";
import MyDay from "./MyDay";
import DayStrip from "./DayStrip";
import ChatPanel from "./ChatPanel";
import PauProviderAlerts from "./PauProviderAlerts";
import CrmHealthBanner from "./CrmHealthBanner";
import SoundsControl from "./SoundsControl";
import { CRM_TOP_STATUS_ID, useCrmNarrowWindow, useVista } from "./VistaContext";

export default function Bandeja() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const urlId = params?.get("c") || null;
  // «?cola=atencion» (Abrir en Bandeja desde WhatsApp): entra directo a esa cola.
  const urlQueue = params?.get("cola") ?? "";
  const [selectedId, setSelectedId] = useState<string | null>(urlId);
  // Sigue a la URL (volver desde registrar-venta, atrás/adelante del navegador).
  useEffect(() => setSelectedId(urlId), [urlId]);
  const select = useCallback(
    (id: string | null) => {
      setSelectedId(id);
      router.replace(id ? `${pathname}?c=${encodeURIComponent(id)}` : pathname, {
        scroll: false,
      });
    },
    [router, pathname],
  );
  // Vista enfocada o completa: la elige el control de la cabecera (layout).
  const { focused, detail, setDetail } = useVista();
  // Bajo 1440 px el resumen del día va en una franja también en vista completa: la lista se ve sin bajar.
  const narrowWindow = useCrmNarrowWindow();
  const stripDay = focused || narrowWindow;
  const live = useCrmEvents();
  const gridRef = useRef<HTMLDivElement>(null);
  // Al abrir un chat, la bandeja sube hasta quedar a la vista completa (en laptop, bajo el encabezado de la página).
  useEffect(() => {
    if (selectedId) gridRef.current?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  }, [selectedId]);
  const [indicator, setIndicator] = useState<InboxIndicator | null>(null);
  const { stores } = useCrmMe();
  const [storeChoice, setStoreChoice] = useState("");
  // Si la tienda elegida deja de existir, se vuelve a «todas».
  const storeId = stores.some((s) => s.id === storeChoice) ? storeChoice : undefined;
  // v16: con colas activas la Bandeja muestra una cola a la vez (entra por «Ventas»).
  const [queueChoice, setQueueChoice] = useState<ChatQueue>(() =>
    isChatQueue(urlQueue) ? urlQueue : "venta",
  );
  const queue = activeQueue(useInboxSummary(storeId).data, queueChoice);
  // v19: «En vivo» va en la franja de arriba del CRM (junto a la vista), no en una fila propia.
  const [statusSlot, setStatusSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setStatusSlot(document.getElementById(CRM_TOP_STATUS_ID)), []);

  const liveStatus = (
        <span
          role="status"
          className={cn(
            "inline-flex items-center gap-1.5 text-xs",
            live === "live" ? "text-emerald-600" : "text-amber-600",
          )}
        >
          <span
            className={cn(
              "h-2 w-2 rounded-full",
              live === "live" ? "bg-emerald-500" : "animate-pulse bg-amber-500",
            )}
          />
          {live === "live" ? "En vivo" : "Reconectando…"}
        </span>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {statusSlot ? createPortal(liveStatus, statusSlot) : <div className="flex items-center justify-end gap-3">{liveStatus}</div>}

      {/* Pau cambió de proveedor de IA (o fallaron todos): aviso solo para el equipo. */}
      <PauProviderAlerts excludeConversationId={selectedId} limit={2} />

      {/* v19 (estructura del mockup): el aviso de sonidos va antes del resumen del día. */}
      <SoundsControl openConversationId={selectedId} showButton={false} />

      {/* Con un chat abierto, el resumen del día se oculta (sigue montado) para dejar el alto a los mensajes. */}
      <div className={cn("flex flex-col gap-2", selectedId && "hidden")}>
        {/* v19 (5.3): en la vista enfocada, una franja de una línea; «Ver detalle» muestra las tarjetas de antes. */}
        {stripDay && !detail ? (
          <DayStrip storeId={storeId} queue={queue} onDetail={() => setDetail(true)} onIndicator={setIndicator} />
        ) : (
          <>
            <MyDay onOpenChat={(id) => select(id)} compact={focused} />
            {stripDay && (
              <button
                type="button"
                onClick={() => setDetail(false)}
                className="self-end rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-muted"
              >
                Ocultar detalle
              </button>
            )}
          </>
        )}

        {(!stripDay || detail) && (
          <InboxIndicators active={indicator} onChange={setIndicator} storeId={storeId} queue={queue} />
        )}
      </div>


      {/* La bandeja ocupa el alto que queda de la ventana (la página no scrollea): solo scrollean
          por dentro la lista de chats, el hilo y el panel Pedido/Cliente.
          Vista completa bajo 1400 px (mockup: @media max-width:1400px): el panel Pedido/Cliente baja
          a todo el ancho, con tope de alto y scroll propio, para que el chat no quede angosto. */}
      <div
        className={cn(
          // Con un chat abierto la grilla toma el alto que queda: no se sale de la ventana. Revisión 3: también
          // en celular, así la caja de escribir se ve sin bajar la página (solo scrollea el hilo).
          selectedId ? "min-h-[360px] md:min-h-[420px]" : "min-h-[max(420px,calc(100dvh-1.5rem))]",
          "grid flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden rounded-2xl border bg-card shadow-sm",
          focused
            ? "md:grid-cols-[300px_minmax(0,1fr)]"
            : "md:grid-cols-[300px_minmax(0,1fr)] min-[87.5rem]:grid-cols-[330px_minmax(0,1fr)]",
        )}
        ref={gridRef}
        data-testid="inbox-grid"
      >
        <div
          className={cn(
            "min-h-0 flex-col border-r",
            selectedId ? "hidden md:flex" : "flex",
          )}
        >
          {/* v19 (cap. 45 y doc): «N ajustes por revisar» arriba de la lista, cerrado y solo para la administradora. */}
          <CrmHealthBanner collapsed />
          <div className="min-h-0 flex-1">
          <ConversationList
            selectedId={selectedId}
            onSelect={select}
            indicator={indicator}
            onIndicatorChange={setIndicator}
            storeId={storeId}
            onStoreChange={setStoreChoice}
            queue={queue}
            onQueueChange={setQueueChoice}
          />
          </div>
        </div>
        <div
          className={cn(
            "min-h-0",
            selectedId ? "block" : "hidden md:block",
          )}
        >
          {selectedId ? (
            <ChatPanel
              key={selectedId}
              conversationId={selectedId}
              onBack={() => select(null)}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
              <MessageCircle className="h-10 w-10" />
              <p>Elige una conversación para ver los mensajes.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

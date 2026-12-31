"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, BellPlus, Check, Flag, MoreHorizontal, Megaphone, PanelRight, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { useCrmMe } from "@/hooks/useCrmMe";
import { useCrmSettings, useReassignConversation, useTeamMembers } from "@/hooks/useCrmTeam";
import { useUpdateConversation } from "@/hooks/useCrmChat";
import { usePipelines } from "@/hooks/useCrmPlanning";
import { useConversationAdSignal } from "@/hooks/useCrmMetaAds";
import { pipelineOf } from "@/lib/crmPipelines";
import type { Conversation, Stage } from "@/types/crm";
import { ChatCallButtons } from "./ChatCallsSection";
import { LostChatButton } from "./ChatPlanningSections";
import LostReasonDialog from "./LostReasonDialog";
import TaskDialog from "./TaskDialog";
import ThinkingButton from "./ThinkingButton";
import { ContactAvatar } from "./ContactAvatar";
import { usePersonLabel } from "@/hooks/useCrmPeople";
import { CHANNEL_LABEL, NATIVE_SELECT_CLASS, contactLabel, crearPedidoUrl, hasCustomerPhone, isBsuid, isMetaChannel, showPhone } from "./format";
import type { ConversationChannel } from "@/types/crm";

/** Punto de color y nombre corto del canal (Revisión 3: siempre visible en la cabecera). */
const CHANNEL_DOT: Record<ConversationChannel, { dot: string; short: string }> = {
  whatsapp: { dot: "bg-emerald-500", short: "WA" },
  messenger: { dot: "bg-sky-500", short: "FB" },
  instagram: { dot: "bg-primary", short: "IG" },
  tiktok: { dot: "bg-zinc-800 dark:bg-zinc-200", short: "TT" },
};

/**
 * Ancho de la cabecera bajo el que llamar, recordatorio y cerrar chat pasan a «Más acciones» (con
 * texto): así Etapa, Vendedora y «Cerrar venta» entran en una fila a 1366 en vista completa.
 */
const HEADER_NARROW_PX = 900;
/** Celular: Tomar/Soltar y el panel también van al menú; Etapa y Vendedora bajan a una segunda fila. */
const HEADER_TINY_PX = 560;

/** Ancho del elemento (ResizeObserver). 0 mientras no se mide, p. ej. en pruebas: cuenta como ancho. */
function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Etiqueta corta de la tienda del chat (KUNCA, LIVII…). */
export function StoreBadge({ name, className }: { name: string; className?: string }) {
  return (
    <span
      data-testid="store-badge"
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border border-teal-200 bg-teal-50 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-teal-800 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200",
        className,
      )}
    >
      {name}
    </span>
  );
}

/** Nombre de la tienda del chat según las tiendas del usuario; null si no hay. */
export function useStoreName(storeId: string | null | undefined): string | null {
  const { stores } = useCrmMe();
  if (!storeId) return null;
  return stores.find((s) => s.id === storeId)?.name ?? null;
}

/**
 * Control de la cabecera (mockup v19: «Etapa · auto» y «Vendedora»). La etiqueta queda para lectores
 * de pantalla y en el title: así la cabecera entra en una fila y deja el alto a los mensajes.
 */
const HEADER_CTL = "flex min-w-0 max-sm:flex-1 sm:w-[6.5rem]";
const HEADER_CTL_LABEL = "sr-only";

/** Etapa en línea: al elegir «perdida» pide el motivo, como el botón «Perdido». */
function StageSelect({ conversation }: { conversation: Conversation }) {
  const { phoneMasked } = useCrmMe();
  const pipelines = usePipelines();
  const update = useUpdateConversation(conversation.id);
  const [lost, setLost] = useState<Stage | null>(null);
  const pipeline = pipelineOf(pipelines.data, conversation);
  if (!pipeline) return null;
  const current = pipeline.stages.find((s) => s.id === conversation.stageId);
  const change = (stageId: string) => {
    const stage = pipeline.stages.find((s) => s.id === stageId);
    if (!stage || stage.id === conversation.stageId) return;
    if (stage.kind === "lost") setLost(stage);
    else update.mutate({ stageId: stage.id });
  };
  return (
    <label className={HEADER_CTL}>
      <span className={HEADER_CTL_LABEL}>Etapa · auto</span>
      <select
        aria-label="Etapa del chat"
        title="Etapa · auto"
        className={cn(NATIVE_SELECT_CLASS, "h-8 w-full text-xs")}
        value={current?.id ?? ""}
        disabled={update.isPending}
        onChange={(e) => change(e.target.value)}
      >
        {!current && (
          <option value="" disabled>
            Sin etapa
          </option>
        )}
        {pipeline.stages.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      {lost && (
        <LostReasonDialog
          open
          contact={contactLabel(conversation, phoneMasked)}
          onCancel={() => setLost(null)}
          onConfirm={(lostReason) => {
            update.mutate({ stageId: lost.id, lostReason });
            setLost(null);
          }}
        />
      )}
    </label>
  );
}

/** Vendedora en línea (supervisor y administrador). */
function SellerSelect({ conversation }: { conversation: Conversation }) {
  const members = useTeamMembers();
  const label = usePersonLabel();
  const reassign = useReassignConversation();
  const update = useUpdateConversation(conversation.id);
  const people = members.data ?? [];
  const current = conversation.assignedUserId ?? "";
  const known = !current || people.some((p) => p.userId === current);
  return (
    <label className={HEADER_CTL}>
      <span className={HEADER_CTL_LABEL}>Vendedora</span>
      <select
        aria-label="Vendedora del chat"
        title="Vendedora"
        className={cn(NATIVE_SELECT_CLASS, "h-8 w-full text-xs")}
        value={current}
        disabled={reassign.isPending || update.isPending}
        onChange={(e) => {
          const id = e.target.value;
          if (!id) return update.mutate({ assignedUserId: null });
          const person = people.find((p) => p.userId === id);
          if (person) reassign.mutate({ id: conversation.id, person });
        }}
      >
        <option value="">Sin asignar</option>
        {!known && (
          <option value={current}>{label(conversation.assignedUserId, conversation.assignedUserName) || "Otra persona"}</option>
        )}
        {people.map((p) => (
          <option key={p.userId} value={p.userId}>
            {p.userName.split("@")[0]}
          </option>
        ))}
      </select>
    </label>
  );
}

/** «Meta: ✓ Lead · Venta»: si el chat vino de un anuncio y si ya se informó una compra. */
function AdOrigin({ conversationId, className }: { conversationId: string; className?: string }) {
  const { data } = useConversationAdSignal(conversationId);
  if (!data?.fromAd) return null;
  const sold = data.purchases.some((p) => p.status === "sent");
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1", className)} data-testid="chat-ad-origin">
      <Megaphone className="h-3 w-3 shrink-0" aria-hidden />
      <span className="truncate">{data.ad?.headline || data.ad?.sourceId || "Anuncio"}</span>
      <span className="shrink-0 text-teal-700 dark:text-teal-300">
        · Meta: <Check className="inline h-3 w-3" aria-hidden /> Lead{sold ? " · Venta" : ""}
      </span>
    </span>
  );
}

/**
 * Cabecera compacta del chat (mockup 152 y v19): cliente, tienda y origen; Etapa y Vendedora a la
 * vista; «Cerrar venta» y las acciones como íconos con title (llamar, recordatorio, cerrar chat,
 * panel del pedido). Lo de menos uso queda en «Más acciones». Si no cabe, baja de fila.
 * «Pau activo / pausado en este chat» va en la fila de contexto (cap. 7), no aquí.
 */
export default function ChatHeader({
  conversation,
  onBack,
  onOpenPanel,
  panelButtonClassName = "xl:hidden",
}: {
  conversation: Conversation;
  onBack: () => void;
  onOpenPanel: () => void;
  /** Dónde se oculta el botón del panel (cuando el panel ya se ve en pantalla). */
  panelButtonClassName?: string;
}) {
  const router = useRouter();
  const { auth } = useAuth();
  const me = { id: auth?.user.id };
  const { isAdmin, isSupervisor, phoneMasked } = useCrmMe();
  const personLabel = usePersonLabel();
  const adminSettings = useCrmSettings(isAdmin);
  const update = useUpdateConversation(conversation.id);
  const storeName = useStoreName(conversation.storeId);
  const [reminder, setReminder] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [headerRef, headerWidth] = useElementWidth<HTMLElement>();
  const narrow = headerWidth > 0 && headerWidth < HEADER_NARROW_PX;
  const tiny = headerWidth > 0 && headerWidth < HEADER_TINY_PX;
  // Se cierra al hacer clic fuera o con Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);
  const closed = conversation.status === "closed";
  const mine = !!me.id && conversation.assignedUserId === me.id;
  const name = contactLabel(conversation, phoneMasked);
  const phone = isMetaChannel(conversation)
    ? (showPhone(conversation.customerPhone, phoneMasked) ?? "Sin teléfono")
    : isBsuid(conversation.contactPhone)
      ? "Sin teléfono (usa nombre de usuario)"
      : showPhone(conversation.contactPhone, phoneMasked);
  // Validación final: el aviso de número oculto solo tiene sentido si hay un número que ocultar.
  const hasPhone = hasCustomerPhone(conversation);

  // «Cerrar venta»: en celular va al final de la fila de Etapa y Vendedora (la primera queda para el nombre).
  const closeSaleButton = closed ? null : (
    <Button
      size="sm"
      className={cn("shrink-0", tiny && "px-2.5 text-xs")}
      onClick={() => router.push(crearPedidoUrl(conversation))}
    >
      <Check className={cn(narrow && "hidden")} /> Cerrar venta
    </Button>
  );
  // Botones que van en la fila o, si no caben, en «Más acciones» (allí con texto).
  const takeButton = (
    <Button
      size="sm"
      variant="outline"
      disabled={update.isPending || !me.id}
      onClick={() => update.mutate({ assignedUserId: mine ? null : (me.id ?? null) })}
    >
      {mine ? "Soltar" : "Tomar"}
    </Button>
  );
  const reminderButton = narrow ? (
    <Button size="sm" variant="outline" title="Recordatorio" onClick={() => setReminder(true)}>
      <BellPlus /> Recordatorio
    </Button>
  ) : (
    <Button size="icon-sm" variant="outline" aria-label="Recordatorio" title="Recordatorio" onClick={() => setReminder(true)}>
      <BellPlus />
    </Button>
  );
  const closeLabel = closed ? "Reabrir chat" : "Cerrar chat";
  const closeButton = (
    <Button
      size={narrow ? "sm" : "icon-sm"}
      variant="outline"
      aria-label={narrow ? undefined : closeLabel}
      title={closeLabel}
      disabled={update.isPending}
      onClick={() => update.mutate({ status: closed ? "open" : "closed" })}
    >
      {closed ? <RotateCcw /> : <Flag />} {narrow && closeLabel}
    </Button>
  );
  const panelButton = tiny ? (
    <Button size="sm" variant="outline" className={panelButtonClassName} title="Mostrar el panel del pedido" onClick={onOpenPanel}>
      <PanelRight /> Cliente y pedido
    </Button>
  ) : (
    <Button
      size="icon-sm"
      variant="outline"
      className={panelButtonClassName}
      aria-label="Cliente y pedido"
      title="Mostrar el panel del pedido"
      onClick={onOpenPanel}
    >
      <PanelRight />
    </Button>
  );

  // Canal y tienda: junto al nombre; en cabecera muy angosta (celular) bajan junto al teléfono.
  const origin = (
    <span
      data-testid="header-origin"
      className={cn("inline-flex shrink-0 items-center text-[11px] font-medium text-muted-foreground", tiny ? "gap-1" : "gap-1.5")}
    >
      <span className="inline-flex items-center gap-1" title={CHANNEL_LABEL[conversation.channel]} data-testid="header-channel">
        <span className={cn("h-2 w-2 rounded-full", CHANNEL_DOT[conversation.channel].dot)} aria-hidden />
        <span aria-hidden>{CHANNEL_DOT[conversation.channel].short}</span>
        <span className="sr-only">{CHANNEL_LABEL[conversation.channel]}</span>
      </span>
      {storeName && (
        <span className="inline-flex min-w-0 items-center gap-1" title={`Tienda ${storeName}`} data-testid="header-store">
          <span className="h-2 w-2 shrink-0 rounded-full bg-accent" aria-hidden />
          <span className={cn("truncate uppercase", tiny ? "max-w-[4.5rem]" : "max-w-[7rem] tracking-wide")}>{storeName}</span>
        </span>
      )}
    </span>
  );

  return (
    <header ref={headerRef} className="border-b px-3 py-1.5" data-testid="chat-header">
      {/* Una fila. En celular Etapa y Vendedora bajan a una segunda fila (order-last). */}
      <div className={cn("flex flex-wrap items-center gap-y-1.5", tiny ? "gap-x-1.5" : "gap-x-2")}>
        <Button variant="ghost" size="icon-sm" className="md:hidden" onClick={onBack} aria-label="Volver a la lista">
          <ArrowLeft />
        </Button>
        <ContactAvatar photoUrl={conversation.contactPhotoUrl} label={name} className="h-8 w-8 text-xs" />
        {/* Canal y tienda siempre a la vista (punto de color y nombre corto); el nombre se corta antes. */}
        {/* overflow-hidden: lo que no cabe se recorta, nunca queda debajo de los botones. */}
        <div className="min-w-[7rem] flex-1 overflow-hidden">
          <h2 className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
            <span className="min-w-[4rem] truncate" title={name}>
              {name}
            </span>
            {!tiny && origin}
          </h2>
          <p
            className={cn("flex min-w-0 items-center text-xs text-muted-foreground", tiny ? "flex-wrap gap-x-1" : "gap-x-1.5")}
            data-testid="header-line2"
          >
            {tiny && origin}
            {/* El teléfono no se corta; lo demás sí. */}
            <span className="shrink-0 tabular-nums" data-testid="header-phone">
              {phone}
            </span>
            {/* En celular asignación y anuncio van en su propia línea, recortados. */}
            <span className={cn("flex min-w-0 flex-1 items-center overflow-hidden", tiny ? "basis-full" : "gap-x-1.5")}>
              <span className="truncate">
                {isAdmin && hasPhone && adminSettings.data?.maskPhone ? " · Las vendedoras ven el número oculto" : ""}
                {conversation.assignedUserName
                  ? ` · Asignada a ${personLabel(conversation.assignedUserId, conversation.assignedUserName)}`
                  : " · Sin asignar"}
              </span>
              {/* En celular el anuncio («Meta: ✓ Lead») tiene prioridad sobre la asignación. */}
              <AdOrigin conversationId={conversation.id} className={tiny ? "max-w-full shrink-0" : undefined} />
            </span>
          </p>
        </div>
        <div
          className={cn("flex min-w-0 items-center gap-1.5", tiny && "order-last w-full")}
          data-testid="chat-header-controls"
        >
          <StageSelect conversation={conversation} />
          {isSupervisor && <SellerSelect conversation={conversation} />}
          {tiny && closeSaleButton}
        </div>
        <div className="flex shrink-0 items-center gap-1" data-testid="chat-header-actions">
          {!tiny && closeSaleButton}
          {!tiny && takeButton}
          {!narrow && (
            <>
              <ChatCallButtons conversation={conversation} compact />
              {reminderButton}
              {closeButton}
            </>
          )}
          {!tiny && panelButton}
          <div ref={menuRef} className="relative">
            <Button
              size="icon-sm"
              variant="outline"
              aria-label="Más acciones"
              title="Más acciones"
              aria-expanded={menuOpen}
              aria-haspopup="true"
              onClick={() => setMenuOpen((v) => !v)}
            >
              <MoreHorizontal />
            </Button>
            {/* El menú queda montado y solo se oculta: sus botones guardan su estado y sus diálogos siguen abiertos. */}
            <div
              data-testid="chat-more-menu"
              className={cn(
                "absolute right-0 top-full z-30 mt-1 w-64 space-y-2 rounded-xl border bg-popover p-2 text-popover-foreground shadow-lg",
                !menuOpen && "hidden",
              )}
            >
              {/* Revisión 3: con texto, no solo íconos. Lo que no cabe en la fila llega aquí, también con texto. */}
              <div className="flex flex-col gap-1 [&_button]:w-full [&_button]:justify-start [&>a]:w-full [&>a]:justify-start">
                {tiny && takeButton}
                {tiny && panelButton}
                {narrow && (
                  <>
                    <ChatCallButtons conversation={conversation} />
                    {reminderButton}
                    {closeButton}
                  </>
                )}
                <ThinkingButton conversation={conversation} />
                {!closed && (
                  <span className="contents [&_svg]:text-destructive">
                    <LostChatButton conversation={conversation} />
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      {reminder && (
        <TaskDialog
          open
          conversationId={conversation.id}
          contact={name}
          onOpenChange={(o) => !o && setReminder(false)}
        />
      )}
    </header>
  );
}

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
import ChannelBadge from "./ChannelBadge";
import { ChatCallButtons } from "./ChatCallsSection";
import { LostChatButton } from "./ChatPlanningSections";
import LostReasonDialog from "./LostReasonDialog";
import TaskDialog from "./TaskDialog";
import ThinkingButton from "./ThinkingButton";
import { ContactAvatar } from "./ContactAvatar";
import { usePersonLabel } from "@/hooks/useCrmPeople";
import { NATIVE_SELECT_CLASS, contactLabel, crearPedidoUrl, isBsuid, isMetaChannel, showPhone } from "./format";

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
function AdOrigin({ conversationId }: { conversationId: string }) {
  const { data } = useConversationAdSignal(conversationId);
  if (!data?.fromAd) return null;
  const sold = data.purchases.some((p) => p.status === "sent");
  return (
    <span className="inline-flex min-w-0 items-center gap-1" data-testid="chat-ad-origin">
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

  return (
    <header className="border-b px-3 py-1.5" data-testid="chat-header">
      {/* En celular las acciones bajan a su propia fila para que el nombre no se aplaste. */}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="icon-sm" className="md:hidden" onClick={onBack} aria-label="Volver a la lista">
          <ArrowLeft />
        </Button>
        <ContactAvatar photoUrl={conversation.contactPhotoUrl} label={name} className="h-8 w-8 text-xs" />
        {/* Ancho mínimo: si no cabe con Etapa y Vendedora, estas bajan de fila y el nombre no queda en «M…». */}
        {/* @container: si el bloque queda angosto, los distintivos se esconden antes que el nombre
            (canal y tienda siguen en la fila de la bandeja). */}
        <div className="@container min-w-[8rem] flex-1">
          <h2 className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
            <span className="min-w-[5rem] truncate" title={name}>
              {name}
            </span>
            <ChannelBadge channel={conversation.channel} className="@max-[12rem]:hidden" />
            {storeName && <StoreBadge name={storeName} className="@max-[17rem]:hidden" />}
          </h2>
          <p className="flex min-w-0 items-center gap-x-1.5 text-xs text-muted-foreground">
            <span className="truncate">
              {phone}
              {isAdmin && adminSettings.data?.maskPhone ? " · Las vendedoras ven el número oculto" : ""}
              {conversation.assignedUserName
                ? ` · Asignada a ${personLabel(conversation.assignedUserId, conversation.assignedUserName)}`
                : " · Sin asignar"}
            </span>
            <AdOrigin conversationId={conversation.id} />
          </p>
        </div>
        <div className="flex min-w-0 items-center gap-1.5 max-sm:w-full" data-testid="chat-header-controls">
          <StageSelect conversation={conversation} />
          {isSupervisor && <SellerSelect conversation={conversation} />}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1 max-sm:w-full max-sm:justify-end" data-testid="chat-header-actions">
          {!closed && (
            <Button size="sm" onClick={() => router.push(crearPedidoUrl(conversation))}>
              <Check /> Cerrar venta
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            disabled={update.isPending || !me.id}
            onClick={() => update.mutate({ assignedUserId: mine ? null : (me.id ?? null) })}
          >
            {mine ? "Soltar" : "Tomar"}
          </Button>
          <ChatCallButtons conversation={conversation} compact />
          <Button size="icon-sm" variant="outline" aria-label="Recordatorio" title="Recordatorio" onClick={() => setReminder(true)}>
            <BellPlus />
          </Button>
          <Button
            size="icon-sm"
            variant="outline"
            aria-label={closed ? "Reabrir chat" : "Cerrar chat"}
            title={closed ? "Reabrir chat" : "Cerrar chat"}
            disabled={update.isPending}
            onClick={() => update.mutate({ status: closed ? "open" : "closed" })}
          >
            {closed ? <RotateCcw /> : <Flag />}
          </Button>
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
              <div className="flex items-center gap-1.5">
                <ThinkingButton conversation={conversation} compact />
                {!closed && <LostChatButton conversation={conversation} compact />}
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

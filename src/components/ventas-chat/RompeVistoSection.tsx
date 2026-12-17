"use client";
import { useMemo, useState } from "react";
import { AlertTriangle, Check, Clock, Loader2, Pause, Play, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { crmError } from "@/services/crmService";
import { useRvActions, useRvConversation, useRvMaterials } from "@/hooks/useCrmRompeVisto";
import type { Conversation } from "@/types/crm";
import type { RvChat } from "@/types/crmRompeVisto";
import { NATIVE_SELECT_CLASS } from "./format";
import {
  RV_KIND_ICON,
  RV_KIND_LABEL,
  RV_SENDER_LABEL,
  renderRvText,
  rvIsDue,
  rvOfferText,
  rvPhaseText,
  rvWhen,
} from "./rompeVistoLib";

/** Recuadro «Rompe visto · producto» del panel del pedido (v16, 17.3). */
export default function RompeVistoSection({ conversation }: { conversation: Pick<Conversation, "id" | "contactName"> }) {
  const q = useRvConversation(conversation.id);
  const actions = useRvActions(conversation.id);
  const [pick, setPick] = useState("");
  const [sending, setSending] = useState(false);
  const data = q.data;
  if (q.isLoading || q.isError || !data) return null;
  const chat = data.chat ?? null;
  const candidates = Array.isArray(data.candidates) ? data.candidates : [];
  const run = (p: Promise<unknown>) => p.catch((e) => toast.error(crmError(e).message));

  if (!chat || chat.phase === "replied" || chat.phase === "done") {
    if (!candidates.length) return null;
    const chosen = pick || candidates.find((c) => c.suggested)?.storeProductId || candidates[0].storeProductId;
    return (
      <section className="space-y-2 rounded-md border p-2.5" aria-label="Rompe visto">
        <Title>Rompe visto</Title>
        {chat && (
          <p className="text-xs text-muted-foreground">
            {chat.productName}: {chat.phase === "replied" ? "el cliente respondió, se detuvo." : "ya salieron todos los descuentos."}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Si el cliente deja el precio en visto, le llegan los descuentos del producto. Inícialo al enviar el precio.
        </p>
        <div className="flex gap-2">
          <select
            aria-label="Producto del rompe visto"
            className={cn(NATIVE_SELECT_CLASS, "min-w-0 flex-1")}
            value={chosen}
            onChange={(e) => setPick(e.target.value)}
          >
            {candidates.map((c) => (
              <option key={c.storeProductId} value={c.storeProductId}>
                {c.productName}
                {c.suggested ? " (del anuncio)" : ""}
              </option>
            ))}
          </select>
          <Button size="sm" disabled={actions.start.isPending} onClick={() => run(actions.start.mutateAsync(chosen))}>
            {actions.start.isPending ? <Loader2 className="animate-spin" /> : <Play />} Iniciar
          </Button>
        </div>
      </section>
    );
  }

  const due = rvIsDue(chat.phase);
  return (
    <section className="space-y-2 rounded-md border p-2.5" aria-label="Rompe visto" data-testid="rv-box">
      <div className="flex items-center gap-2">
        <Title>Rompe visto · {chat.productName}</Title>
        {chat.paused && (
          <Badge variant="secondary" className="ml-auto">
            Pausado
          </Badge>
        )}
        {chat.phase === "late" && (
          <Badge variant="destructive" className="ml-auto">
            Atrasado
          </Badge>
        )}
      </div>
      <ol className="space-y-1.5">
        {chat.steps.map((s, i) => {
          const sent = chat.log.find((l) => l.position === s.position);
          const done = i < chat.sentCount;
          const next = i === chat.nextIndex;
          return (
            <li
              key={s.position}
              className={cn("flex gap-2 rounded-md p-1.5 text-xs", next && "bg-teal-50 dark:bg-teal-950/30", done && "opacity-70")}
            >
              <span
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold",
                  done && "border-teal-600 bg-teal-600 text-white",
                )}
              >
                {done ? <Check className="h-3 w-3" aria-label="Enviado" /> : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <b>{rvOfferText(sent ? sent.price : s.price, s.freeShipping, s.giftName)}</b>
                {s.material && (
                  <span className="ml-1 text-muted-foreground">
                    {RV_KIND_ICON[s.material.kind] ?? "📎"} {s.material.title}
                  </span>
                )}
                <div className={cn("text-muted-foreground", next && due && !chat.paused && "font-medium text-red-600")}>
                  {done
                    ? `Enviado${sent?.byName ? ` por ${sent.byName}` : ""} · ${sent ? rvWhen(sent.sentAt) : ""}`
                    : next
                      ? rvPhaseText(chat.phase, chat.dueAt, chat.lateMinutes)
                      : `${s.afterHours} h después del precio`}
                  {!done && s.outsideWindow && " · fuera de 24 h"}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {chat.windowClosed && chat.nextIndex !== null && (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          La ventana de 24 h de este chat está cerrada: el descuento no sale hasta que el cliente escriba.
        </p>
      )}
      <div className="flex flex-wrap gap-1.5">
        {chat.nextIndex !== null && (
          <Button size="sm" variant={due ? "default" : "outline"} disabled={chat.paused} onClick={() => setSending(true)}>
            <Send /> Enviar el {chat.nextIndex + 1}.º
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={actions.pause.isPending}
          onClick={() => run(actions.pause.mutateAsync(!chat.paused))}
        >
          {chat.paused ? <Play /> : <Pause />} {chat.paused ? "Reanudar" : "Pausar en este chat"}
        </Button>
        <Button size="sm" variant="ghost" disabled={actions.stop.isPending} onClick={() => run(actions.stop.mutateAsync())}>
          <X /> Quitar
        </Button>
      </div>
      <p className="text-[11px] text-muted-foreground">
        {RV_SENDER_LABEL[chat.sender]}. Si el cliente responde, se detiene.
      </p>
      {sending && <RvSendDialog chat={chat} customerName={conversation.contactName} conversationId={conversation.id} onClose={() => setSending(false)} />}
    </section>
  );
}

function Title({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="flex min-w-0 items-center gap-1.5 truncate text-xs font-semibold uppercase tracking-wide text-muted-foreground">
      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
      {children}
    </h3>
  );
}

/** Ventana de envío: la vendedora ajusta precio, adjunto y mensaje según los permisos del producto. */
export function RvSendDialog({
  chat,
  customerName,
  conversationId,
  onClose,
}: {
  chat: RvChat;
  customerName: string | null;
  conversationId: string;
  onClose: () => void;
}) {
  const step = chat.steps[chat.nextIndex ?? 0];
  const send = useRvActions(conversationId).send;
  const materials = useRvMaterials(chat.canEditMedia ? chat.storeProductId : null);
  const startMaterial = chat.myVersion ? chat.myVersion.material : step.material;
  const [price, setPrice] = useState(step.price);
  const [materialId, setMaterialId] = useState<string>(startMaterial?.id ?? "");
  const [template, setTemplate] = useState(chat.nextTemplate ?? step.message);
  const [saveAsMine, setSaveAsMine] = useState(false);
  const min = step.minPrice ?? step.price;
  const preview = useMemo(
    () =>
      renderRvText(template, {
        customerName,
        productName: chat.productName,
        price,
        freeShipping: step.freeShipping,
        giftName: step.giftName,
        validHours: step.validHours,
      }),
    [template, customerName, chat.productName, price, step],
  );
  const options = useMemo(() => {
    const list = materials.data ?? [];
    if (startMaterial && !list.some((m) => m.id === startMaterial.id)) return [{ ...startMaterial, sheetName: null }, ...list];
    return list;
  }, [materials.data, startMaterial]);
  const priceError = chat.canLowerPrice && (price > step.price || price < min) ? `Entre S/ ${min} y S/ ${step.price}.` : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (priceError) return;
    try {
      await send.mutateAsync({
        ...(chat.canLowerPrice ? { price } : {}),
        ...(chat.canEditMessage ? { message: template } : {}),
        ...(chat.canEditMedia ? { materialId: materialId || null } : {}),
        ...(saveAsMine ? { saveAsMine: true } : {}),
      });
      toast.success("Descuento enviado.");
      onClose();
    } catch (err) {
      toast.error(crmError(err).message);
    }
  }

  const n = (chat.nextIndex ?? 0) + 1;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            Rompe visto {n} de {chat.totalSteps}
            {customerName ? ` · ${customerName}` : ""}
          </DialogTitle>
          <DialogDescription>
            {chat.productName} · {rvOfferText(step.price, step.freeShipping, step.giftName)}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={submit}>
          {chat.canLowerPrice ? (
            <div className="space-y-1">
              <Label htmlFor="rvs-precio">Precio (S/)</Label>
              <Input
                id="rvs-precio"
                type="number"
                min={min}
                max={step.price}
                step="0.01"
                value={price}
                onChange={(e) => setPrice(Number(e.target.value))}
              />
              <p className={cn("text-xs", priceError ? "text-red-600" : "text-muted-foreground")}>
                {priceError ?? `Puedes bajarlo hasta S/ ${min} (lo define el administrador).`}
              </p>
            </div>
          ) : (
            <div className="flex items-center justify-between rounded-md border p-2 text-sm">
              <span>
                <b>Precio</b> <span className="text-xs text-muted-foreground">Lo define el administrador</span>
              </span>
              <b>S/ {step.price}</b>
            </div>
          )}
          <div className="space-y-1">
            <Label htmlFor="rvs-adjunto">Adjunto</Label>
            <select
              id="rvs-adjunto"
              className={NATIVE_SELECT_CLASS}
              value={materialId}
              disabled={!chat.canEditMedia}
              onChange={(e) => setMaterialId(e.target.value)}
            >
              <option value="">Sin adjunto</option>
              {(chat.canEditMedia ? options : startMaterial ? [{ ...startMaterial, sheetName: null }] : []).map((m) => (
                <option key={m.id} value={m.id}>
                  {RV_KIND_ICON[m.kind] ?? "📎"} {RV_KIND_LABEL[m.kind] ?? m.kind} · {m.title}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">Material de venta publicado de {chat.productName} o general.</p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="rvs-mensaje">Mensaje</Label>
            <Textarea
              id="rvs-mensaje"
              rows={3}
              maxLength={1000}
              readOnly={!chat.canEditMessage}
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
            />
            <p className="text-xs text-muted-foreground" data-testid="rvs-preview">
              Le llega: «{preview}»
            </p>
          </div>
          {(chat.canEditMessage || chat.canEditMedia) && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={saveAsMine} onChange={(e) => setSaveAsMine(e.target.checked)} />
              Guardar como mi versión para este descuento
            </label>
          )}
          {(chat.windowClosed || step.outsideWindow) && (
            <div className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
              {chat.windowClosed
                ? "La ventana de 24 h de este chat ya cerró: WhatsApp solo deja enviar con plantilla de marketing aprobada (tiene costo). Por ahora Powip no la envía sola: el envío va a fallar."
                : "Sale después de 24 h: si WhatsApp ya cerró la ventana, solo se puede con plantilla de marketing aprobada (tiene costo). Por ahora Powip no la envía sola: el envío fallará si la ventana está cerrada."}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={send.isPending || !!priceError || !template.trim()}>
              {send.isPending ? <Loader2 className="animate-spin" /> : <Send />} Enviar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

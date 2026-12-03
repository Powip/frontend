"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DELIVERY_POLL_OPTIONS } from "./delivery-polling";
import { Banknote, Flag, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  closeDeliveryLinkDay,
  DELIVERY_CLOSED_BY_LABEL,
  DELIVERY_FAILURE_REASON_LABEL,
  deliveryLinkError,
  getDeliveryLinkClosing,
  receiveDeliveryLinkCash,
  settleDeliveryLinkGuide,
  type DeliveryLinkClosingView,
  type DeliveryLinkSummary,
} from "@/services/deliveryLinksService";

interface DeliveryLinkClosingDialogProps {
  link: DeliveryLinkSummary | null;
  /** Recibir el efectivo exige VIEW_FINANCES (el servidor también lo revisa). */
  canHandleCash: boolean;
  onClose: () => void;
  /** Tras cerrar o recibir: refresca la lista de links. */
  onChanged: () => void;
}

const money = (value: number) => `S/ ${value.toFixed(2)}`;
const dateTime = (value: string) =>
  new Date(value).toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

const PAYMENT_STATUS: Record<string, { label: string; badge: "success" | "warning" | "error" | "info" }> = {
  PENDING: { label: "Por validar", badge: "warning" },
  PAID: { label: "Aprobado", badge: "success" },
  REJECTED: { label: "Rechazado", badge: "error" },
};
const PAYMENT_METHOD: Record<string, string> = { EFECTIVO: "Efectivo", YAPE: "Yape", PLIN: "Plin", TRANSFERENCIA: "Transferencia" };

/** Diferencia de efectivo con su tono: falta (rojo), sobra (ámbar) o cuadra (verde). */
export function cashDifference(value: number | null): { text: string; badge: "success" | "warning" | "error" } | null {
  if (value === null) return null;
  if (Math.abs(value) < 0.005) return { text: "Cuadra", badge: "success" };
  return value < 0 ? { text: `Faltan ${money(-value)}`, badge: "error" } : { text: `Sobran ${money(value)}`, badge: "warning" };
}

/** Monto escrito en el panel: acepta 0 y coma decimal; null si no es válido. */
export function parseCashAmount(text: string): number | null {
  const value = Number(text.trim().replace(",", "."));
  if (!text.trim() || !Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100) / 100 === value ? value : null;
}

/**
 * Parte 5: cierre del día de un link. Resume entregas, no entregados (con motivo), pedidos que vuelven y los cobros del
 * repartidor. Si el día sigue abierto deja cerrarlo; si hubo efectivo, Finanzas anota cuánto recibió y eso aprueba en
 * bloque los cobros en efectivo por validar.
 */
export function DeliveryLinkClosingDialog(props: DeliveryLinkClosingDialogProps) {
  // La clave reinicia los formularios al cambiar de link.
  return <ClosingDialogContent key={props.link?.id ?? "none"} {...props} />;
}

function ClosingDialogContent({ link, canHandleCash, onClose, onChanged }: DeliveryLinkClosingDialogProps) {
  const query = useQuery({
    queryKey: ["delivery-link-closing", link?.id],
    queryFn: () => getDeliveryLinkClosing(link!.id),
    enabled: Boolean(link),
    retry: false,
    ...DELIVERY_POLL_OPTIONS,
  });
  const view = query.data;

  return (
    <Dialog open={Boolean(link)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading">
            Cierre del día · {link?.driverName} · {link?.label}
          </DialogTitle>
          <DialogDescription>
            {!view
              ? "Entregas, no entregados y efectivo del repartidor."
              : view.closing
                ? `Cerrado por ${DELIVERY_CLOSED_BY_LABEL[view.closing.closedBy]} el ${dateTime(view.closing.closedAt)}`
                : "El día sigue abierto: estas cifras son la vista previa del cierre."}
          </DialogDescription>
        </DialogHeader>

        {query.isPending ? (
          <div className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Cargando cierre…
          </div>
        ) : !view ? (
          <div className="space-y-3 p-8 text-center text-sm">
            <p>{deliveryLinkError(query.error, "No se pudo cargar el cierre del link.")}</p>
            <Button variant="outline" size="sm" onClick={() => query.refetch()}>
              Reintentar
            </Button>
          </div>
        ) : (
          <ClosingBody
            view={view}
            canHandleCash={canHandleCash}
            onChanged={() => {
              void query.refetch();
              onChanged();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Estado de la guía del link y de los pedidos no entregados que ya se resolvieron. Si quedó sin cerrar, avisa y deja reintentar. */
function GuideStatusSection({ view, onChanged }: { view: DeliveryLinkClosingView; onChanged: () => void }) {
  const [settling, setSettling] = useState(false);
  const { guide, resolved } = view;
  const resolvedParts = [
    resolved.reassigned > 0 ? `${resolved.reassigned} reasignado${resolved.reassigned === 1 ? "" : "s"} a otro link` : null,
    resolved.returned > 0 ? `${resolved.returned} devuelto${resolved.returned === 1 ? "" : "s"} a preparado` : null,
  ].filter(Boolean);
  if (!guide.guideNumber && resolvedParts.length === 0) return null;

  const retry = async () => {
    setSettling(true);
    try {
      const result = await settleDeliveryLinkGuide(view.link.id);
      if (result.state === "DELIVERED") toast.success(`La guía ${result.guideNumber} quedó entregada.`);
      else if (result.message) toast.warning(result.message);
      onChanged();
    } catch (error) {
      toast.error(deliveryLinkError(error, "No se pudo revisar la guía."));
    } finally {
      setSettling(false);
    }
  };

  const blocked = guide.state === "BLOCKED";
  return (
    <section
      className={`space-y-2 rounded-xl border p-4 text-sm ${blocked ? "border-yellow-300 bg-yellow-50 text-yellow-900" : ""}`}
      aria-label="Guía"
      data-testid="closing-guide"
    >
      {guide.guideNumber && (
        <p className="flex flex-wrap items-center gap-2 font-semibold">
          Guía {guide.guideNumber}
          {guide.guideStatus && <Badge variant={guide.state === "DELIVERED" ? "success" : "info"}>{guide.guideStatus.replace(/_/g, " ")}</Badge>}
        </p>
      )}
      {guide.state === "DELIVERED" && <p>Todos los pedidos de la guía están entregados: la guía quedó cerrada.</p>}
      {guide.state === "PENDING" && (
        <p className="text-muted-foreground">
          {guide.delivered} de {guide.total} pedido{guide.total === 1 ? "" : "s"} entregado{guide.delivered === 1 ? "" : "s"}. La guía se cierra sola cuando el último
          pedido se entrega o se devuelve a preparado.
        </p>
      )}
      {guide.message && guide.state !== "PENDING" && <p>{guide.message}</p>}
      {resolvedParts.length > 0 && <p className="text-xs text-muted-foreground">Resueltos desde el panel: {resolvedParts.join(" · ")}.</p>}
      {blocked && (
        <Button type="button" size="sm" variant="outline" disabled={settling} onClick={() => void retry()}>
          {settling && <Loader2 className="size-4 animate-spin" />} Marcar guía como entregada
        </Button>
      )}
    </section>
  );
}

function ClosingBody({ view, canHandleCash, onChanged }: { view: DeliveryLinkClosingView; canHandleCash: boolean; onChanged: () => void }) {
  const { closing, figures } = view;
  const numbers = closing ?? figures;
  const cashExpected = closing ? closing.cashExpected : figures.cashExpected;
  const declared = cashDifference(closing?.declaredDifference ?? null);
  const received = cashDifference(closing?.receivedDifference ?? null);

  return (
    <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Entregados", value: numbers.delivered, tone: "text-green-700" },
          { label: "No entregados", value: numbers.failed, tone: "text-red-700" },
          { label: "Vuelven a tienda", value: numbers.pending, tone: "text-secondary" },
          { label: "Vouchers por validar", value: numbers.vouchersPending, tone: "text-primary" },
        ].map((item) => (
          <div key={item.label} className="rounded-xl border bg-card p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{item.label}</p>
            <p className={`mt-1 font-heading text-2xl font-bold ${item.tone}`}>{item.value}</p>
          </div>
        ))}
      </div>

      <GuideStatusSection view={view} onChanged={onChanged} />

      <section className="space-y-2 rounded-xl border p-4" aria-label="Efectivo">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <Banknote className="size-4 text-secondary" /> Efectivo
        </p>
        <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-muted-foreground">Cobrado (según el repartidor)</dt>
            <dd className="font-heading text-lg font-bold">{money(cashExpected)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Dijo que entrega</dt>
            <dd className="font-heading text-lg font-bold">{closing?.cashDeclared != null ? money(closing.cashDeclared) : "–"}</dd>
            {declared && <Badge variant={declared.badge}>{declared.text}</Badge>}
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Recibido en tienda</dt>
            <dd className="font-heading text-lg font-bold">{closing?.cashReceived != null ? money(closing.cashReceived) : "–"}</dd>
            {received && <Badge variant={received.badge}>{received.text}</Badge>}
          </div>
        </dl>
        {closing?.reviewedAt && (
          <p className="text-xs text-muted-foreground">
            Recibido el {dateTime(closing.reviewedAt)}
            {closing.reviewedByEmail ? ` por ${closing.reviewedByEmail}` : ""}
          </p>
        )}
        {closing?.note && (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm" data-testid="closing-note">
            {closing.note}
          </p>
        )}
      </section>

      {view.failedOrders.length > 0 && (
        <section className="space-y-2">
          <p className="text-sm font-semibold">No entregados</p>
          <ul className="divide-y rounded-xl border">
            {view.failedOrders.map((order) => (
              <li key={order.orderId} className="p-3 text-sm" data-testid="closing-failed-order">
                <p className="font-semibold">
                  {order.orderNumber} · {order.failureReason ? DELIVERY_FAILURE_REASON_LABEL[order.failureReason] : "Sin motivo"}
                </p>
                {order.failureNote && <p className="text-muted-foreground">{order.failureNote}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {view.pendingOrders.length > 0 && (
        <section className="space-y-1 rounded-xl border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-900">
          <p className="font-semibold">Sin entregar: vuelven a la tienda</p>
          <p>{view.pendingOrders.map((order) => order.orderNumber).join(" · ")}</p>
          <p className="text-xs">Quedan libres para asignarlos a un link nuevo.</p>
        </section>
      )}

      {view.payments.length > 0 && (
        <section className="space-y-2">
          <p className="text-sm font-semibold">Cobros del repartidor</p>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 font-medium">Pedido</th>
                <th className="py-2 font-medium">Medio</th>
                <th className="py-2 text-right font-medium">Monto</th>
                <th className="py-2 text-right font-medium">Estado</th>
              </tr>
            </thead>
            <tbody>
              {view.payments.map((payment) => {
                const state = PAYMENT_STATUS[payment.status] ?? { label: payment.status, badge: "info" as const };
                return (
                  <tr key={payment.id} className="border-b last:border-0" data-testid="closing-payment">
                    <td className="py-2">{payment.orderNumber}</td>
                    <td className="py-2">{PAYMENT_METHOD[payment.method] ?? payment.method}</td>
                    <td className="py-2 text-right">{money(payment.amount)}</td>
                    <td className="py-2 text-right">
                      <Badge variant={state.badge}>{state.label}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {view.canClose && <CloseDayForm linkId={view.link.id} pending={view.pendingOrders.length} onDone={onChanged} />}
      {view.canReceiveCash &&
        (canHandleCash ? (
          <ReceiveCashForm linkId={view.link.id} suggested={closing?.cashDeclared ?? cashExpected} onDone={onChanged} />
        ) : (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">Solo Finanzas puede registrar el efectivo recibido.</p>
        ))}
    </div>
  );
}

function CloseDayForm({ linkId, pending, onDone }: { linkId: string; pending: number; onDone: () => void }) {
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      await closeDeliveryLinkDay(linkId, note);
      toast.success("Día cerrado. El link quedó desactivado.");
      onDone();
    } catch (error) {
      toast.error(deliveryLinkError(error, "No se pudo cerrar el día."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-2 rounded-xl border border-primary/20 bg-primary/5 p-4">
      <p className="text-sm font-semibold">Cerrar el día desde el panel</p>
      <p className="text-xs text-muted-foreground">
        Úsalo si el repartidor no lo cerró. El link se desactiva
        {pending > 0 ? ` y ${pending === 1 ? "el pedido sin entregar queda libre" : `los ${pending} pedidos sin entregar quedan libres`} para otro link` : ""}.
      </p>
      <Label htmlFor="closing-panel-note">Nota (opcional)</Label>
      <Textarea id="closing-panel-note" value={note} maxLength={400} onChange={(event) => setNote(event.target.value)} />
      <Button onClick={submit} disabled={saving}>
        {saving ? <Loader2 className="animate-spin" /> : <Flag />}
        Cerrar día
      </Button>
    </section>
  );
}

function ReceiveCashForm({ linkId, suggested, onDone }: { linkId: string; suggested: number; onDone: () => void }) {
  const [amountText, setAmountText] = useState(suggested.toFixed(2));
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const amount = parseCashAmount(amountText);

  const submit = async () => {
    if (amount === null) return;
    setSaving(true);
    try {
      await receiveDeliveryLinkCash(linkId, amount, note);
      toast.success("Efectivo recibido. Los cobros en efectivo quedaron aprobados.");
      onDone();
    } catch (error) {
      toast.error(deliveryLinkError(error, "No se pudo registrar el efectivo."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-2 rounded-xl border border-secondary/30 bg-secondary/10 p-4">
      <p className="text-sm font-semibold">Recibí el efectivo</p>
      <p className="text-xs text-muted-foreground">Cuenta el dinero y anota cuánto recibiste. Se aprueban los cobros en efectivo por validar.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="closing-cash-amount">Monto recibido (S/)</Label>
          <Input
            id="closing-cash-amount"
            inputMode="decimal"
            value={amountText}
            onChange={(event) => setAmountText(event.target.value.replace(/[^\d.,]/g, "").slice(0, 10))}
            aria-invalid={amount === null}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="closing-cash-note">Nota (opcional)</Label>
          <Input id="closing-cash-note" value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} />
        </div>
      </div>
      <Button variant="secondary" onClick={submit} disabled={saving || amount === null}>
        {saving ? <Loader2 className="animate-spin" /> : <Banknote />}
        Recibí el efectivo
      </Button>
    </section>
  );
}

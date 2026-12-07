"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  CostLines,
  deliveryDateHint,
  ErrorNotice,
  FieldSelect,
  formatDay,
  formatSoles,
  PAYMENT_MODE_LABELS,
  ShipmentStatusBadge,
} from "@/app/configuracion/integraciones/mercourier/_components/mercourierUi";
import type { OrderDetail, ShippingGuide } from "@/components/modals/GuideDetailsModal";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  cancelMercourierShipment,
  createMercourierShipment,
  getMercourierCatalog,
  getMercourierLabel,
  type MercourierCatalog,
  type MercourierPaymentMode,
  type MercourierQuote,
  type MercourierShipmentData,
  type MercourierShipmentRow,
  type MercourierUiError,
  quoteMercourier,
  toMercourierUiError,
  validateMercourierShipment,
} from "@/services/mercourierService";
import { useMercourierGuideShipments } from "./MercourierOrderShipmentCell";
import { buildMercourierDraft, draftProblem, isPastDeliveryDate, limaDay, type MercourierDraft, mercourierGuideShipmentsKey, toMercourierInput } from "./mercourierGuide";

// El rótulo trae su propio botón «Imprimir», que necesita scripts y aquí no funciona: se oculta esa barra.
const HIDE_LABEL_TOOLBAR = "<style>.bar{display:none!important}</style>";

const SALES_SYNC_NOTICE: Record<string, string> = {
  pendiente: "El pedido quedó en MERCourier, pero la venta no se actualizó aún. Se reintentará con el próximo aviso.",
  otro_numero: "El pedido quedó en MERCourier, pero la venta ya tenía el número de otro courier: no se cambió.",
};

export interface SendToMercourierModalProps {
  open: boolean;
  onClose: () => void;
  orders: OrderDetail[];
  /** Todas las ventas de la guía (para leer sus pedidos de MERCourier con una sola consulta). */
  guideOrderIds: string[];
  guide?: ShippingGuide | null;
  /** Se llama cuando algo cambió en MERCourier, para refrescar la guía detrás del modal. */
  onSuccess?: () => void;
}

/**
 * Registra en MERCourier los pedidos de una guía, uno por uno: cotizar → revisar (sin crear) → registrar.
 * Mismo lugar y botón que Olva y EVA. Cada pedido queda enlazado a su venta: el número de MERCourier y el
 * costo total pasan a la venta, y los avisos de MERCourier la llevan a «Despachado» y «Entregado».
 */
export default function SendToMercourierModal({ open, onClose, orders, guideOrderIds, guide, onSuccess }: SendToMercourierModalProps) {
  const catalog = useQuery({ queryKey: ["mercourier", "catalog"], queryFn: getMercourierCatalog, enabled: open, staleTime: 5 * 60_000, retry: false });
  const shipments = useMercourierGuideShipments(guideOrderIds, open);
  const queryClient = useQueryClient();
  const [label, setLabel] = useState<{ code: string; html: string | null; error: MercourierUiError | null } | null>(null);
  const labelFrame = useRef<HTMLIFrameElement>(null);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: mercourierGuideShipmentsKey(guideOrderIds) });
    onSuccess?.();
  };

  const openLabel = async (code: string) => {
    setLabel({ code, html: null, error: null });
    try {
      setLabel({ code, html: await getMercourierLabel(code), error: null });
    } catch (err) {
      setLabel({ code, html: null, error: toMercourierUiError(err, "No se pudo obtener el rótulo.") });
    }
  };

  const printLabel = () => {
    const frame = labelFrame.current?.contentWindow;
    if (!frame) return;
    frame.focus();
    frame.print();
  };

  const ready = open && catalog.isFetched && !shipments.isPending;

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
        <DialogContent
          className="max-h-[90vh] overflow-y-auto sm:max-w-4xl"
          // Un clic afuera no debe perder lo que se está llenando.
          onInteractOutside={(event) => event.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>Registrar pedidos en MERCourier</DialogTitle>
            <DialogDescription>
              {guide?.guideNumber ? `Guía ${guide.guideNumber} · ` : ""}
              {orders.length} {orders.length === 1 ? "pedido" : "pedidos"}. Cotiza, revisa y registra cada uno: al registrar,
              el número de MERCourier queda en la venta.
            </DialogDescription>
          </DialogHeader>

          {catalog.isError && <ErrorNotice error={toMercourierUiError(catalog.error, "No se pudo leer el catálogo de MERCourier.")} />}
          {!ready ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <div className="space-y-4">
              {orders.map((order) => (
                <MercourierOrderRow
                  key={order.id}
                  order={order}
                  catalog={catalog.data ?? null}
                  existing={shipments.data?.get(order.id) ?? null}
                  onChanged={refresh}
                  onLabel={openLabel}
                />
              ))}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={label !== null} onOpenChange={(next) => !next && setLabel(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Rótulo de {label?.code}</DialogTitle>
            <DialogDescription>Etiqueta de 50 × 75 mm para pegar en el paquete.</DialogDescription>
          </DialogHeader>
          <ErrorNotice error={label?.error ?? null} />
          {label && !label.html && !label.error && <p className="text-sm text-muted-foreground">Cargando rótulo…</p>}
          {label?.html && (
            // El rótulo es HTML de MERCourier: se muestra aislado y sin permiso para ejecutar scripts.
            <iframe
              ref={labelFrame}
              title={`Rótulo ${label.code}`}
              sandbox="allow-same-origin allow-modals"
              srcDoc={label.html + HIDE_LABEL_TOOLBAR}
              className="h-[420px] w-full rounded-lg border bg-white"
            />
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setLabel(null)}>
              Cerrar
            </Button>
            <Button onClick={printLabel} disabled={!label?.html}>
              Imprimir rótulo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

const newKey = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `merc-${Date.now()}-${Math.random().toString(16).slice(2)}`;

interface RowProps {
  order: OrderDetail;
  catalog: MercourierCatalog | null;
  existing: MercourierShipmentRow | null;
  onChanged: () => void;
  onLabel: (code: string) => void;
}

type Busy = "quote" | "review" | "create" | "cancel" | null;

function MercourierOrderRow({ order, catalog, existing, onChanged, onLabel }: RowProps) {
  const [draft, setDraft] = useState<MercourierDraft>(() => buildMercourierDraft(order, catalog));
  const [quote, setQuote] = useState<MercourierQuote | null>(null);
  const [review, setReview] = useState<MercourierShipmentData | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<MercourierUiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState<string | null>(null);
  const idempotencyKey = useRef(newKey());

  // El catálogo puede llegar después: completa el distrito y el servicio sin pisar lo que la tienda cambió.
  useEffect(() => {
    if (!catalog) return;
    setDraft((current) => {
      const fresh = buildMercourierDraft(order, catalog);
      return { ...current, recipientDistrict: current.recipientDistrict || fresh.recipientDistrict, serviceType: current.serviceType || fresh.serviceType };
    });
  }, [catalog, order]);

  const set = <K extends keyof MercourierDraft>(key: K, value: MercourierDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setReview(null);
    setQuote(null);
    setError(null);
  };

  const run = async (kind: Exclude<Busy, null>, action: () => Promise<void>, fallback: string) => {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(toMercourierUiError(err, fallback));
    } finally {
      setBusy(null);
    }
  };

  const problem = draftProblem(draft);
  const input = () => toMercourierInput(order, draft);

  const handleQuote = () =>
    run("quote", async () => setQuote(await quoteMercourier(draft.serviceType, draft.recipientDistrict)), "No se pudo cotizar. Vuelve a intentar.");

  const handleReview = () =>
    run("review", async () => setReview((await validateMercourierShipment(input())).shipment), "No se pudo revisar el pedido. Vuelve a intentar.");

  const handleCreate = () =>
    run(
      "create",
      async () => {
        const result = await createMercourierShipment(input(), idempotencyKey.current);
        setNotice(result.salesSync ? (SALES_SYNC_NOTICE[result.salesSync] ?? null) : null);
        setReview(null);
        onChanged();
      },
      "No se pudo registrar el pedido. Vuelve a intentar.",
    );

  const handleCancel = () => {
    if (!existing || !cancelReason?.trim()) return;
    return run(
      "cancel",
      async () => {
        await cancelMercourierShipment(existing.trackingCode, cancelReason.trim());
        setCancelReason(null);
        idempotencyKey.current = newKey();
        onChanged();
      },
      "No se pudo anular el pedido.",
    );
  };

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p className="font-semibold">Pedido {order.orderNumber}</p>
        <p className="text-xs text-muted-foreground">
          {order.customer?.fullName} · {order.customer?.district ?? "—"}
        </p>
      </div>
    </div>
  );

  // Ya registrado (y vigente): número, estado, total, rótulo y anular.
  if (existing && existing.status !== "ANULADO") {
    return (
      <section className="rounded-lg border p-4 text-sm" data-testid={`merc-row-${order.orderNumber}`}>
        {header}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <span className="font-semibold">{existing.trackingCode}</span>
          <ShipmentStatusBadge status={existing.status} label={existing.statusLabel} />
          <span>
            Cobro:{" "}
            {existing.paymentMode && existing.paymentMode !== "NO_COBRAR"
              ? `${formatSoles(existing.operationAmount)} · ${PAYMENT_MODE_LABELS[existing.paymentMode] ?? existing.paymentMode}`
              : "No se cobra"}
          </span>
          {existing.scheduledDate && <span>Entrega: {formatDay(existing.scheduledDate)}</span>}
          {existing.totalCost != null && (
            <span>
              Pagas a MERCourier: <b className="text-primary">{formatSoles(existing.totalCost)}</b>
            </span>
          )}
        </div>
        {notice && <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">{notice}</p>}
        <ErrorNotice error={error} />
        {cancelReason !== null ? (
          <div className="mt-3 space-y-2">
            <Label htmlFor={`merc-cancel-${order.id}`}>Motivo de la anulación</Label>
            <Textarea
              id={`merc-cancel-${order.id}`}
              maxLength={300}
              value={cancelReason}
              onChange={(event) => setCancelReason(event.target.value)}
              placeholder="Ejemplo: la clienta canceló la compra"
            />
            <div className="flex gap-2">
              <Button variant="destructive" size="sm" onClick={handleCancel} disabled={!cancelReason.trim() || busy !== null}>
                {busy === "cancel" ? "Anulando…" : "Anular en MERCourier"}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setCancelReason(null)} disabled={busy !== null}>
                No anular
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => onLabel(existing.trackingCode)}>
              Rótulo
            </Button>
            {existing.trackingUrl && (
              <Button size="sm" variant="outline" asChild>
                <a href={existing.trackingUrl} target="_blank" rel="noreferrer">
                  Seguimiento
                </a>
              </Button>
            )}
            {existing.status === "PENDIENTE" && (
              <Button size="sm" variant="destructive" onClick={() => setCancelReason("")}>
                Anular
              </Button>
            )}
          </div>
        )}
      </section>
    );
  }

  const charges = draft.paymentMode !== "NO_COBRAR";
  const id = (name: string) => `merc-${name}-${order.id}`;
  const saleDay = limaDay(order.callbackAt);

  return (
    <section className="rounded-lg border p-4 text-sm" data-testid={`merc-row-${order.orderNumber}`}>
      {header}
      {existing?.status === "ANULADO" && (
        <p className="mt-2 text-xs text-muted-foreground">El pedido {existing.trackingCode} se anuló. Puedes registrarlo de nuevo.</p>
      )}
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        <div>
          <Label htmlFor={id("name")} className="mb-1 block">
            Recibe
          </Label>
          <Input id={id("name")} value={draft.recipientName} maxLength={120} onChange={(event) => set("recipientName", event.target.value)} />
        </div>
        <div>
          <Label htmlFor={id("phone")} className="mb-1 block">
            Celular
          </Label>
          <Input id={id("phone")} value={draft.recipientPhone} inputMode="numeric" maxLength={9} onChange={(event) => set("recipientPhone", event.target.value.replace(/\D/g, ""))} />
        </div>
        <div>
          <Label htmlFor={id("district")} className="mb-1 block">
            Distrito
          </Label>
          <FieldSelect id={id("district")} value={draft.recipientDistrict} onChange={(event) => set("recipientDistrict", event.target.value)}>
            <option value="">Elige el distrito</option>
            {catalog?.districts.map((district) => (
              <option key={district.name} value={district.name}>
                {district.name}
              </option>
            ))}
          </FieldSelect>
        </div>
        <div className="md:col-span-2">
          <Label htmlFor={id("address")} className="mb-1 block">
            Dirección
          </Label>
          <Input id={id("address")} value={draft.recipientAddress} maxLength={255} onChange={(event) => set("recipientAddress", event.target.value)} />
        </div>
        <div>
          <Label htmlFor={id("service")} className="mb-1 block">
            Servicio
          </Label>
          <FieldSelect id={id("service")} value={draft.serviceType} onChange={(event) => set("serviceType", event.target.value)}>
            {(catalog?.services ?? []).map((service) => (
              <option key={service.value} value={service.value}>
                {service.label}
              </option>
            ))}
          </FieldSelect>
        </div>
        <div>
          <Label htmlFor={id("payment")} className="mb-1 block">
            Cobro al entregar
          </Label>
          <FieldSelect id={id("payment")} value={draft.paymentMode} onChange={(event) => set("paymentMode", event.target.value as MercourierPaymentMode)}>
            {Object.entries(PAYMENT_MODE_LABELS).map(([value, labelText]) => (
              <option key={value} value={value}>
                {labelText}
              </option>
            ))}
          </FieldSelect>
        </div>
        {charges && (
          <div>
            <Label htmlFor={id("amount")} className="mb-1 block">
              Monto a cobrar (S/)
            </Label>
            <Input id={id("amount")} value={draft.operationAmount} inputMode="decimal" onChange={(event) => set("operationAmount", event.target.value.replace(/[^\d.]/g, ""))} />
          </div>
        )}
        <div className={charges ? "" : "md:col-span-2"}>
          <Label htmlFor={id("notes")} className="mb-1 block">
            Indicaciones (opcional)
          </Label>
          <Input id={id("notes")} value={draft.packageNotes} maxLength={500} onChange={(event) => set("packageNotes", event.target.value)} />
        </div>
        <div className="md:col-span-3">
          <Label htmlFor={id("date")} className="mb-1 block">
            Fecha de entrega (opcional)
          </Label>
          <Input
            id={id("date")}
            type="date"
            className="md:max-w-xs"
            min={limaDay(new Date())}
            value={draft.scheduledDeliveryDate}
            onChange={(event) => set("scheduledDeliveryDate", event.target.value)}
          />
          {isPastDeliveryDate(saleDay) && (
            <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
              La venta estaba programada para el {formatDay(saleDay)}, que ya pasó.
            </p>
          )}
          <p className="mt-1 text-xs text-muted-foreground">{deliveryDateHint(catalog?.nextServiceDate)}</p>
        </div>
      </div>

      {problem && <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">{problem}</p>}
      <div className="mt-2 space-y-2">
        <ErrorNotice error={error} />
        {quote && (
          <div className="rounded-lg bg-primary/5 px-3 py-2 dark:bg-primary/15" data-testid="merc-guide-quote">
            {quote.shippingCost === null ? (
              <span>Ese servicio no llega a {quote.district}.</span>
            ) : (
              <span>
                Envío a <b>{quote.district}</b>: <b className="text-primary">{formatSoles(quote.shippingCost)}</b>.{" "}
                <span className="text-xs text-muted-foreground">Puede sumarse un recargo: el total exacto aparece al revisar.</span>
              </span>
            )}
          </div>
        )}
        {review && (
          <div className="rounded-lg bg-primary/5 px-3 py-2 dark:bg-primary/15" data-testid="merc-guide-review">
            <p className="font-semibold text-primary">El pedido está correcto. Aún no se registró.</p>
            <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 md:grid-cols-4">
              <dt className="text-muted-foreground">Fecha de entrega</dt>
              <dd>{formatDay(review.scheduled_date)}</dd>
              <dt className="text-muted-foreground">Cobro al entregar</dt>
              <dd>{charges ? formatSoles(review.payment?.operation_amount ?? draft.operationAmount) : "No se cobra"}</dd>
              <CostLines payment={review.payment} />
            </dl>
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={handleQuote} disabled={!draft.recipientDistrict || busy !== null}>
          {busy === "quote" ? "Cotizando…" : "Cotizar"}
        </Button>
        {review ? (
          <Button size="sm" onClick={handleCreate} disabled={busy !== null}>
            {busy === "create" ? "Registrando…" : "Registrar en MERCourier"}
          </Button>
        ) : (
          <Button size="sm" onClick={handleReview} disabled={problem !== null || busy !== null}>
            {busy === "review" ? "Revisando…" : "Revisar"}
          </Button>
        )}
      </div>
    </section>
  );
}

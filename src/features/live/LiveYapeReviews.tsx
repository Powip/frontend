"use client";
import { isLiveReadDenied } from "./liveService";

import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  RefreshCw,
  XCircle,
} from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import SaleUnitSelection from "@/components/registrar-venta/SaleUnitSelection";
import type { CartItem } from "@/interfaces/IOrder";
import type { InventoryUnit } from "@/services/inventoryTrackingService";
import { LiveEmpty, LiveErrorBanner, LivePanel } from "./LiveShared";
import {
  getLiveYapeReviewProof,
  getLiveYapeReviews,
  liveError,
  liveMoney,
  liveBuyerLabel,
  reviewLiveYapePayment,
  safeLiveUrl,
} from "./liveService";
import { createLivePolling, type LivePollingController } from "./livePolling";
import type { LiveCheckoutSnapshot, LiveOrderUnits, LiveYapeReview } from "./types";

export default function LiveYapeReviews({
  storeId,
  canReview,
  orderId,
  onUpdated,
}: {
  storeId: string;
  canReview: boolean;
  orderId?: string;
  onUpdated?: () => void;
}) {
  const [snapshot, setSnapshot] = useState<{
    storeId: string;
    reviews: LiveYapeReview[];
    error: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setScopedNotice] = useState<{ storeId: string; text: string } | null>(null);
  const [selection, setSelection] = useState<{
    storeId: string;
    review: LiveYapeReview;
    decision: "approve" | "reject" | "cancel";
  } | null>(null);
  const polling = useRef<LivePollingController | null>(null);
  const pollingScope = useRef<string | null>(null);
  const current = snapshot?.storeId === storeId && canReview ? snapshot : null;
  const reviews = current?.reviews ?? [];
  const error = current?.error ?? "";
  const noticeText = notice?.storeId === storeId ? notice.text : "";
  const selected = selection?.storeId === storeId && canReview ? selection : null;
  const selectedOpen = Boolean(selected);
  const pending = loading || (!current && canReview);
  const load = useCallback(
    (quiet = false) =>
      polling.current?.refresh({ quiet, supersede: true }) ?? Promise.resolve(false),
    [],
  );
  useEffect(() => {
    setSelection(null);
    setSnapshot(null);
    setScopedNotice(null);
    if (!canReview) {
      setLoading(false);
      return;
    }
    let hasSnapshot = false;
    const reader = createLivePolling<Awaited<ReturnType<typeof getLiveYapeReviews>>>({
      load: (signal) => getLiveYapeReviews(storeId, signal, orderId),
      intervalMs: 15000,
      onData: (result) => {
        hasSnapshot = true;
        setSnapshot({
          storeId,
          // Respaldo por si el servidor todavía no filtra por pedido.
          reviews: orderId ? result.reviews.filter((r) => r.orderId === orderId) : result.reviews,
          error: "",
        });
      },
      onError: (cause) => {
        const denied = isLiveReadDenied(cause);
        if (denied) {
          hasSnapshot = false;
          setSelection(null);
        }
        setSnapshot((previous) => ({
          storeId,
          reviews: !denied && previous?.storeId === storeId ? previous.reviews : [],
          error: liveError(cause),
        }));
      },
      onLoading: (active, quiet) => {
        if (!quiet || !active || !hasSnapshot) setLoading(active);
      },
    });
    polling.current = reader;
    pollingScope.current = storeId;
    void reader.refresh({ quiet: false });
    return () => {
      reader.dispose();
      if (polling.current === reader) {
        polling.current = null;
        pollingScope.current = null;
      }
    };
  }, [storeId, canReview, orderId]);
  useEffect(() => {
    if (pollingScope.current === storeId && canReview) polling.current?.setPaused(selectedOpen);
  }, [storeId, canReview, selectedOpen]);
  const setSelected = (
    value: { review: LiveYapeReview; decision: "approve" | "reject" | "cancel" } | null,
  ) => setSelection(value ? { ...value, storeId } : null);
  const setNotice = (text: string) => setScopedNotice({ storeId, text });
  if (!canReview)
    return (
      <LiveEmpty>
        Para validar pagos Yape necesitas el rol Administrador o el permiso de Finanzas de tu
        negocio.
      </LiveEmpty>
    );
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-900">
        Es el mismo registro de Finanzas › Pagos por validar: lo que valides o rechaces aquí queda
        igual allá. Comprueba cada ingreso en la cuenta Yape del negocio; mientras tanto el stock
        sigue reservado.
      </div>
      {error ? <LiveErrorBanner message={error} onRetry={() => void load()} /> : null}
      {noticeText ? (
        <p role="status" className="rounded-xl bg-teal-50 p-3 text-sm text-teal-900">
          {noticeText}
        </p>
      ) : null}
      <LivePanel
        title="Comprobantes por revisar"
        description="Los apartados con comprobante esperan una decisión incluso cuando vence el plazo de revisión."
      >
        <div className="mb-4 flex justify-end">
          <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Actualizar
          </Button>
        </div>
        {loading && !reviews.length ? (
          <p className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Cargando pagos…
          </p>
        ) : reviews.length ? (
          <div className="divide-y">
            {reviews.map((review) => (
              <article key={review.checkoutId} className="space-y-3 py-4 first:pt-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-semibold">{review.customer.name}</h2>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {review.customer.phone} ·{" "}
                      {review.orderNumber || `Compra ${review.checkoutId.slice(0, 8)}`}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Operación enviada: {review.manualPayment?.operationNumber || "Sin número"}
                    </p>
                  </div>
                  <p className="text-xl font-bold tabular-nums">{liveMoney(review.quote.total)}</p>
                </div>
                {review.reviewFlags?.length ? (
                  <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                    Datos por revisar: {review.reviewFlags.join(" · ")}
                  </p>
                ) : null}
                {review.orderStatus === "ANULADO" ? (
                  <p className="inline-flex rounded-lg bg-muted px-3 py-2 text-xs font-semibold text-muted-foreground">
                    Pedido anulado · comprobante cerrado
                  </p>
                ) : review.manualPayment?.overdue ? (
                  <p className="inline-flex items-center gap-2 rounded-lg bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-900">
                    <AlertTriangle className="h-4 w-4" />
                    Plazo de revisión vencido · requiere una decisión
                  </p>
                ) : review.manualPayment?.reviewDeadlineAt ? (
                  <p className="text-xs text-muted-foreground">
                    Revisar hasta{" "}
                    {new Date(review.manualPayment.reviewDeadlineAt).toLocaleString("es-PE")}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {review.orderStatus === "ANULADO" ? null : review.manualPayment?.status ===
                      "UNDER_REVIEW" && review.buyerStatus !== "CANCELLED" ? (
                    <>
                      <Button
                        size="sm"
                        onClick={() => setSelected({ review, decision: "approve" })}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Revisar y validar
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setSelected({ review, decision: "reject" })}
                      >
                        <XCircle className="h-4 w-4" />
                        Rechazar comprobante
                      </Button>
                    </>
                  ) : (
                    <span className="text-sm">
                      {liveBuyerLabel(review.buyerStatus || review.manualPayment?.status)}
                    </span>
                  )}
                  {review.manualPayment?.status === "REJECTED" &&
                  review.buyerStatus !== "CANCELLED" ? (
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => setSelected({ review, decision: "cancel" })}
                    >
                      Anular pedido y liberar stock
                    </Button>
                  ) : null}
                </div>
                {review.paymentAttempts?.length ? (
                  <details className="text-xs">
                    <summary className="cursor-pointer py-3">
                      Intentos anteriores ({review.paymentAttempts.length})
                    </summary>
                    {review.paymentAttempts.map((p, i) => (
                      <p key={i} className="py-2">
                        {p.submittedAt ? new Date(p.submittedAt).toLocaleString("es-PE") : ""} ·
                        Yape · {p.operationNumber} · {liveBuyerLabel(p.status)} · {p.reason}
                      </p>
                    ))}
                  </details>
                ) : null}
              </article>
            ))}
          </div>
        ) : (
          <LiveEmpty>No hay comprobantes pendientes de revisión.</LiveEmpty>
        )}
      </LivePanel>
      {selected ? (
        <ReviewDialog
          key={`${storeId}/${selected.review.checkoutId}/${selected.decision}`}
          storeId={storeId}
          review={selected.review}
          decision={selected.decision}
          onClose={() => setSelected(null)}
          onComplete={(result) => {
            setSelected(null);
            setNotice(
              selected.decision === "approve"
                ? result.status === "PAID" || result.status === "PAGADO"
                  ? "Pago validado. El pedido fue confirmado por el servidor."
                  : "Revisión registrada. Consulta el estado del pedido."
                : selected.decision === "cancel"
                  ? "Pedido anulado. Se solicitó la liberación de stock."
                  : "Comprobante rechazado. El cliente podrá consultar el motivo.",
            );
            onUpdated?.();
            polling.current?.setPaused(false, { refreshOnResume: false });
            void load(true);
          }}
        />
      ) : null}
    </div>
  );
}

/** FEAT-33 A9/D7: el cliente ve este motivo en la página de su pedido. */
const REJECTION_REASONS = [
  "No encontramos el ingreso",
  "El monto no coincide",
  "El número de operación ya se usó",
  "Otro",
] as const;

export function ReviewDialog({
  storeId,
  review,
  decision,
  onClose,
  onComplete,
}: {
  storeId: string;
  review: LiveYapeReview;
  decision: "approve" | "reject" | "cancel";
  onClose: () => void;
  onComplete: (result: LiveCheckoutSnapshot) => void;
}) {
  const [proof, setProof] = useState<string | null>(null);
  const [proofLoading, setProofLoading] = useState(true);
  const [operation, setOperation] = useState(review.manualPayment?.operationNumber || "");
  const [reason, setReason] = useState("");
  const [choice, setChoice] = useState<string>(REJECTION_REASONS[0]);
  const decisionReason =
    decision === "reject" && choice !== "Otro" ? choice : reason.trim();
  const units = decision === "approve" ? review.units : null;
  // Live con IMEI/serie: la reserva fue por cantidad; el negocio elige cada unidad al validar el pago.
  const needsUnits = Boolean(units?.lines.length && units.assignmentStatus === "PENDING_SELECTION");
  const [chosen, setChosen] = useState<Record<string, InventoryUnit[]>>({});
  const unitsComplete =
    !needsUnits ||
    Boolean(
      units?.ready &&
        units.lines.every((line) => (chosen[line.orderItemId]?.length ?? 0) === line.quantity),
    );
  const unitSelections = needsUnits
    ? (units?.lines ?? []).map((line) => ({
        orderItemId: line.orderItemId,
        unitIds: (chosen[line.orderItemId] ?? []).map((unit) => unit.id),
      }))
    : undefined;
  const ready =
    decision === "approve"
      ? Boolean(operation.trim()) && unitsComplete
      : decisionReason.length >= 3;
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const active = useRef(true);
  const command = useRef<{ selection: string; key: string } | null>(null);
  useEffect(() => {
    active.current = true;
    let cancelled = false;
    const controller = new AbortController();
    if (review.manualPayment?.hasProof === false || decision === "cancel") {
      setProofLoading(false);
      return () => {
        active.current = false;
      };
    }
    void getLiveYapeReviewProof(storeId, review.checkoutId, controller.signal)
      .then((result) => {
        if (!cancelled) {
          const url = safeLiveUrl(result.url);
          if (!url) throw new Error("No se pudo abrir el comprobante.");
          setProof(url);
        }
      })
      .catch((cause) => {
        if (!cancelled) setError(liveError(cause));
      })
      .finally(() => {
        if (!cancelled) setProofLoading(false);
      });
    return () => {
      active.current = false;
      cancelled = true;
      controller.abort();
    };
  }, [storeId, review.checkoutId, review.manualPayment?.hasProof, decision]);
  async function submit() {
    if (lock.current || !confirmed || !ready) return;
    const selection = `${storeId}/${review.checkoutId}/${decision}/${operation.trim()}/${decisionReason}/${JSON.stringify(unitSelections ?? [])}`;
    const id = command.current?.selection === selection ? command.current.key : crypto.randomUUID();
    command.current = { selection, key: id };
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await reviewLiveYapePayment(
        storeId,
        review.checkoutId,
        decision,
        decision === "approve"
          ? {
              operationNumber: operation.trim(),
              idempotencyKey: id,
              ...(unitSelections ? { unitSelections } : {}),
            }
          : { reason: decisionReason, idempotencyKey: id },
      );
      if (active.current) onComplete(result);
    } catch (cause) {
      if (active.current) setError(liveError(cause));
    } finally {
      if (active.current) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {decision === "approve"
              ? "Validar pago Yape"
              : decision === "cancel"
                ? "Anular pedido y liberar stock"
                : "Rechazar comprobante"}
          </DialogTitle>
          <DialogDescription>
            {review.customer.name} ·{" "}
            {review.orderNumber || `Compra ${review.checkoutId.slice(0, 8)}`}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap justify-between gap-3 rounded-xl border bg-muted/30 p-4">
          <div>
            <p className="text-xs text-muted-foreground">Operación enviada por el cliente</p>
            <p className="mt-1 font-mono text-sm">
              {review.manualPayment?.operationNumber || "Sin número"}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-muted-foreground">Monto a verificar</p>
            <p className="mt-1 text-xl font-bold">{liveMoney(review.quote.total)}</p>
          </div>
        </div>
        {error ? <LiveErrorBanner message={error} /> : null}
        {proofLoading ? (
          <p className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Abriendo comprobante privado…
          </p>
        ) : proof ? (
          <div className="space-y-2">
            <Image
              src={proof}
              alt="Comprobante Yape enviado por el cliente"
              width={600}
              height={500}
              unoptimized
              className="max-h-80 w-full rounded-xl border object-contain"
            />
            <a
              href={proof}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700"
            >
              Abrir imagen completa
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        ) : null}
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {decision === "approve" ? (
            <label htmlFor="yape-verified-operation" className="grid gap-2 text-sm font-medium">
              Número de operación verificado en Yape
              <Input
                id="yape-verified-operation"
                aria-label="Número de operación verificado en Yape"
                inputMode="numeric"
                pattern="[0-9]{4,12}"
                minLength={4}
                maxLength={12}
                disabled={busy}
                required
                value={operation}
                onChange={(event) => setOperation(event.target.value)}
              />
              <span className="text-xs font-normal text-muted-foreground">
                Comprueba que el monto y la operación figuran en la cuenta Yape del negocio.
              </span>
            </label>
          ) : decision === "reject" ? (
            <div className="grid gap-3">
              <div className="grid gap-2 text-sm">
                <label htmlFor="yape-rejection-choice" className="font-medium">
                  Motivo del rechazo
                </label>
                <select
                  id="yape-rejection-choice"
                  aria-describedby="yape-rejection-help"
                  className="h-10 rounded-md border bg-background px-3 text-sm"
                  disabled={busy}
                  value={choice}
                  onChange={(event) => setChoice(event.target.value)}
                >
                  {REJECTION_REASONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
                <p id="yape-rejection-help" className="text-xs text-muted-foreground">
                  El cliente lo ve en la página de su pedido y puede enviar otro comprobante.
                </p>
              </div>
              {choice === "Otro" ? (
                <label htmlFor="yape-rejection-reason" className="grid gap-2 text-sm font-medium">
                  Cuéntale al cliente qué pasó
                  <Input
                    id="yape-rejection-reason"
                    maxLength={500}
                    disabled={busy}
                    required
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </label>
              ) : null}
            </div>
          ) : (
            <label htmlFor="yape-rejection-reason" className="grid gap-2 text-sm font-medium">
              Motivo para el cliente
              <Input
                id="yape-rejection-reason"
                maxLength={500}
                disabled={busy}
                required
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
          )}
          {decision === "approve" && units?.lines.length ? (
            <LiveUnitPicker
              storeId={storeId}
              units={units}
              needsUnits={needsUnits}
              chosen={chosen}
              disabled={busy}
              onChange={(orderItemId, next) =>
                setChosen((previous) => ({ ...previous, [orderItemId]: next }))
              }
            />
          ) : null}
          <label className="flex items-start gap-2 rounded-xl border p-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={confirmed}
              disabled={busy}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            <span>
              {decision === "approve"
                ? "Verifiqué el ingreso y confirmo este pago. El pago quedará validado y permitirá continuar con la entrega."
                : decision === "cancel"
                  ? "Confirmo la anulación de todo el pedido y la liberación de sus prendas. Solo procede si no tiene pagos validados."
                  : "Confirmo el rechazo del comprobante con el motivo indicado. El cliente podrá enviar otro comprobante al mismo pedido."}
            </span>
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="submit"
              variant={decision === "approve" ? "default" : "destructive"}
              disabled={busy || !confirmed || !ready}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {decision === "approve"
                ? "Validar pago y confirmar pedido"
                : decision === "cancel"
                  ? "Anular pedido y liberar stock"
                  : "Confirmar rechazo"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Selección de IMEI/serie al validar un Yape de Live. Sin unidad elegida por cada cantidad no se aprueba. */
function LiveUnitPicker({
  storeId,
  units,
  needsUnits,
  chosen,
  disabled,
  onChange,
}: {
  storeId: string;
  units: LiveOrderUnits;
  needsUnits: boolean;
  chosen: Record<string, InventoryUnit[]>;
  disabled: boolean;
  onChange: (orderItemId: string, units: InventoryUnit[]) => void;
}) {
  if (!needsUnits)
    return (
      <p role="status" className="rounded-xl border bg-muted/30 p-3 text-sm">
        Las unidades con IMEI o serie de este pedido ya se eligieron. Puedes revisarlas en el
        pedido.
      </p>
    );
  if (!units.ready)
    return (
      <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
        La reserva del pedido se está confirmando con inventario. Espera unos segundos y vuelve a
        abrir este pago para elegir el IMEI o la serie.
      </p>
    );
  // SaleUnitSelection trabaja con líneas del carrito: se adaptan las prendas del pedido Live.
  const cart = units.lines.map(
    (line) =>
      ({
        id: line.orderItemId,
        variantId: line.variantId,
        sku: line.sku,
        productName: line.productName,
        attributes: line.attributes,
        quantity: line.quantity,
        trackingMode: line.trackingMode,
        unitIds: (chosen[line.orderItemId] ?? []).map((unit) => unit.id),
        units: chosen[line.orderItemId] ?? [],
      }) as unknown as CartItem,
  );
  return (
    <div className="rounded-xl border p-3">
      <p className="text-sm text-muted-foreground">
        Este pedido lleva productos con IMEI o serie. Elige la unidad que entregarás por cada
        prenda antes de validar el pago.
      </p>
      <SaleUnitSelection
        companyId={storeId}
        inventoryId={units.inventoryId}
        orderId={units.orderId}
        cart={cart}
        disabled={disabled}
        onChange={onChange}
      />
    </div>
  );
}

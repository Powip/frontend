"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, ImageIcon, Loader2, MapPin, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { deliveryLinkError } from "@/services/deliveryLinksService";
import {
  approveCashDeposit,
  approveDeliveryReview,
  CASH_DEPOSIT_STATUS,
  DELIVERED_VIA_LABEL,
  DELIVERY_ACTOR_LABEL,
  DELIVERY_EVENT_LABEL,
  DELIVERY_REVIEW_STATUS,
  type DeliveryReviewDetail,
  getDeliveryReview,
  rejectCashDeposit,
  rejectDeliveryReview,
  type UploadCheck,
} from "@/services/deliveryReviewService";
import { DeliveryPhotoState } from "./DeliveryPhotoState";

const dateTime = (value: string | null | undefined) =>
  value
    ? new Date(value).toLocaleString("es-PE", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "–";

const money = (value: number) => `S/ ${value.toFixed(2)}`;

const PHOTO_LABEL: Record<string, string> = {
  DELIVERY: "Foto de entrega",
  DELIVERY_FAILED: "Foto de no entrega",
};

const UPLOAD_KIND_LABEL: Record<UploadCheck["kind"], string> = {
  DELIVERY: "Foto de entrega",
  VOUCHER: "Voucher del cliente",
  DEPOSIT: "Comprobante del depósito",
};

const PAYMENT_STATUS_LABEL: Record<
  string,
  { label: string; badge: "warning" | "success" | "error" | "default" }
> = {
  PENDING: { label: "Por validar", badge: "warning" },
  PAID: { label: "Validado", badge: "success" },
  LOST: { label: "Perdido", badge: "error" },
};

const CODE_STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Sin usar",
  VALIDATED: "Validado por el cliente",
  RELEASED: "Liberado por la tienda",
  VOID: "Anulado",
};

interface DeliveryReviewDialogProps {
  orderId: string | null;
  onClose: () => void;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{children}</span>
    </div>
  );
}

function Proof({ url, label }: { url: string | null; label: string }) {
  if (!url)
    return (
      <span
        className="flex size-24 items-center justify-center rounded-lg border bg-muted text-muted-foreground"
        title={`${label}: no disponible`}
      >
        <ImageIcon className="size-5" />
      </span>
    );
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="block overflow-hidden rounded-lg border"
      title={label}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada temporal del storage */}
      <img src={url} alt={label} className="size-24 object-cover" />
    </a>
  );
}

/**
 * «¿La entrega está conforme?» (entrega validada, 7-dic). Todo lo que dejó el repartidor en un solo lugar: fotos con su
 * hora y ubicación, el código o la liberación, si el cliente tocó «Recibí», los pagos y el efectivo que devolvió.
 * La tienda aprueba (cierra el pedido) o rechaza con un motivo (el pedido se reabre y la evidencia se conserva).
 */
export function DeliveryReviewDialog({ orderId, onClose }: DeliveryReviewDialogProps) {
  const queryClient = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [depositRejecting, setDepositRejecting] = useState<string | null>(null);
  const [depositReason, setDepositReason] = useState("");
  // Cerrojo síncrono contra el doble clic (el estado de la mutación tarda un render).
  const sending = useRef(false);

  const query = useQuery({
    queryKey: ["delivery-review", orderId],
    queryFn: () => getDeliveryReview(orderId!),
    enabled: Boolean(orderId),
    retry: false,
  });
  const data = query.data;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["delivery-review"] });
    void queryClient.invalidateQueries({ queryKey: ["delivery-reviews"] });
    void queryClient.invalidateQueries({ queryKey: ["delivery-link-detail"] });
    void queryClient.invalidateQueries({ queryKey: ["delivery-links"] });
  };
  const fail = (fallback: string) => (error: unknown) => {
    sending.current = false;
    toast.error(deliveryLinkError(error, fallback));
    refresh();
  };
  const send = (action: () => void) => {
    if (sending.current) return;
    sending.current = true;
    action();
  };

  const approve = useMutation({
    mutationFn: () => approveDeliveryReview(orderId!),
    onSuccess: (detail: DeliveryReviewDetail) => {
      sending.current = false;
      toast.success(`${detail.order.orderNumber}: entrega conforme.`);
      refresh();
      onClose();
    },
    onError: fail("No se pudo aprobar la entrega."),
  });
  const reject = useMutation({
    mutationFn: () => rejectDeliveryReview(orderId!, reason.trim()),
    onSuccess: (detail: DeliveryReviewDetail) => {
      sending.current = false;
      toast.success(`${detail.order.orderNumber}: marcada no conforme. El pedido se reabrió.`);
      setRejecting(false);
      setReason("");
      refresh();
      onClose();
    },
    onError: fail("No se pudo rechazar la entrega."),
  });
  const depositApprove = useMutation({
    mutationFn: (depositId: string) => approveCashDeposit(depositId),
    onSuccess: () => {
      sending.current = false;
      toast.success("Depósito aprobado.");
      refresh();
    },
    onError: fail("No se pudo aprobar el depósito."),
  });
  const depositReject = useMutation({
    mutationFn: ({ id, text }: { id: string; text: string }) => rejectCashDeposit(id, text),
    onSuccess: () => {
      sending.current = false;
      toast.success("Depósito rechazado. El repartidor debe subir otro comprobante.");
      setDepositRejecting(null);
      setDepositReason("");
      refresh();
    },
    onError: fail("No se pudo rechazar el depósito."),
  });
  const busy =
    approve.isPending || reject.isPending || depositApprove.isPending || depositReject.isPending;

  const close = () => {
    setRejecting(false);
    setReason("");
    setDepositRejecting(null);
    setDepositReason("");
    onClose();
  };

  const status = data?.delivery.reviewStatus
    ? DELIVERY_REVIEW_STATUS[data.delivery.reviewStatus]
    : null;

  return (
    <Dialog open={Boolean(orderId)} onOpenChange={(open) => !open && close()}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"
        data-testid="delivery-review-dialog"
      >
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 font-heading">
            ¿La entrega de {data?.order.orderNumber ?? "…"} está conforme?
            {status && <Badge variant={status.badge}>{status.label}</Badge>}
          </DialogTitle>
          <DialogDescription>
            Revisa las fotos, la hora, el código y el dinero. Si apruebas, el pedido se cierra. Si
            rechazas, el pedido se reabre y todo lo que subió el repartidor queda guardado.
          </DialogDescription>
        </DialogHeader>

        {query.isPending ? (
          <div className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Cargando entrega…
          </div>
        ) : query.isError || !data ? (
          <div className="space-y-3 p-8 text-center text-sm">
            <p>{deliveryLinkError(query.error, "No se pudo cargar la entrega.")}</p>
            <Button variant="outline" size="sm" onClick={() => query.refetch()}>
              Reintentar
            </Button>
          </div>
        ) : (
          <div className="space-y-5">
            {data.blockers.length > 0 && (
              <div
                className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
                data-testid="delivery-review-blockers"
              >
                <p className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="size-4" /> Antes de aprobar falta:
                </p>
                <ul className="list-disc pl-5">
                  {data.blockers.map((blocker) => (
                    <li key={blocker}>{blocker}</li>
                  ))}
                </ul>
              </div>
            )}
            {data.delivery.reviewStatus === "REJECTED" && data.delivery.reviewReason && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                No conforme: {data.delivery.reviewReason} ·{" "}
                {data.delivery.reviewedByEmail ?? "tienda"} · {dateTime(data.delivery.reviewedAt)}
              </p>
            )}

            <div className="grid gap-5 md:grid-cols-2">
              <Section title="Entrega">
                <Row label="Repartidor">
                  {data.link.driverName}
                  {data.link.driverPhone ? ` · ${data.link.driverPhone}` : ""}
                </Row>
                <Row label="Link">{data.link.label}</Row>
                <Row label="Entregado">{dateTime(data.delivery.deliveredAt)}</Row>
                <Row label="Cómo cerró">
                  {data.delivery.deliveredVia
                    ? (DELIVERED_VIA_LABEL[data.delivery.deliveredVia] ??
                      data.delivery.deliveredVia)
                    : "–"}
                </Row>
                {data.code && (
                  <>
                    <Row label="Código">
                      {CODE_STATUS_LABEL[data.code.status] ?? data.code.status}
                    </Row>
                    {data.code.failedAttempts > 0 && (
                      <Row label="Intentos fallidos">
                        <span className="text-red-700">{data.code.failedAttempts}</span>
                      </Row>
                    )}
                    {data.code.releaseReason && (
                      <Row label="Motivo de liberación">{data.code.releaseReason}</Row>
                    )}
                  </>
                )}
                <Row label="El cliente tocó «Recibí»">
                  {data.clientConfirmation ? (
                    <span className="text-green-700">
                      Sí · {dateTime(data.clientConfirmation.createdAt)}
                      {data.clientConfirmation.via === "PHONE"
                        ? " (con su celular)"
                        : " (con su link)"}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Todavía no (es opcional)</span>
                  )}
                </Row>
              </Section>

              <Section title="Pedido">
                <Row label="Cliente">{data.order.clientName ?? "–"}</Row>
                {data.order.clientPhone && <Row label="Celular">{data.order.clientPhone}</Row>}
                {data.order.address && <Row label="Dirección">{data.order.address}</Row>}
                {data.order.reference && <Row label="Referencia">{data.order.reference}</Row>}
                {data.order.mapsUrl && (
                  <Row label="Mapa">
                    <a
                      href={data.order.mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary underline"
                    >
                      Abrir en Maps
                    </a>
                  </Row>
                )}
                <Row label="Total">{money(data.order.total)}</Row>
                <Row label="Falta cobrar">{money(data.order.balance)}</Row>
                {data.order.pendingDriver > 0 && (
                  <Row label="Cobrado por el repartidor">
                    <span className="text-amber-700">
                      {money(data.order.pendingDriver)} · por validar
                    </span>
                  </Row>
                )}
              </Section>
            </div>

            <Section title="Fotos">
              <DeliveryPhotoState
                linkId={data.link.id}
                orderId={data.order.orderId}
                orderNumber={data.order.orderNumber}
                photo={data.photo}
                canUpload={data.delivery.reviewStatus === "PENDING"}
              />
              {data.photos.length === 0 ? (
                !data.photo && (
                  <p className="text-sm text-muted-foreground">El repartidor no subió fotos.</p>
                )
              ) : (
                <div className="flex flex-wrap gap-3" data-testid="delivery-review-photos">
                  {data.photos.map((photo, index) => (
                    <figure key={`${photo.createdAt}-${index}`} className="space-y-1">
                      <Proof url={photo.url} label={PHOTO_LABEL[photo.type] ?? "Foto"} />
                      <figcaption className="max-w-24 text-xs text-muted-foreground">
                        {PHOTO_LABEL[photo.type] ?? "Foto"} · {dateTime(photo.createdAt)}
                        {!photo.fromThisLink && " · de otro link"}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}
            </Section>

            {data.uploadChecks.length > 0 && (
              <Section title="Hora y lugar de cada foto">
                <ul
                  className="divide-y rounded-lg border text-sm"
                  data-testid="delivery-review-checks"
                >
                  {data.uploadChecks.map((check, index) => (
                    <li key={`${check.serverAt}-${index}`} className="space-y-0.5 px-3 py-2">
                      <p className="font-medium">{UPLOAD_KIND_LABEL[check.kind] ?? check.kind}</p>
                      <p className="text-xs text-muted-foreground">
                        Llegó a Powip: {dateTime(check.serverAt)} · Hora del celular:{" "}
                        {dateTime(check.phoneTakenAt)}
                      </p>
                      {check.timeMismatch && (
                        <p className="flex items-center gap-1 text-xs font-medium text-amber-700">
                          <AlertTriangle className="size-3.5" /> La hora del celular no coincide con
                          la de Powip. Revisa la foto con cuidado.
                        </p>
                      )}
                      {check.mapsUrl ? (
                        <a
                          href={check.mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-primary underline"
                        >
                          <MapPin className="size-3.5" /> Ver dónde estaba
                          {check.accuracyM ? ` (±${Math.round(check.accuracyM)} m)` : ""}
                        </a>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          Sin ubicación (el repartidor no dio permiso).
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            {data.payments.length > 0 && (
              <Section title="Pagos del pedido">
                <ul
                  className="divide-y rounded-lg border text-sm"
                  data-testid="delivery-review-payments"
                >
                  {data.payments.map((payment) => {
                    const state = PAYMENT_STATUS_LABEL[payment.status] ?? {
                      label: payment.status,
                      badge: "default" as const,
                    };
                    return (
                      <li key={payment.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                        {payment.proofUrl && (
                          <Proof url={payment.proofUrl} label="Comprobante del pago" />
                        )}
                        <div className="flex-1 space-y-0.5">
                          <p className="font-medium">
                            {money(payment.amount)} · {payment.method.replace(/_/g, " ")}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {payment.fromDriver
                              ? "Registrado por el repartidor"
                              : "Registrado por la tienda"}{" "}
                            · {dateTime(payment.createdAt)}
                          </p>
                        </div>
                        <Badge variant={state.badge}>{state.label}</Badge>
                      </li>
                    );
                  })}
                </ul>
                {data.payments.some(
                  (payment) => payment.fromDriver && payment.status === "PENDING",
                ) && (
                  <p className="text-xs text-muted-foreground">
                    Los pagos por validar se aprueban en Ventas, como cualquier otro pago.
                  </p>
                )}
              </Section>
            )}

            {data.deposits.cashExpected > 0 && (
              <Section title="Efectivo que el repartidor debe entregar">
                <div
                  className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4"
                  data-testid="delivery-review-deposits"
                >
                  {[
                    { label: "Cobró en efectivo", value: data.deposits.cashExpected },
                    { label: "Depositó", value: data.deposits.deposited },
                    { label: "Aprobado", value: data.deposits.approved },
                    {
                      label: "Falta",
                      value: data.deposits.missing,
                      tone: data.deposits.missing > 0 ? "text-red-700" : "",
                    },
                  ].map((item) => (
                    <div key={item.label} className="rounded-lg border p-2">
                      <p className="text-xs text-muted-foreground">{item.label}</p>
                      <p className={`font-semibold ${item.tone ?? ""}`}>{money(item.value)}</p>
                    </div>
                  ))}
                </div>
                {data.deposits.deposits.length === 0 ? (
                  <p className="text-sm text-red-700">
                    El repartidor todavía no subió el comprobante del depósito.
                  </p>
                ) : (
                  <ul className="divide-y rounded-lg border text-sm">
                    {data.deposits.deposits.map((deposit) => {
                      const state = CASH_DEPOSIT_STATUS[deposit.status];
                      return (
                        <li
                          key={deposit.id}
                          className="space-y-2 px-3 py-2"
                          data-testid="delivery-review-deposit"
                        >
                          <div className="flex flex-wrap items-center gap-3">
                            <Proof url={deposit.proofUrl} label="Comprobante del depósito" />
                            <div className="flex-1 space-y-0.5">
                              <p className="font-medium">
                                {money(deposit.amount)} · {deposit.method}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                Subido {dateTime(deposit.createdAt)}
                              </p>
                              {deposit.reviewReason && (
                                <p className="text-xs text-red-700">
                                  Motivo: {deposit.reviewReason}
                                </p>
                              )}
                            </div>
                            <Badge variant={state.badge}>{state.label}</Badge>
                          </div>
                          {deposit.status === "PENDING" &&
                            (depositRejecting === deposit.id ? (
                              <div className="space-y-2">
                                <Textarea
                                  value={depositReason}
                                  onChange={(event) => setDepositReason(event.target.value)}
                                  placeholder="¿Por qué no vale este comprobante?"
                                  aria-label="Motivo del rechazo del depósito"
                                  maxLength={400}
                                />
                                <div className="flex gap-2">
                                  <Button
                                    size="sm"
                                    variant="destructive"
                                    disabled={busy || depositReason.trim().length < 3}
                                    onClick={() =>
                                      send(() =>
                                        depositReject.mutate({
                                          id: deposit.id,
                                          text: depositReason.trim(),
                                        }),
                                      )
                                    }
                                  >
                                    Rechazar depósito
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={busy}
                                    onClick={() => setDepositRejecting(null)}
                                  >
                                    Cancelar
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex gap-2">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() => send(() => depositApprove.mutate(deposit.id))}
                                >
                                  <Check /> Aprobar depósito
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={busy}
                                  onClick={() => setDepositRejecting(deposit.id)}
                                >
                                  <X /> Rechazar
                                </Button>
                              </div>
                            ))}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Section>
            )}

            {data.history.length > 0 && (
              <Section title="Historial">
                <ol className="space-y-1 text-sm" data-testid="delivery-review-history">
                  {data.history.map((event, index) => (
                    <li key={`${event.createdAt}-${index}`} className="flex flex-wrap gap-x-2">
                      <span className="text-muted-foreground">{dateTime(event.createdAt)}</span>
                      <span className="font-medium">
                        {DELIVERY_ACTOR_LABEL[event.actor] ?? event.actor}:
                      </span>
                      <span>{DELIVERY_EVENT_LABEL[event.action] ?? event.action}</span>
                      {event.reason && (
                        <span className="text-muted-foreground">({event.reason})</span>
                      )}
                    </li>
                  ))}
                </ol>
              </Section>
            )}

            {data.canReject && (
              <div className="space-y-3 border-t pt-4">
                {rejecting ? (
                  <div className="space-y-2">
                    <Textarea
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      placeholder="¿Qué no está conforme? Ej.: la foto no muestra el paquete, el cliente dice que no recibió."
                      aria-label="Motivo de no conforme"
                      maxLength={400}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="destructive"
                        disabled={busy || reason.trim().length < 3}
                        onClick={() => send(() => reject.mutate())}
                      >
                        {reject.isPending && <Loader2 className="size-4 animate-spin" />} Marcar no
                        conforme
                      </Button>
                      <Button variant="outline" disabled={busy} onClick={() => setRejecting(false)}>
                        Cancelar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      disabled={busy || !data.canApprove}
                      onClick={() => send(() => approve.mutate())}
                    >
                      {approve.isPending ? <Loader2 className="size-4 animate-spin" /> : <Check />}{" "}
                      Entrega conforme
                    </Button>
                    <Button variant="outline" disabled={busy} onClick={() => setRejecting(true)}>
                      <X /> No conforme
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

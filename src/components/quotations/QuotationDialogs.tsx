"use client";

import {
  AlertTriangle,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  MessageCircle,
  Send,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import SaleUnitSelection from "@/components/registrar-venta/SaleUnitSelection";
import { useAuth } from "@/contexts/AuthContext";
import type { CartItem } from "@/interfaces/IOrder";
import { getLeadPaymentCapabilities } from "@/services/leadPaymentsService";
import {
  commentQuotation,
  convertQuotation,
  getQuotationUnitRequirements,
  reconcileQuotationLeadPayment,
  registerQuotationPayment,
  reviewQuotationPayment,
  sendQuotation,
  uploadQuotationProof,
} from "@/services/quotationService";
import type { LeadPaymentCapabilities } from "@/types/leadPayments";
import type { ConvertQuotationInput, Quotation, QuotationPayment } from "@/types/quotations";
import { commercialLeadHref } from "@/utils/commercialOrders";
import {
  errorMessage,
  historyActor,
  lineHasStockIssue,
  money,
  QUOTATION_CLOSING_CHANNEL_LABEL,
  quotationHasStockIssue,
  quotationHasUnlinkedLines,
  quotationHttpUrl,
  quotationShipping,
  quotationStatus,
  quotationTab,
  quotationWhatsAppMessage,
  quotationWhatsAppUrl,
  statusClasses,
  statusLabels,
} from "./quotationHelpers";
import { LayawayProgress } from "./LayawayProgress";

export const quotationPdfUrl = (quotation: Pick<Quotation, "publicUrl">) =>
  `${quotation.publicUrl.replace(/\/$/, "")}/pdf`;

const tabLabels = {
  PENDIENTES: "Pendiente",
  APARTADOS: "Apartado",
  POR_CONVERTIR: "Por convertir",
  CONVERTIDAS: "Convertida",
  VENCIDAS: "Vencida",
} as const;

function ReceiptBox({ quotation }: { quotation: Quotation }) {
  if (!quotation.receipt) return null;
  return (
    <div className="rounded-xl border bg-muted/30 p-3 text-sm">
      <p className="text-xs text-muted-foreground">Comprobante pedido por el cliente</p>
      <p className="mt-1 font-medium">
        {quotation.receipt.type === "FACTURA"
          ? `Factura · RUC ${quotation.receipt.ruc} · ${quotation.receipt.businessName}`
          : "Boleta"}
      </p>
    </div>
  );
}

import QuotationLocationFields from "./QuotationLocationFields";
import {
  isCompleteQuotationLocation,
  quotationLocation,
  quotationSalesRegion,
  quotationSuggestedZone,
} from "./quotationLocations";

const fieldClass = "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
export const paymentLabels = {
  YAPE_QR: "Yape QR",
  MERCADO_PAGO: "Mercado Pago",
  TRANSFERENCIA: "Transferencia",
};
const paymentStatusLabels = {
  PENDIENTE: "Por aprobar",
  APROBADO: "Aprobado",
  RECHAZADO: "Rechazado",
};

export function activeQuotationPayment(quotation: Quotation) {
  const latest = quotation.payments?.[quotation.payments.length - 1];
  return latest?.status === "RECHAZADO" ? undefined : latest;
}

export function depositAmount(quotation: Quotation) {
  return quotation.depositAmount ?? Number(activeQuotationPayment(quotation)?.amount || 0);
}

function Summary({
  quotation,
  shipping: shippingOverride,
  conversion = false,
  currency,
}: {
  quotation: Quotation;
  /** Al convertir, el costo de envío del despacho; si no, el flete de la cotización. */
  shipping?: number;
  conversion?: boolean;
  currency?: string;
}) {
  const shipping = shippingOverride ?? quotationShipping(quotation);
  const deposit = depositAmount(quotation);
  const showMoney = (amount: number) =>
    currency && currency !== "PEN"
      ? `${currency} ${Number(amount || 0).toFixed(2)}`
      : money(amount);
  return (
    <div className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
      {(quotation.discounts?.length ?? 0) > 0 && (
        <>
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>{showMoney(quotation.subtotal ?? quotation.total)}</span>
          </div>
          {quotation.discounts?.map((discount) => (
            <div key={discount.promoId} className="flex justify-between text-emerald-700">
              <span>{discount.label}</span>
              <span>−{showMoney(discount.amount)}</span>
            </div>
          ))}
        </>
      )}
      <div className="flex justify-between">
        <span>Total productos</span>
        <strong>{showMoney(quotation.total)}</strong>
      </div>
      {(shipping > 0 || conversion) && (
        <div className="flex justify-between">
          <span>Flete / envío</span>
          <strong data-testid="quotation-summary-shipping">{showMoney(shipping)}</strong>
        </div>
      )}
      {deposit > 0 && (
        <div className="flex justify-between text-primary">
          <span>
            {quotation.paymentType === "ABONOS" ? "Abonos registrados" : "Adelanto registrado"}
          </span>
          <strong>−{showMoney(deposit)}</strong>
        </div>
      )}
      <div className="flex justify-between border-t pt-3">
        <strong>{conversion ? "Total a cobrar" : "Saldo pendiente"}</strong>
        <strong className="text-lg text-primary">
          {showMoney(Math.max(0, Number(quotation.total) + shipping - deposit))}
        </strong>
      </div>
    </div>
  );
}

export function QuotationShareDialog({
  quotation,
  onClose,
  onSent,
}: {
  quotation: Quotation;
  onClose: () => void;
  onSent?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState(() => quotationWhatsAppMessage(quotation));
  const [sending, setSending] = useState(false);
  async function send() {
    // La ventana se abre antes de la llamada para que el navegador no la bloquee.
    window.open(quotationWhatsAppUrl(quotation, message), "_blank", "noopener,noreferrer");
    setSending(true);
    try {
      await sendQuotation(quotation.id, message);
      toast.success(`${quotation.number} marcada como enviada.`);
      onSent?.();
      onClose();
    } catch (failure) {
      toast.error(errorMessage(failure, "No se pudo marcar la cotización como enviada."));
    } finally {
      setSending(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !sending && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-2xl sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Enviar cotización por WhatsApp</DialogTitle>
          <DialogDescription>
            Revisa el mensaje para {quotation.customerName} ({quotation.customerPhone}). Puedes
            editarlo antes de enviarlo.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="quotation-whatsapp-message">Mensaje</Label>
          <Textarea
            id="quotation-whatsapp-message"
            rows={7}
            maxLength={1500}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Se abre WhatsApp con este texto y la cotización queda como enviada en su historial.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="quotation-public-url">Link para {quotation.customerName}</Label>
          <div className="flex gap-2">
            <Input id="quotation-public-url" value={quotation.publicUrl} readOnly />
            <Button
              type="button"
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(quotation.publicUrl);
                  setCopied(true);
                } catch {
                  toast.error("No se pudo copiar. Selecciona y copia el link.");
                }
              }}
            >
              <Copy className="mr-2 h-4 w-4" />
              {copied ? "Copiado" : "Copiar"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            El mismo link permite seguir el pedido después de convertirlo en venta.
          </p>
        </div>
        <DialogFooter className="flex-wrap gap-2">
          <Button variant="outline" onClick={onClose} disabled={sending}>
            Cerrar
          </Button>
          <Button variant="outline" asChild>
            <a href={quotationPdfUrl(quotation)} target="_blank" rel="noopener noreferrer">
              <Download className="mr-2 h-4 w-4" />
              Ver PDF
            </a>
          </Button>
          <Button
            className="bg-primary text-primary-foreground hover:bg-primary/90"
            disabled={sending || !message.trim()}
            onClick={() => void send()}
          >
            {sending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <MessageCircle className="mr-2 h-4 w-4" />
            )}
            Enviar por WhatsApp
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function QuotationPaymentDialog({
  quotation,
  onClose,
  onSaved,
}: {
  quotation: Quotation;
  onClose: () => void;
  onSaved: () => void;
}) {
  const layaway = quotation.paymentType === "ABONOS" ? (quotation.layaway ?? null) : null;
  const [amount, setAmount] = useState(
    layaway || quotation.payments?.length ? "" : String(quotation.suggestedDeposit || ""),
  );
  const [method, setMethod] = useState<QuotationPayment["method"]>("YAPE_QR");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pending =
    activeQuotationPayment(quotation)?.status === "PENDIENTE"
      ? activeQuotationPayment(quotation)
      : undefined;
  const overpayment = Number(amount) > Number(quotation.total) + quotationShipping(quotation);
  const noun = layaway ? "abono" : "adelanto";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!Number.isFinite(Number(amount)) || Number(amount) <= 0)
      return setError("Ingresa un monto válido mayor a cero.");
    if (layaway) {
      const value = Math.round(Number(amount) * 100) / 100;
      if (value > layaway.remaining + 0.005)
        return setError(`El abono supera lo que falta pagar (${money(layaway.remaining)}).`);
      if (layaway.minimum && value < layaway.minimum && value + 0.005 < layaway.remaining)
        return setError(
          `El abono mínimo es ${money(layaway.minimum)} (o el saldo que falta, ${money(layaway.remaining)}).`,
        );
    }
    if (
      file &&
      (!["image/jpeg", "image/png", "application/pdf"].includes(file.type) ||
        file.size > 5 * 1024 * 1024)
    )
      return setError("Adjunta un JPG, PNG o PDF de hasta 5 MB.");
    setSaving(true);
    setError("");
    try {
      const proofUrl = file ? await uploadQuotationProof(quotation.id, file) : undefined;
      await registerQuotationPayment(quotation.id, {
        amount: Number(amount),
        method,
        proofUrl,
      });
      toast.success(
        layaway
          ? "Abono registrado. Finanzas lo revisa antes de sumarlo a lo pagado."
          : "Adelanto registrado. Pendiente de aprobación.",
      );
      onSaved();
    } catch (failure) {
      setError(errorMessage(failure, `No se pudo registrar el ${noun}.`));
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{layaway ? "Registrar abono" : "Registrar adelanto"}</DialogTitle>
          <DialogDescription>
            {quotation.number} · {quotation.customerName}. El comprobante se revisará antes de
            aprobar el pago.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="space-y-4">
          {layaway ? (
            <div className="rounded-xl border bg-muted/30 p-4">
              <LayawayProgress
                layaway={layaway}
                expired={quotationStatus(quotation) === "VENCIDA"}
              />
              {layaway.inReview > 0 && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Hay {money(layaway.inReview)} en revisión de Finanzas: ya se descuentan de lo que
                  falta.
                </p>
              )}
            </div>
          ) : (
            <Summary quotation={quotation} />
          )}
          {pending && !layaway && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm dark:bg-amber-500/10">
              <strong>Adelanto pendiente de aprobación: {money(pending.amount)}</strong>
              <p className="mt-1 text-xs">
                Verifica el comprobante. El adelanto registrado se reflejará al convertir esta
                cotización.
              </p>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="payment-amount">Monto del {noun} (S/) *</Label>
              <Input
                id="payment-amount"
                type="number"
                min="0.01"
                step="0.01"
                max={layaway ? layaway.remaining : undefined}
                placeholder={layaway ? `Hasta ${money(layaway.remaining)}` : undefined}
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
              {layaway && (
                <p className="text-xs text-muted-foreground">
                  {layaway.minimum
                    ? `Mínimo ${money(Math.min(layaway.minimum, layaway.remaining))} · `
                    : "Monto libre · "}
                  hasta {money(layaway.remaining)}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="payment-method">Método *</Label>
              <select
                id="payment-method"
                className={fieldClass}
                value={method}
                onChange={(event) => setMethod(event.target.value as QuotationPayment["method"])}
              >
                {Object.entries(paymentLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {overpayment && !layaway && (
            <p
              role="status"
              className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-500/10"
            >
              <AlertTriangle className="h-5 w-5 shrink-0" />
              El adelanto supera el total cotizado. Revisa el monto; el saldo quedará en S/0.00.
            </p>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="payment-proof">Comprobante (opcional)</Label>
            <Input
              id="payment-proof"
              type="file"
              accept="image/jpeg,image/png,application/pdf"
              onChange={(event) => setFile(event.target.files?.[0] || null)}
            />
            <p className="text-xs text-muted-foreground">JPG, PNG o PDF · máximo 5 MB</p>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={saving}
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {saving ? "Registrando…" : layaway ? "Registrar abono" : "Registrar adelanto"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function QuotationDetailDialog({
  quotation,
  canReviewPayments,
  canConvert = true,
  onClose,
  onUpdated,
  onEdit,
  onConvert,
  onShare,
  onPayment,
}: {
  quotation: Quotation;
  canReviewPayments: boolean;
  canConvert?: boolean;
  onClose: () => void;
  onUpdated: () => void;
  onEdit: () => void;
  onConvert: () => void;
  onShare: () => void;
  onPayment: () => void;
}) {
  const [reviewing, setReviewing] = useState("");
  const [paymentCaps, setPaymentCaps] = useState<LeadPaymentCapabilities | null>(null);
  const [reconcileCurrency, setReconcileCurrency] = useState("");
  const [ackApproved, setAckApproved] = useState(false);
  const [reconciledLeadId, setReconciledLeadId] = useState<string | null>(null);
  const [capsError, setCapsError] = useState("");
  useEffect(() => {
    let active = true;
    setPaymentCaps(null);
    setCapsError("");
    setReconcileCurrency("");
    setAckApproved(false);
    setReconciledLeadId(null);
    getLeadPaymentCapabilities()
      .then((caps) => {
        if (active) setPaymentCaps(caps);
      })
      .catch(() => {
        if (active)
          setCapsError(
            "No se pudo comprobar el permiso financiero. Actualiza antes de revisar pagos.",
          );
      });
    return () => {
      active = false;
    };
  }, [quotation.id]);
  async function reconcile(payment: QuotationPayment) {
    if (!paymentCaps?.canReview || !/^[A-Z]{3}$/.test(reconcileCurrency)) return;
    setReviewing(payment.id);
    try {
      const canonical = await reconcileQuotationLeadPayment(quotation.id, payment.id, {
        currency: reconcileCurrency,
        confirmApproved: ackApproved,
      });
      setReconciledLeadId(canonical.leadId);
      toast.success("Anticipo vinculado al Lead con una sola identidad. Revísalo en su bandeja.");
      onUpdated();
    } catch (error) {
      toast.error(errorMessage(error, "No se pudo conciliar el anticipo."));
    } finally {
      setReviewing("");
    }
  }

  const status = quotationStatus(quotation);
  const tab = quotationTab(quotation);
  const layawayView = quotation.paymentType === "ABONOS" ? (quotation.layaway ?? null) : null;
  const layawayLocked = Boolean(layawayView && !layawayView.fullyPaid);
  const [comment, setComment] = useState("");
  const [commenting, setCommenting] = useState(false);
  async function addComment() {
    if (!comment.trim()) return;
    setCommenting(true);
    try {
      await commentQuotation(quotation.id, comment.trim());
      setComment("");
      toast.success("Comentario agregado.");
      onUpdated();
    } catch (failure) {
      toast.error(errorMessage(failure, "No se pudo guardar el comentario."));
    } finally {
      setCommenting(false);
    }
  }
  async function review(paymentId: string, nextStatus: "APROBADO" | "RECHAZADO") {
    setReviewing(paymentId);
    try {
      await reviewQuotationPayment(quotation.id, paymentId, nextStatus);
      toast.success(nextStatus === "APROBADO" ? "Pago aprobado." : "Pago rechazado.");
      onUpdated();
    } catch (failure) {
      toast.error(errorMessage(failure, "No se pudo actualizar el pago."));
    } finally {
      setReviewing("");
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-2xl sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            {quotation.number}
            <span
              className={`rounded-full border px-2.5 py-1 text-xs ${tab === "POR_CONVERTIR" || tab === "APARTADOS" ? "border-primary/30 bg-primary/10 text-primary" : statusClasses[status]}`}
            >
              {tabLabels[tab] ?? statusLabels[status]}
            </span>
            {quotation.sent && tab === "PENDIENTES" && (
              <span className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground">
                Enviada
              </span>
            )}
          </DialogTitle>
          <DialogDescription>
            {quotation.customerName} · {quotation.customerPhone}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          <div className="grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <p className="text-muted-foreground">Tipo de cobro</p>
              <p className="mt-1 font-medium">
                {quotation.paymentType === "ADELANTO"
                  ? `Con adelanto de ${money(quotation.suggestedDeposit)}`
                  : quotation.paymentType === "ABONOS"
                    ? `Anticipo (abonos)${quotation.suggestedDeposit ? ` · mínimo ${money(quotation.suggestedDeposit)}` : ""}`
                    : "Pago completo"}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">
                {layawayView ? "Plazo del apartado" : "Vigencia"}
              </p>
              <p className="mt-1 font-medium">
                {layawayView
                  ? layawayView.dueAt
                    ? `${status === "VENCIDA" ? "Venció el " : "Hasta "}${new Date(layawayView.dueAt).toLocaleDateString("es-PE", { dateStyle: "medium" })}`
                    : "Empieza con el primer abono"
                  : quotation.customerConfirmed && status !== "CONVERTIDA"
                    ? "Confirmada · ya no vence"
                    : new Date(quotation.expiresAt).toLocaleString("es-PE", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Cliente</p>
              <p className="mt-1 font-medium">
                {quotation.customerConfirmed
                  ? `Confirmó desde el link${quotation.confirmedAt ? ` el ${new Date(quotation.confirmedAt).toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" })}` : ""}`
                  : "Por confirmar"}
              </p>
            </div>
          </div>
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40">
                <tr>
                  <th className="p-3 text-left">Producto</th>
                  <th className="p-3 text-right">Cant.</th>
                  <th className="p-3 text-right">Precio</th>
                  <th className="p-3 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {quotation.lines.map((line, index) => (
                  <tr key={line.id || index} className="border-t">
                    <td className="p-3">
                      {quotationHttpUrl(line.imageUrl) && (
                        <img
                          src={quotationHttpUrl(line.imageUrl)!}
                          alt={line.name}
                          width={48}
                          height={48}
                          loading="lazy"
                          decoding="async"
                          className="mb-2 h-12 w-12 rounded-md object-cover"
                        />
                      )}
                      <p className="font-medium">{line.name}</p>
                      {line.kind === "COMBO" ? (
                        <ul className="text-xs text-muted-foreground">
                          {line.components?.map((component) => (
                            <li key={component.productVariantId}>
                              {component.quantity} × {component.name}
                              {component.variant ? ` · ${component.variant}` : ""}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          {[line.variant, line.sku].filter(Boolean).join(" · ")}
                        </p>
                      )}
                      {line.isManual && (
                        <p className="text-xs text-amber-700">Manual · sin control de stock</p>
                      )}
                      {lineHasStockIssue(line) && (
                        <p className="text-xs text-red-700">
                          Sin stock suficiente — quedan {line.stockAvailable ?? 0}
                        </p>
                      )}
                    </td>
                    <td className="p-3 text-right">{line.quantity}</td>
                    <td className="p-3 text-right">{money(line.unitPrice)}</td>
                    <td className="p-3 text-right font-medium">
                      {money(line.quantity * line.unitPrice)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {layawayView && status !== "CONVERTIDA" && (
            <div className="rounded-xl border p-4" data-testid="quotation-layaway">
              <p className="mb-2 text-sm font-semibold">Avance del apartado</p>
              <LayawayProgress layaway={layawayView} expired={status === "VENCIDA"} />
            </div>
          )}
          <Summary quotation={quotation} />
          <ReceiptBox quotation={quotation} />
          {quotation.internalNote && (
            <div className="rounded-xl bg-muted/40 p-3 text-sm">
              <p className="mb-1 font-medium">Nota interna</p>
              <p className="whitespace-pre-wrap">{quotation.internalNote}</p>
            </div>
          )}
          {quotation.payments?.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">
                {quotation.paymentType === "ABONOS"
                  ? "Historial de abonos"
                  : "Historial de adelantos"}
              </h3>
              {capsError && (
                <p role="alert" className="text-sm text-destructive">
                  {capsError}
                </p>
              )}
              {paymentCaps?.enabled && (
                <div className="space-y-2 rounded-lg border p-3 text-sm">
                  <p>
                    El anticipo vigente se vincula al Lead antes de convertir. Su aprobación y
                    comprobante conservan la misma identidad.
                  </p>
                  {paymentCaps.canReview && (
                    <>
                      <Label htmlFor="quote-reconcile-currency">Moneda del anticipo</Label>
                      <Input
                        id="quote-reconcile-currency"
                        maxLength={3}
                        value={reconcileCurrency}
                        placeholder="PEN, USD…"
                        onChange={(e) => setReconcileCurrency(e.target.value.toUpperCase())}
                      />
                      {activeQuotationPayment(quotation)?.status === "APROBADO" && (
                        <label className="flex gap-2">
                          <input
                            type="checkbox"
                            checked={ackApproved}
                            onChange={(e) => setAckApproved(e.target.checked)}
                          />
                          Confirmo la evidencia del pago aprobado registrada en la cotización
                        </label>
                      )}
                    </>
                  )}
                  {reconciledLeadId && (
                    <Link className="underline" href={commercialLeadHref(reconciledLeadId)}>
                      Gestionar el anticipo en el Lead
                    </Link>
                  )}
                </div>
              )}
              {quotation.payments.map((payment) => (
                <div
                  key={payment.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"
                >
                  <div>
                    <p className="text-sm font-semibold">
                      {money(payment.amount)} · {paymentLabels[payment.method]}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {paymentStatusLabels[payment.status]} ·{" "}
                      {new Date(payment.createdAt).toLocaleDateString("es-PE")}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {payment.proofUrl && (
                      <Button size="sm" variant="outline" asChild>
                        <a href={payment.proofUrl} target="_blank" rel="noopener noreferrer">
                          Comprobante
                          <ExternalLink className="ml-1 h-3 w-3" />
                        </a>
                      </Button>
                    )}
                    {paymentCaps?.enabled &&
                      paymentCaps.canReview &&
                      payment.id === activeQuotationPayment(quotation)?.id &&
                      status !== "CONVERTIDA" && (
                        <Button
                          size="sm"
                          disabled={
                            !!reviewing ||
                            !/^[A-Z]{3}$/.test(reconcileCurrency) ||
                            (payment.status === "APROBADO" && !ackApproved)
                          }
                          onClick={() => void reconcile(payment)}
                        >
                          Vincular anticipo al Lead
                        </Button>
                      )}
                    {paymentCaps &&
                      !paymentCaps.enabled &&
                      canReviewPayments &&
                      payment.status === "PENDIENTE" &&
                      status !== "CONVERTIDA" && (
                        <>
                          <Button
                            size="sm"
                            disabled={!!reviewing}
                            onClick={() => void review(payment.id, "APROBADO")}
                          >
                            Aprobar
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!!reviewing}
                            onClick={() => void review(payment.id, "RECHAZADO")}
                          >
                            Rechazar
                          </Button>
                        </>
                      )}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Historial y comentarios</h3>
            {(quotation.history ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin movimientos todavía.</p>
            ) : (
              <ol className="space-y-2 border-l pl-4">
                {[...(quotation.history ?? [])].reverse().map((entry, index) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: history is append-only; two entries can share the same timestamp
                  <li key={`${entry.at}-${index}`} className="text-sm">
                    <p className={entry.kind === "COMENTARIO" ? "italic" : ""}>{entry.text}</p>
                    <p className="text-xs text-muted-foreground">
                      {historyActor(entry)} ·{" "}
                      {new Date(entry.at).toLocaleString("es-PE", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </p>
                  </li>
                ))}
              </ol>
            )}
            {status !== "CONVERTIDA" && (
              <div className="flex gap-2">
                <Input
                  aria-label="Nuevo comentario"
                  placeholder="Agregar comentario…"
                  maxLength={500}
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void addComment();
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={commenting || !comment.trim()}
                  onClick={() => void addComment()}
                >
                  <Send className="mr-1 h-4 w-4" />
                  Comentar
                </Button>
              </div>
            )}
          </div>
          {status === "CONVERTIDA" && (
            <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-500/10">
              Venta creada:{" "}
              <Link className="font-bold underline" href="/ventas">
                {quotation.orderNumber || "Ver en Ventas"}
              </Link>
            </p>
          )}
        </div>
        <DialogFooter className="flex-wrap">
          <Button variant="outline" asChild>
            <a href={quotationPdfUrl(quotation)} target="_blank" rel="noopener noreferrer">
              <Download className="mr-2 h-4 w-4" />
              PDF
            </a>
          </Button>
          <Button variant="outline" onClick={onShare}>
            Enviar por WhatsApp
          </Button>
          {status !== "CONVERTIDA" && (
            <>
              {!(layawayView && (layawayView.remaining <= 0 || status === "VENCIDA")) && (
                <Button variant="outline" onClick={onPayment}>
                  {layawayView ? "Registrar abono" : "Registrar adelanto"}
                </Button>
              )}
              {status === "PREVENTA" && (
                <>
                  <Button variant="outline" onClick={onEdit}>
                    Editar
                  </Button>
                  <Button
                    className="bg-primary text-primary-foreground hover:bg-primary/90"
                    disabled={
                      !canConvert ||
                      layawayLocked ||
                      (!quotationHasUnlinkedLines(quotation) && quotationHasStockIssue(quotation))
                    }
                    title={
                      layawayLocked
                        ? "La venta se crea cuando Finanzas apruebe el total del apartado."
                        : undefined
                    }
                    onClick={onConvert}
                  >
                    Convertir a venta
                  </Button>
                </>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function QuotationConvertDialog({
  quotation,
  onClose,
  onSaved,
}: {
  quotation: Quotation;
  onClose: () => void;
  onSaved: (quotation: Quotation) => void;
}) {
  const savedAddress = quotation.address;
  const savedLocation = quotationLocation(savedAddress);
  const carriedPayments = (quotation.payments ?? []).filter(
    (payment) => payment.status !== "RECHAZADO",
  );
  const lastPayment = carriedPayments[carriedPayments.length - 1];
  const [fields, setFields] = useState({
    address: savedAddress?.address || "",
    ...savedLocation,
    reference: savedAddress?.reference || "",
    documentNumber: savedAddress?.documentNumber || "",
    zone: quotationSuggestedZone(savedLocation),
    clientType: "TRADICIONAL",
    // Precarga: la cotización se envió y se cerró por WhatsApp.
    salesChannel: "WHATSAPP",
    deliveryType:
      savedAddress?.address || !quotation.customerConfirmed ? "DOMICILIO" : "RETIRO_TIENDA",
    courier: "",
    paymentMethod: lastPayment
      ? lastPayment.method
      : quotation.paymentType === "ADELANTO"
        ? "CONTRAENTREGA"
        : "",
    // El flete cargado en la cotización pasa al despacho (se puede ajustar).
    shippingTotal: String(quotationShipping(quotation)),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const { auth } = useAuth();
  // Productos con IMEI/serie: se elige una unidad libre por cantidad antes de crear la venta.
  const [unitInventoryId, setUnitInventoryId] = useState("");
  const [unitLines, setUnitLines] = useState<CartItem[]>([]);
  const [unitsState, setUnitsState] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    const controller = new AbortController();
    setUnitsState("loading");
    getQuotationUnitRequirements(quotation.id, controller.signal)
      .then((result) => {
        setUnitInventoryId(result.inventoryId ?? "");
        setUnitLines(
          result.lines.map((line) => ({
            id: line.productVariantId,
            inventoryItemId: "",
            variantId: line.productVariantId,
            productName: line.name,
            sku: line.sku,
            quantity: line.quantity,
            price: 0,
            discount: 0,
            trackingMode: line.trackingMode,
            unitIds: [],
            units: [],
          })),
        );
        setUnitsState("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setUnitsState("error");
      });
    return () => controller.abort();
  }, [quotation.id]);
  const missingUnits = unitLines.filter((line) => (line.unitIds?.length ?? 0) !== line.quantity);
  const update = (key: keyof typeof fields, value: string) =>
    setFields((previous) => ({ ...previous, [key]: value }));
  const shipping = fields.deliveryType === "DOMICILIO" ? Number(fields.shippingTotal) || 0 : 0;
  const hasUnlinkedLines = quotationHasUnlinkedLines(quotation);
  const unlinkedLinesMessage =
    "Reemplaza las líneas manuales o sin vincular por productos del catálogo antes de crear la venta. Puedes editar la cotización y conservar sus pagos.";
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!fields.address.trim() || !isCompleteQuotationLocation(fields))
      return setError(
        "Completa dirección y distrito, seleccionando también departamento y provincia para despachar la venta.",
      );
    if (!fields.salesChannel)
      return setError("Selecciona el canal de venta acordado con el cliente.");
    if (!fields.paymentMethod)
      return setError("Selecciona la condición de cobro acordada con el cliente.");
    if (fields.documentNumber && !/^\d{8}$/.test(fields.documentNumber))
      return setError("El DNI debe tener 8 dígitos.");
    if (!Number.isFinite(Number(fields.shippingTotal)) || Number(fields.shippingTotal) < 0)
      return setError("Ingresa un costo de envío válido.");
    if (!hasUnlinkedLines && unitsState !== "ready")
      return setError("No se pudo revisar qué productos llevan IMEI o serie. Cierra y vuelve a abrir.");
    if (!hasUnlinkedLines && missingUnits.length)
      return setError(
        `${missingUnits[0].sku}: selecciona exactamente ${missingUnits[0].quantity} IMEI/series, uno por unidad.`,
      );
    setSaving(true);
    setError("");
    const payload: ConvertQuotationInput = {
      ...fields,
      // La venta hereda la moneda de la cotización (PEN).
      currency: "PEN",
      address: fields.address.trim(),
      district: fields.district.trim(),
      deliveryType: fields.deliveryType as "DOMICILIO" | "RETIRO_TIENDA",
      shippingTotal: shipping,
      salesRegion: quotationSalesRegion(fields),
      paymentMethod: fields.paymentMethod as
        | "CONTRAENTREGA"
        | "YAPE_QR"
        | "MERCADO_PAGO"
        | "TRANSFERENCIA",
      ...(unitLines.length
        ? {
            units: unitLines.map((line) => ({
              productVariantId: line.variantId,
              unitIds: line.unitIds ?? [],
            })),
          }
        : {}),
    };
    try {
      const saved = await convertQuotation(quotation.id, payload);
      toast.success(
        `Venta ${saved.orderNumber || ""} ${hasUnlinkedLines ? "recuperada" : "creada"}.`,
      );
      onSaved(saved);
    } catch (failure) {
      setError(errorMessage(failure, "No se pudo convertir la cotización."));
    } finally {
      setSaving(false);
    }
  }
  function textField(key: keyof typeof fields, label: string, required = false) {
    return (
      <div className="space-y-1.5">
        <Label htmlFor={`convert-${key}`}>
          {label}
          {required ? " *" : ""}
        </Label>
        <Input
          id={`convert-${key}`}
          value={fields[key]}
          maxLength={key === "documentNumber" ? 8 : undefined}
          onChange={(event) => update(key, event.target.value)}
        />
      </div>
    );
  }
  function selectField(key: keyof typeof fields, label: string, options: [string, string][]) {
    return (
      <div className="space-y-1.5">
        <Label htmlFor={`convert-${key}`}>{label}</Label>
        <select
          id={`convert-${key}`}
          className={fieldClass}
          value={fields[key]}
          onChange={(event) => update(key, event.target.value)}
        >
          {["salesChannel", "paymentMethod", "zone"].includes(key) ? (
            <option value="">Selecciona una opción</option>
          ) : null}
          {options.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
    );
  }
  const channels: [string, string][] = [
    ["WHATSAPP", "WhatsApp"],
    ["TIKTOK", "TikTok"],
    ["SHOPIFY", "Shopify"],
    ["INSTAGRAM", "Instagram"],
    ["FACEBOOK", "Facebook"],
    ["WEB", "Web"],
    ["TIENDA_FISICA", "Tienda física"],
    ["MARKETPLACE", "Marketplace"],
    ["MERCADOLIBRE", "Mercado Libre"],
    ["OTRO", "Otro"],
  ];
  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-2xl sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Convertir cotización en venta</DialogTitle>
          <DialogDescription>
            {quotation.number} · Completa los datos de entrega y pago para crear la orden en Ventas.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="space-y-5">
          <div className="rounded-xl border bg-muted/30 p-4 text-sm">
            <strong>{quotation.customerName}</strong> · {quotation.customerPhone}
            <p className="mt-1 text-muted-foreground">
              {quotation.lines.map((line) => `${line.quantity} × ${line.name}`).join(" · ")}
            </p>
          </div>
          {hasUnlinkedLines && (
            <div
              role="alert"
              className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300"
            >
              <p>{unlinkedLinesMessage}</p>
              <p className="mt-2">
                Si una conversión anterior se interrumpió, puedes recuperar su venta existente. Esta
                acción sólo recupera una venta ya registrada.
              </p>
            </div>
          )}
          <div className="grid gap-6 sm:grid-cols-2">
            <div className="space-y-4">
              <p className="rounded-lg bg-muted/40 px-3 py-2 text-sm">
                Moneda: <strong>PEN</strong>, la misma de la cotización
              </p>
              {textField("address", "Dirección de entrega", true)}
              <QuotationLocationFields
                idPrefix="convert"
                value={fields}
                labelSuffix=" *"
                className={`${fieldClass} mt-1.5 min-w-0`}
                disabled={saving}
                onChange={(location) =>
                  setFields((previous) => ({
                    ...previous,
                    ...location,
                    zone: quotationSuggestedZone(location),
                  }))
                }
              />
              {selectField(
                "zone",
                "Zona",
                ["LIMA_NORTE", "LIMA_SUR", "LIMA_ESTE", "LIMA_CENTRO", "PROVINCIAS"].map(
                  (value) => [value, value.replaceAll("_", " ")],
                ),
              )}
              {textField("reference", "Referencia (opcional)")}
              {textField("documentNumber", "DNI (opcional)")}
            </div>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {selectField("clientType", "Tipo de cliente", [
                  ["TRADICIONAL", "Tradicional"],
                  ["RECURRENTE", "Recurrente"],
                  ["MAYORISTA", "Mayorista"],
                ])}
                {selectField("salesChannel", "Canal de venta", channels)}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="convert-closingChannel">Canal de cierre</Label>
                  <Input
                    id="convert-closingChannel"
                    value={QUOTATION_CLOSING_CHANNEL_LABEL}
                    readOnly
                    disabled
                  />
                </div>
                {selectField("paymentMethod", "Tipo de pago", [
                  ["CONTRAENTREGA", "Contraentrega"],
                  ["YAPE_QR", "Yape QR"],
                  ["MERCADO_PAGO", "Mercado Pago"],
                  ["TRANSFERENCIA", "Transferencia"],
                ])}
              </div>
              {selectField("deliveryType", "Tipo de entrega", [
                ["DOMICILIO", "Envío a domicilio"],
                ["RETIRO_TIENDA", "Retiro en tienda negocio"],
              ])}
              {fields.deliveryType === "DOMICILIO" && (
                <>
                  {textField("courier", "Courier (opcional)")}
                  <div className="space-y-1.5">
                    <Label htmlFor="convert-shipping">Costo de envío (S/)</Label>
                    <Input
                      id="convert-shipping"
                      type="number"
                      min="0"
                      step="0.01"
                      value={fields.shippingTotal}
                      onChange={(event) => update("shippingTotal", event.target.value)}
                    />
                  </div>
                </>
              )}
              <ReceiptBox quotation={quotation} />
              <Summary quotation={quotation} shipping={shipping} conversion />
              {carriedPayments.length > 0 && (
                <div className="space-y-1 rounded-xl border p-3 text-xs">
                  <p className="font-medium">Pagos que pasan a la venta</p>
                  {carriedPayments.map((payment) => (
                    <p key={payment.id} className="flex justify-between gap-2">
                      <span>
                        {money(payment.amount)} · {paymentLabels[payment.method]}
                      </span>
                      <span
                        className={
                          payment.status === "APROBADO" ? "text-emerald-700" : "text-amber-700"
                        }
                      >
                        {payment.status === "APROBADO" ? "Adelanto pagado" : "Pendiente de validar"}
                      </span>
                    </p>
                  ))}
                </div>
              )}
              {(quotation.history?.length ?? 0) > 0 && (
                <p className="text-xs text-muted-foreground">
                  El historial y los comentarios de la cotización se copian a la venta.
                </p>
              )}
            </div>
          </div>
          {!hasUnlinkedLines && unitsState === "error" && (
            <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
              No se pudo revisar qué productos llevan IMEI o serie. Cierra y vuelve a abrir.
            </p>
          )}
          {!hasUnlinkedLines && unitsState === "ready" && unitLines.length > 0 && (
            <div className="rounded-xl border p-4">
              <SaleUnitSelection
                companyId={auth?.company?.id ?? quotation.storeId}
                inventoryId={unitInventoryId}
                cart={unitLines}
                disabled={saving}
                onChange={(lineId, units) =>
                  setUnitLines((lines) =>
                    lines.map((line) =>
                      line.id === lineId
                        ? { ...line, units, unitIds: units.map((unit) => unit.id) }
                        : line,
                    ),
                  )
                }
              />
            </div>
          )}
          {error && (
            <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={
                saving ||
                (!hasUnlinkedLines &&
                  (quotationHasStockIssue(quotation) ||
                    unitsState !== "ready" ||
                    missingUnits.length > 0))
              }
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {hasUnlinkedLines
                ? saving
                  ? "Recuperando venta…"
                  : "Recuperar venta existente"
                : saving
                  ? "Creando venta…"
                  : "Confirmar y crear venta"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

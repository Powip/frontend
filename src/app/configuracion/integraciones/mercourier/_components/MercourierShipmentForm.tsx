"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  createMercourierShipment,
  toMercourierUiError,
  validateMercourierShipment,
  type MercourierCatalog,
  type MercourierPaymentMode,
  type MercourierShipmentData,
  type MercourierShipmentInput,
  type MercourierUiError,
} from "@/services/mercourierService";
import { isPastDeliveryDate, limaDay, PAST_DELIVERY_DATE } from "@/components/mercourier/mercourierGuide";
import { Card, CardTitle, CostLines, deliveryDateHint, ErrorNotice, FieldError, FieldSelect, formatDay, formatSoles, PAYMENT_MODE_LABELS } from "./mercourierUi";

interface Props {
  catalog: MercourierCatalog;
  /** Se llama cuando MERCourier devuelve la guía del pedido nuevo. */
  onCreated: (shipment: MercourierShipmentData) => void;
}

interface FormState {
  recipientName: string;
  recipientPhone: string;
  recipientAddress: string;
  recipientDistrict: string;
  recipientReference: string;
  serviceType: string;
  pickupBranchId: string;
  paymentMode: MercourierPaymentMode;
  operationAmount: string;
  externalReference: string;
  packageNotes: string;
  /** `AAAA-MM-DD`; vacío = la programa MERCourier. */
  scheduledDeliveryDate: string;
}

const PAYMENT_MODES: MercourierPaymentMode[] = ["NO_COBRAR", "EFECTIVO", "YAPE_PLIN", "POS"];

const newKey = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const toInput = (form: FormState): MercourierShipmentInput => {
  const input: MercourierShipmentInput = {
    recipientName: form.recipientName.trim(),
    recipientPhone: form.recipientPhone.trim(),
    recipientAddress: form.recipientAddress.trim(),
    recipientDistrict: form.recipientDistrict,
    paymentMode: form.paymentMode,
    serviceType: form.serviceType,
  };
  if (form.paymentMode !== "NO_COBRAR") input.operationAmount = Number(form.operationAmount);
  if (form.externalReference.trim()) input.externalReference = form.externalReference.trim();
  if (form.recipientReference.trim()) input.recipientReference = form.recipientReference.trim();
  if (form.packageNotes.trim()) input.packageNotes = form.packageNotes.trim();
  if (form.pickupBranchId) input.pickupBranchId = Number(form.pickupBranchId);
  if (form.scheduledDeliveryDate) input.scheduledDeliveryDate = form.scheduledDeliveryDate;
  return input;
};

/**
 * Registra un pedido en dos pasos: «Revisar pedido» lo valida en MERCourier sin crearlo y muestra el costo;
 * «Registrar pedido» lo crea. Un doble clic o un reintento no crea dos guías (misma llave de registro).
 */
export function MercourierShipmentForm({ catalog, onCreated }: Props) {
  const emptyForm = (): FormState => ({
    recipientName: "",
    recipientPhone: "",
    recipientAddress: "",
    recipientDistrict: "",
    recipientReference: "",
    serviceType: catalog.services[0]?.value ?? "normal",
    pickupBranchId: catalog.branches.length === 1 ? String(catalog.branches[0].id) : "",
    paymentMode: "NO_COBRAR",
    operationAmount: "",
    externalReference: "",
    packageNotes: "",
    scheduledDeliveryDate: "",
  });

  const [form, setForm] = useState<FormState>(emptyForm);
  const [review, setReview] = useState<MercourierShipmentData | null>(null);
  const [busy, setBusy] = useState<"review" | "create" | null>(null);
  const [error, setError] = useState<MercourierUiError | null>(null);
  const [created, setCreated] = useState<{ shipment: MercourierShipmentData; replayed: boolean } | null>(null);
  // La llave vive mientras el pedido revisado no cambie: reintentar con ella no duplica la guía.
  const idempotencyKey = useRef<string>(newKey());

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setReview(null);
    setError(null);
    idempotencyKey.current = newKey();
  };

  const charges = form.paymentMode !== "NO_COBRAR";
  const amountOk = !charges || (Number(form.operationAmount) > 0 && Number.isFinite(Number(form.operationAmount)));
  const pastDate = isPastDeliveryDate(form.scheduledDeliveryDate);
  const complete =
    !pastDate &&
    !!form.recipientName.trim() &&
    !!form.recipientPhone.trim() &&
    !!form.recipientAddress.trim() &&
    !!form.recipientDistrict &&
    amountOk;

  const handleReview = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!complete || busy) return;
    setBusy("review");
    setError(null);
    setCreated(null);
    try {
      setReview((await validateMercourierShipment(toInput(form))).shipment);
    } catch (err) {
      setError(toMercourierUiError(err, "No se pudo revisar el pedido. Vuelve a intentar."));
    } finally {
      setBusy(null);
    }
  };

  const handleCreate = async () => {
    if (!review || busy) return;
    setBusy("create");
    setError(null);
    try {
      const result = await createMercourierShipment(toInput(form), idempotencyKey.current);
      setCreated({ shipment: result.shipment, replayed: result.replayed });
      onCreated(result.shipment);
      setForm(emptyForm());
      setReview(null);
      idempotencyKey.current = newKey();
    } catch (err) {
      setError(toMercourierUiError(err, "No se pudo registrar el pedido. Vuelve a intentar."));
    } finally {
      setBusy(null);
    }
  };

  const fieldErrors = error?.fields ?? {};
  const payment = review?.payment;

  return (
    <Card>
      <CardTitle
        title="Registrar un pedido"
        hint="Primero revisamos el pedido con MERCourier. Si todo está bien, lo registras y te damos la guía."
      />

      {created && (
        <div
          className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
          data-testid="merc-created"
        >
          {created.replayed ? "Este pedido ya estaba registrado. Su guía es " : "Pedido registrado. Guía "}
          <b>{created.shipment.tracking_code}</b>.
        </div>
      )}

      <form onSubmit={handleReview} className="grid gap-4 md:grid-cols-2">
        <div>
          <Label htmlFor="merc-name" className="mb-2 block">Nombre de quien recibe</Label>
          <Input id="merc-name" value={form.recipientName} maxLength={150} onChange={(e) => set("recipientName", e.target.value)} aria-invalid={!!fieldErrors.recipient_name} />
          <FieldError messages={fieldErrors.recipient_name} />
        </div>
        <div>
          <Label htmlFor="merc-phone" className="mb-2 block">Celular</Label>
          <Input id="merc-phone" inputMode="tel" value={form.recipientPhone} maxLength={40} onChange={(e) => set("recipientPhone", e.target.value)} aria-invalid={!!fieldErrors.recipient_phone} />
          <FieldError messages={fieldErrors.recipient_phone} />
        </div>
        <div className="md:col-span-2">
          <Label htmlFor="merc-address" className="mb-2 block">Dirección de entrega</Label>
          <Input id="merc-address" value={form.recipientAddress} maxLength={300} onChange={(e) => set("recipientAddress", e.target.value)} aria-invalid={!!fieldErrors.recipient_address} />
          <FieldError messages={fieldErrors.recipient_address} />
        </div>
        <div>
          <Label htmlFor="merc-district" className="mb-2 block">Distrito</Label>
          <FieldSelect id="merc-district" value={form.recipientDistrict} onChange={(e) => set("recipientDistrict", e.target.value)} aria-invalid={!!fieldErrors.recipient_district}>
            <option value="">Elige un distrito</option>
            {catalog.districts.map((district) => (
              <option key={district.name} value={district.name}>{district.name}</option>
            ))}
          </FieldSelect>
          <FieldError messages={fieldErrors.recipient_district} />
        </div>
        <div>
          <Label htmlFor="merc-reference" className="mb-2 block">Referencia de la dirección (opcional)</Label>
          <Input id="merc-reference" value={form.recipientReference} maxLength={300} onChange={(e) => set("recipientReference", e.target.value)} />
        </div>
        <div>
          <Label htmlFor="merc-service" className="mb-2 block">Tipo de servicio</Label>
          <FieldSelect id="merc-service" value={form.serviceType} onChange={(e) => set("serviceType", e.target.value)} aria-invalid={!!fieldErrors.service_type}>
            {catalog.services.map((service) => (
              <option key={service.value} value={service.value}>{service.label}</option>
            ))}
          </FieldSelect>
          <FieldError messages={fieldErrors.service_type} />
        </div>
        {catalog.branches.length > 0 && (
          <div>
            <Label htmlFor="merc-branch" className="mb-2 block">Sede donde recogen el paquete</Label>
            <FieldSelect id="merc-branch" value={form.pickupBranchId} onChange={(e) => set("pickupBranchId", e.target.value)} aria-invalid={!!fieldErrors.pickup_branch_id}>
              <option value="">La que MERCourier tenga por defecto</option>
              {catalog.branches.map((branch) => (
                <option key={branch.id} value={branch.id}>{branch.name}</option>
              ))}
            </FieldSelect>
            <FieldError messages={fieldErrors.pickup_branch_id} />
          </div>
        )}
        <div>
          <Label htmlFor="merc-payment" className="mb-2 block">¿Se cobra al entregar?</Label>
          <FieldSelect id="merc-payment" value={form.paymentMode} onChange={(e) => set("paymentMode", e.target.value as MercourierPaymentMode)} aria-invalid={!!fieldErrors.registered_payment_mode}>
            {PAYMENT_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {mode === "NO_COBRAR" ? "No, ya está pagado" : `Sí, con ${PAYMENT_MODE_LABELS[mode].toLowerCase()}`}
              </option>
            ))}
          </FieldSelect>
          <FieldError messages={fieldErrors.registered_payment_mode} />
        </div>
        {charges && (
          <div>
            <Label htmlFor="merc-amount" className="mb-2 block">Monto a cobrar (S/)</Label>
            <Input id="merc-amount" type="number" min="0.01" step="0.01" inputMode="decimal" value={form.operationAmount} onChange={(e) => set("operationAmount", e.target.value)} aria-invalid={!!fieldErrors.operation_amount} />
            <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">Es el total que paga el cliente: producto más envío.</p>
            <FieldError messages={fieldErrors.operation_amount} />
          </div>
        )}
        <div>
          <Label htmlFor="merc-external" className="mb-2 block">Número de pedido en tu tienda (opcional)</Label>
          <Input id="merc-external" value={form.externalReference} maxLength={100} onChange={(e) => set("externalReference", e.target.value)} aria-invalid={!!fieldErrors.external_reference} />
          <FieldError messages={fieldErrors.external_reference} />
        </div>
        <div className="md:col-span-2">
          <Label htmlFor="merc-date" className="mb-2 block">Fecha de entrega (opcional)</Label>
          <Input id="merc-date" type="date" className="md:max-w-xs" min={limaDay(new Date())} value={form.scheduledDeliveryDate} onChange={(e) => set("scheduledDeliveryDate", e.target.value)} aria-invalid={pastDate || !!fieldErrors.scheduled_delivery_date} />
          <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">{deliveryDateHint(catalog.nextServiceDate)}</p>
          <FieldError messages={pastDate ? [PAST_DELIVERY_DATE] : fieldErrors.scheduled_delivery_date} />
        </div>
        <div className="md:col-span-2">
          <Label htmlFor="merc-notes" className="mb-2 block">Indicaciones para el repartidor (opcional)</Label>
          <Textarea id="merc-notes" value={form.packageNotes} maxLength={500} onChange={(e) => set("packageNotes", e.target.value)} />
        </div>

        <div className="space-y-3 md:col-span-2">
          <ErrorNotice error={error} />
          {error?.existingTrackingCode && (
            <p className="text-sm text-gray-600 dark:text-slate-300">
              Ese número de pedido ya tiene la guía <b>{error.existingTrackingCode}</b>.
            </p>
          )}

          {review && (
            <div className="rounded-lg bg-primary/5 px-4 py-3 text-sm dark:bg-primary/15" data-testid="merc-review">
              <p className="font-semibold text-primary">El pedido está correcto. Aún no se registró.</p>
              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 md:grid-cols-4">
                <dt className="text-gray-500 dark:text-slate-400">Servicio</dt>
                <dd>{review.service_label ?? form.serviceType}</dd>
                <dt className="text-gray-500 dark:text-slate-400">Fecha de entrega</dt>
                <dd>{formatDay(review.scheduled_date)}</dd>
                <dt className="text-gray-500 dark:text-slate-400">Cobro al entregar</dt>
                <dd>{charges ? formatSoles(payment?.operation_amount ?? form.operationAmount) : "No se cobra"}</dd>
                <CostLines payment={payment} />
              </dl>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            {review ? (
              <>
                <Button type="button" onClick={handleCreate} disabled={busy !== null}>
                  {busy === "create" ? "Registrando…" : "Registrar pedido"}
                </Button>
                <Button type="button" variant="outline" onClick={() => setReview(null)} disabled={busy !== null}>
                  Cambiar datos
                </Button>
              </>
            ) : (
              <Button type="submit" disabled={!complete || busy !== null}>
                {busy === "review" ? "Revisando…" : "Revisar pedido"}
              </Button>
            )}
          </div>
        </div>
      </form>
    </Card>
  );
}

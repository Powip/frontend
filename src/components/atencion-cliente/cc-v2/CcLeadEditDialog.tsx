"use client";

import { type ReactNode, useState } from "react";
import Link from "next/link";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { OrderHeader } from "@/interfaces/IOrder";
import { updateDatosClienteCC } from "@/services/atencionClienteService";
import { isJunkDni } from "@/utils/junk-document.util";
import type { OrderReceipt } from "@/utils/orderReceipt";
import { channelLabel } from "@/utils/saleLabels";
import { isJunkLocationValue } from "./ccDeliveryData";
import { orderMethodLabel } from "@/utils/paymentMethodLabel";

/** Nombres del DTO de ms-ventas: `city` es el departamento y `province` es la provincia. */
type FieldKey =
  | "phoneNumber"
  | "dniCliente"
  | "city"
  | "province"
  | "district"
  | "address"
  | "referenciaEntrega";

const FIELDS: { key: FieldKey; label: string; span: string }[] = [
  { key: "phoneNumber", label: "Teléfono", span: "col-span-3" },
  { key: "dniCliente", label: "DNI", span: "col-span-3" },
  { key: "city", label: "Departamento", span: "col-span-2" },
  { key: "province", label: "Provincia", span: "col-span-2" },
  { key: "district", label: "Distrito", span: "col-span-2" },
  { key: "address", label: "Dirección", span: "col-span-6" },
  { key: "referenciaEntrega", label: "Referencia", span: "col-span-6" },
];

function savedValues(order: OrderHeader): Record<FieldKey, string> {
  const delivery = order.deliverySnapshot;
  const customer = order.customer;
  return {
    phoneNumber: customer?.phoneNumber ?? "",
    dniCliente: order.dniCliente ?? customer?.documentNumber ?? "",
    city: (delivery ? delivery.department : customer?.city) ?? "",
    province: (delivery ? delivery.province : customer?.province) ?? "",
    district: (delivery ? delivery.district : customer?.district) ?? "",
    address: (delivery ? delivery.address : customer?.address) ?? "",
    referenciaEntrega: order.referenciaEntrega ?? customer?.reference ?? "",
  };
}

function fieldError(key: FieldKey, value: string): string | null {
  if (key === "referenciaEntrega") return null;
  if (key === "dniCliente")
    return /^\d{8}$/.test(value) && !isJunkDni(value) ? null : "Ingresa 8 dígitos.";
  if (key === "phoneNumber") return value ? null : "Ingresa un teléfono.";
  return isJunkLocationValue(value) ? "Ingresa un dato real." : null;
}

interface Props {
  onClose: () => void;
  orderId: string;
  /** null mientras el pedido se recarga. */
  order: OrderHeader | null;
  detail: OrderReceipt | null;
  canEditData: boolean;
  /** Los productos se siguen editando en la pantalla del pedido. */
  canEditProducts: boolean;
  money: (value: number) => string;
  onSaved: () => void;
  onUploadProof: () => void;
  /** Confirmación de la compra. `dirty`: hay datos sin guardar. */
  confirmation: (dirty: boolean) => ReactNode;
}

/** Edición de un Lead dentro de Gestión CC: datos, productos, comprobante y confirmación. */
export function CcLeadEditDialog({
  onClose,
  orderId,
  order,
  detail,
  canEditData,
  canEditProducts,
  money,
  onSaved,
  onUploadProof,
  confirmation,
}: Props) {
  // Solo lo que el usuario cambió: sobrevive a las recargas del pedido (p. ej. al subir el comprobante).
  const [edits, setEdits] = useState<Partial<Record<FieldKey, string>>>({});
  const [saving, setSaving] = useState(false);

  const ready = order?.id === orderId && detail?.orderId === orderId;
  const saved = ready ? savedValues(order) : null;
  const changed: [FieldKey, string][] = saved
    ? FIELDS.flatMap(({ key }) => {
        const value = edits[key]?.trim();
        return value === undefined || value === saved[key].trim() ? [] : [[key, value]];
      })
    : [];
  // El DNI puede estar en la ficha del cliente y faltar en el pedido: «Guardar datos» lo copia.
  const customerDni =
    saved && canEditData && !order?.dniCliente && edits.dniCliente === undefined
      ? fieldError("dniCliente", saved.dniCliente)
        ? null
        : saved.dniCliente
      : null;
  const pending: [FieldKey, string][] = customerDni
    ? [["dniCliente", customerDni], ...changed]
    : changed;
  const errors = new Map(changed.map(([key, value]) => [key, fieldError(key, value)]));
  const invalid = [...errors.values()].some(Boolean);

  async function save() {
    if (!pending.length || invalid || saving) return;
    setSaving(true);
    try {
      await updateDatosClienteCC(orderId, Object.fromEntries(pending));
      toast.success("Datos actualizados");
      setEdits({});
      onSaved();
    } catch {
      toast.error("No se pudieron guardar los datos. Inténtalo de nuevo.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(value) => !value && onClose()}>
      <DialogContent
        className="sm:max-w-5xl w-[95vw] max-h-[95vh] gap-3 overflow-y-auto p-4"
        // Sin esto, el teléfono abre enfocado y seleccionado: una tecla lo borraría.
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Editar Lead{ready ? ` · ${order.orderNumber}` : ""}</DialogTitle>
          <DialogDescription>
            Revisa los datos, sube el comprobante y confirma la compra aquí.
          </DialogDescription>
        </DialogHeader>
        {!ready || !saved ? (
          <p role="status">Cargando…</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 text-sm">
            <form
              aria-label="Cliente y entrega"
              className="space-y-2 self-start rounded-lg border p-3"
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <h3 className="font-semibold">Cliente y entrega</h3>
              <p>
                <span className="text-muted-foreground">Nombre: </span>
                <span className="font-medium">{detail.customer.fullName || "-"}</span>
              </p>
              <div className="grid grid-cols-6 gap-2">
                {FIELDS.map(({ key, label, span }) => {
                  const error = errors.get(key);
                  return (
                    <div key={key} className={span}>
                      <label htmlFor={`lead-${key}`} className="block text-muted-foreground">
                        {label}
                      </label>
                      <Input
                        id={`lead-${key}`}
                        className="h-8"
                        aria-invalid={Boolean(error)}
                        value={edits[key] ?? saved[key]}
                        disabled={!canEditData || saving}
                        maxLength={key === "dniCliente" ? 8 : undefined}
                        onChange={(event) =>
                          setEdits((current) => ({ ...current, [key]: event.target.value }))
                        }
                      />
                      {error ? <span className="block text-xs text-destructive">{error}</span> : null}
                      {key === "dniCliente" && customerDni ? (
                        <span className="block text-xs text-muted-foreground">
                          De la ficha del cliente. Guarda para ponerlo en el pedido.
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                <dt className="text-muted-foreground">Método de envío</dt>
                <dd>{order.courier || order.deliveryType?.replaceAll("_", " ") || "-"}</dd>
                <dt className="text-muted-foreground">Agencia de recojo</dt>
                <dd>{order.deliverySnapshot?.agency || "-"}</dd>
                <dt className="text-muted-foreground">Canal de venta</dt>
                <dd>{channelLabel(detail.salesChannel)}</dd>
                <dt className="text-muted-foreground">Canal de cierre</dt>
                <dd>{channelLabel(detail.closingChannel)}</dd>
                <dt className="text-muted-foreground">Vendedor</dt>
                <dd>{order.sellerName || "-"}</dd>
              </dl>
              {detail.customerNotes || detail.notes ? (
                <p className="whitespace-pre-wrap">
                  <span className="text-muted-foreground">Comentarios: </span>
                  {detail.customerNotes || detail.notes}
                </p>
              ) : null}
              <Button type="submit" size="sm" disabled={!pending.length || invalid || saving}>
                {saving ? "Guardando…" : "Guardar datos"}
              </Button>
            </form>

            <div className="space-y-3">
              <section aria-label="Productos y montos" className="space-y-2 rounded-lg border p-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold">Productos</h3>
                  {canEditProducts ? (
                    <Button asChild variant="link" size="sm" className="h-auto p-0">
                      <Link href={`/registrar-venta?orderId=${encodeURIComponent(orderId)}`}>
                        Editar productos
                      </Link>
                    </Button>
                  ) : null}
                </div>
                <ul className="divide-y">
                  {detail.items.map((item, index) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: lista de solo lectura, sin id por línea
                    <li key={`${item.sku}-${index}`} className="flex justify-between gap-3 py-1.5">
                      <span>
                        {item.quantity} × {item.productName}
                        {Object.values(item.attributes ?? {}).length ? (
                          <span className="text-muted-foreground">
                            {" "}
                            ({Object.values(item.attributes ?? {}).join(" / ")})
                          </span>
                        ) : null}
                        <span className="block text-xs text-muted-foreground">
                          {money(item.unitPrice)} c/u
                          {item.discountAmount ? ` · Descuento ${money(item.discountAmount)}` : ""}
                        </span>
                      </span>
                      <span className="whitespace-nowrap font-medium">{money(item.subtotal)}</span>
                    </li>
                  ))}
                </ul>
                <dl className="grid grid-cols-[1fr_auto] gap-y-0.5 border-t pt-2">
                  <dt>Productos</dt>
                  <dd className="text-right">{money(detail.totals.productsTotal)}</dd>
                  {detail.totals.discountTotal ? (
                    <>
                      <dt>Descuentos</dt>
                      <dd className="text-right">-{money(detail.totals.discountTotal)}</dd>
                    </>
                  ) : null}
                  {detail.totals.taxTotal ? (
                    <>
                      <dt>Impuestos</dt>
                      <dd className="text-right">{money(detail.totals.taxTotal)}</dd>
                    </>
                  ) : null}
                  <dt>Envío</dt>
                  <dd className="text-right">{money(detail.totals.shippingTotal)}</dd>
                  <dt className="font-bold">Total</dt>
                  <dd className="text-right font-bold">{money(detail.totals.grandTotal)}</dd>
                  <dt>Adelanto aprobado</dt>
                  <dd className="text-right">{money(detail.totals.totalPaid)}</dd>
                  <dt className="font-bold">Por cobrar</dt>
                  <dd className="text-right font-bold">{money(detail.totals.pendingAmount)}</dd>
                </dl>
              </section>

              <section aria-label="Comprobante de pago" className="space-y-2 rounded-lg border p-3">
                <h3 className="font-semibold">Comprobante de pago</h3>
                {order.payments?.length ? (
                  <ul className="space-y-1">
                    {order.payments.map((payment) => (
                      <li key={payment.id} className="flex flex-wrap justify-between gap-2">
                        <span>
                          {money(Number(payment.amount))} · {orderMethodLabel(payment.paymentMethod)} ·{" "}
                          {payment.status === "PAID"
                            ? "Aprobado"
                            : payment.status === "PENDING"
                              ? "Pendiente de aprobación"
                              : "Rechazado"}
                        </span>
                        {payment.paymentProofUrl ? (
                          <a
                            href={payment.paymentProofUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline"
                          >
                            Ver comprobante
                          </a>
                        ) : (
                          <span className="text-muted-foreground">Sin comprobante</span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted-foreground">Todavía no hay pagos registrados.</p>
                )}
                <Button type="button" variant="outline" size="sm" onClick={onUploadProof}>
                  <Upload className="h-4 w-4" />
                  Subir comprobante de pago
                </Button>
              </section>

              {confirmation(changed.length > 0)}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

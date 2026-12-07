"use client";

import { useQuery } from "@tanstack/react-query";
import { ImageIcon, Loader2 } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DELIVERY_FAILURE_REASON_LABEL,
  DELIVERY_LINK_ORDER_STATUS,
  type DeliveryLinkSummary,
  getDeliveryLink,
  paymentMethodTag,
} from "@/services/deliveryLinksService";
import { DELIVERY_REVIEW_STATUS } from "@/services/deliveryReviewService";
import { DELIVERY_POLL_OPTIONS } from "./delivery-polling";
import { FailedOrderActions, RenewedLinkCard, type RenewedDeliveryLink } from "./FailedOrderActions";

interface DeliveryLinkOrdersDialogProps {
  link: DeliveryLinkSummary | null;
  onClose: () => void;
}

const dateTime = (value: string) =>
  new Date(value).toLocaleString("es-PE", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

const money = (value: number) => `S/ ${value.toFixed(2)}`;

/**
 * Qué falta cobrar del pedido. Entrega validada (B): lo que el repartidor ya declaró (efectivo o voucher) y la tienda
 * aún no valida no es «nada por cobrar»: se muestra aparte para que la tienda y el portal digan lo mismo.
 */
export function orderCollectionText(order: { missing?: number; pendingDriver?: number }): string {
  const missing = order.missing ?? 0;
  const pendingDriver = order.pendingDriver ?? 0;
  const parts: string[] = [];
  if (missing > 0) parts.push(`Falta cobrar ${money(missing)}`);
  if (pendingDriver > 0)
    parts.push(`${money(pendingDriver)} cobrado por el repartidor · por validar`);
  return parts.length ? parts.join(" · ") : "Nada por cobrar";
}

/** Pedidos del link (parte 2): qué entregó y qué no, con el motivo, la nota y las fotos que dejó el repartidor. */
export function DeliveryLinkOrdersDialog({ link, onClose }: DeliveryLinkOrdersDialogProps) {
  const query = useQuery({
    queryKey: ["delivery-link-detail", link?.id],
    queryFn: () => getDeliveryLink(link!.id),
    enabled: Boolean(link),
    retry: false,
    ...DELIVERY_POLL_OPTIONS,
  });
  const orders = query.data?.orders ?? [];
  const liveLink = query.data?.link;
  // Entrega validada (A): links nuevos creados en este modal. Se muestran arriba de la lista porque, al recargar, el
  // pedido movido ya no viene en los pedidos de este link (el detalle omite los reasignados) y su fila desaparece.
  type Renewed = RenewedDeliveryLink & { orderId: string; orderNumber: string };
  const [renewed, setRenewed] = useState<{ linkId?: string; items: Renewed[] }>({ items: [] });
  const renewedItems = renewed.linkId === link?.id ? renewed.items : [];
  const renewedFor = (orderId: string) => renewedItems.some((item) => item.orderId === orderId);
  const rememberRenewed = (orderId: string, orderNumber: string) => (result: RenewedDeliveryLink) =>
    setRenewed((current) => ({
      linkId: link?.id,
      items: [
        ...(current.linkId === link?.id ? current.items : []).filter((item) => item.orderId !== orderId),
        { ...result, orderId, orderNumber },
      ],
    }));

  return (
    <Dialog open={Boolean(link)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading">
            Pedidos de {link?.driverName} · {link?.label}
          </DialogTitle>
          <DialogDescription>
            Un pedido no entregado sigue en la ruta del repartidor hasta que lo reasignes a otro
            link o lo devuelvas a preparado.
          </DialogDescription>
        </DialogHeader>

        {renewedItems.length > 0 && (
          <div className="space-y-2" data-testid="delivery-link-renewed-list">
            {renewedItems.map((item) => (
              <RenewedLinkCard key={item.orderId} renewed={item} orderNumber={item.orderNumber} />
            ))}
          </div>
        )}

        {query.isPending ? (
          <div className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Cargando pedidos…
          </div>
        ) : query.isError && !query.data ? (
          <div className="space-y-3 p-8 text-center text-sm">
            <p>No se pudieron cargar los pedidos del link.</p>
            <Button variant="outline" size="sm" onClick={() => query.refetch()}>
              Reintentar
            </Button>
          </div>
        ) : orders.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">
            Este link no tiene pedidos.
          </p>
        ) : (
          <ul className="max-h-[60vh] divide-y overflow-y-auto rounded-xl border">
            {orders.map((order) => {
              const state = DELIVERY_LINK_ORDER_STATUS[order.status] ?? {
                label: order.status,
                badge: "info" as const,
              };
              const methodTag = paymentMethodTag(order.payment);
              const deliveryPhoto = order.photos?.find((photo) => photo.type === "DELIVERY");
              return (
                <li key={order.orderId} className="space-y-2 p-4" data-testid="delivery-link-order">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">{order.orderNumber}</p>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={state.badge}>{state.label}</Badge>
                      {methodTag && (
                        <Badge
                          variant="default"
                          className="uppercase"
                          data-testid="delivery-link-method-tag"
                        >
                          {methodTag}
                        </Badge>
                      )}
                    </div>
                  </div>
                  {order.customerName && (
                    <div className="space-y-0.5 text-sm" data-testid="delivery-link-order-info">
                      <p className="font-medium">{order.customerName}</p>
                      {order.address && <p className="text-muted-foreground">{order.address}</p>}
                      {order.dni && (
                        <p className="text-xs text-muted-foreground">DNI {order.dni}</p>
                      )}
                      {order.grandTotal !== undefined && (
                        <p className="text-xs text-muted-foreground">
                          Total {money(order.grandTotal)}
                          {(order.advance ?? 0) > 0 && ` · Adelanto ${money(order.advance ?? 0)}`}
                          {` · ${orderCollectionText(order)}`}
                        </p>
                      )}
                    </div>
                  )}
                  {order.status === "FAILED" && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                      <p className="font-semibold">
                        {order.failureReason
                          ? DELIVERY_FAILURE_REASON_LABEL[order.failureReason]
                          : "Sin motivo"}
                        {order.failedAt ? ` · ${dateTime(order.failedAt)}` : ""}
                      </p>
                      {order.failureNote && <p className="mt-0.5">{order.failureNote}</p>}
                    </div>
                  )}
                  {link &&
                    !renewedFor(order.orderId) &&
                    (order.status === "FAILED" ||
                      (order.status === "ASSIGNED" && liveLink?.status !== "ACTIVE")) && (
                      <FailedOrderActions
                        link={liveLink ?? link}
                        orderId={order.orderId}
                        orderNumber={order.orderNumber}
                        onRenewed={rememberRenewed(order.orderId, order.orderNumber)}
                      />
                    )}
                  {order.status === "REASSIGNED" && !renewedFor(order.orderId) && (
                    <p className="text-xs text-muted-foreground">
                      Pasó al link de otro repartidor.
                    </p>
                  )}
                  {order.status === "REMOVED" && (
                    <p className="text-xs text-muted-foreground">
                      Volvió a preparado y salió de la guía.
                    </p>
                  )}
                  {order.status === "DELIVERED" && order.deliveredAt && (
                    <p className="text-xs text-muted-foreground">
                      Entregado el {dateTime(order.deliveredAt)}
                    </p>
                  )}
                  {order.reviewStatus && (
                    <div
                      className="flex flex-wrap items-center gap-2 text-xs"
                      data-testid="delivery-link-review"
                    >
                      <Badge variant={DELIVERY_REVIEW_STATUS[order.reviewStatus].badge}>
                        {DELIVERY_REVIEW_STATUS[order.reviewStatus].label}
                      </Badge>
                      {order.reviewStatus === "REJECTED" && order.reviewReason && (
                        <span className="text-red-700">Motivo: {order.reviewReason}</span>
                      )}
                    </div>
                  )}
                  {(order.voucherUrl || deliveryPhoto?.url) && (
                    <div className="flex flex-wrap gap-2">
                      {order.voucherUrl && (
                        <Button asChild variant="outline" size="sm">
                          <a href={order.voucherUrl} target="_blank" rel="noopener noreferrer">
                            Ver comprobante
                          </a>
                        </Button>
                      )}
                      {deliveryPhoto?.url && (
                        <Button asChild variant="outline" size="sm">
                          <a href={deliveryPhoto.url} target="_blank" rel="noopener noreferrer">
                            Ver foto de entrega
                          </a>
                        </Button>
                      )}
                    </div>
                  )}
                  {(order.photos?.length ?? 0) > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {order.photos!.map((photo, index) =>
                        photo.url ? (
                          <a
                            key={`${photo.createdAt}-${index}`}
                            href={photo.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block overflow-hidden rounded-lg border"
                            title={
                              photo.type === "DELIVERY_FAILED"
                                ? "Foto de no entrega"
                                : "Foto de entrega"
                            }
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada temporal del storage */}
                            <img
                              src={photo.url}
                              alt="Foto del repartidor"
                              className="size-20 object-cover"
                            />
                          </a>
                        ) : (
                          <span
                            key={`${photo.createdAt}-${index}`}
                            className="flex size-20 items-center justify-center rounded-lg border bg-muted text-muted-foreground"
                            title="Foto no disponible"
                          >
                            <ImageIcon className="size-5" />
                          </span>
                        ),
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

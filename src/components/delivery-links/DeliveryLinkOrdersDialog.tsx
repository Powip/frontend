"use client";

import { useQuery } from "@tanstack/react-query";
import { ImageIcon, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DELIVERY_FAILURE_REASON_LABEL,
  DELIVERY_LINK_ORDER_STATUS,
  getDeliveryLink,
  type DeliveryLinkSummary,
} from "@/services/deliveryLinksService";

interface DeliveryLinkOrdersDialogProps {
  link: DeliveryLinkSummary | null;
  onClose: () => void;
}

const dateTime = (value: string) =>
  new Date(value).toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

/** Pedidos del link (parte 2): qué entregó y qué no, con el motivo, la nota y las fotos que dejó el repartidor. */
export function DeliveryLinkOrdersDialog({ link, onClose }: DeliveryLinkOrdersDialogProps) {
  const query = useQuery({
    queryKey: ["delivery-link-detail", link?.id],
    queryFn: () => getDeliveryLink(link!.id),
    enabled: Boolean(link),
    retry: false,
    refetchInterval: 30000,
  });
  const orders = query.data?.orders ?? [];

  return (
    <Dialog open={Boolean(link)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading">
            Pedidos de {link?.driverName} · {link?.label}
          </DialogTitle>
          <DialogDescription>
            Un pedido no entregado sigue en la ruta del repartidor. Al cierre decides si lo reasignas o lo devuelves.
          </DialogDescription>
        </DialogHeader>

        {query.isPending ? (
          <div className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Cargando pedidos…
          </div>
        ) : query.isError ? (
          <div className="space-y-3 p-8 text-center text-sm">
            <p>No se pudieron cargar los pedidos del link.</p>
            <Button variant="outline" size="sm" onClick={() => query.refetch()}>
              Reintentar
            </Button>
          </div>
        ) : orders.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">Este link no tiene pedidos.</p>
        ) : (
          <ul className="max-h-[60vh] divide-y overflow-y-auto rounded-xl border">
            {orders.map((order) => {
              const state = DELIVERY_LINK_ORDER_STATUS[order.status] ?? { label: order.status, badge: "info" as const };
              return (
                <li key={order.orderId} className="space-y-2 p-4" data-testid="delivery-link-order">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">{order.orderNumber}</p>
                    <Badge variant={state.badge}>{state.label}</Badge>
                  </div>
                  {order.status === "FAILED" && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                      <p className="font-semibold">
                        {order.failureReason ? DELIVERY_FAILURE_REASON_LABEL[order.failureReason] : "Sin motivo"}
                        {order.failedAt ? ` · ${dateTime(order.failedAt)}` : ""}
                      </p>
                      {order.failureNote && <p className="mt-0.5">{order.failureNote}</p>}
                    </div>
                  )}
                  {order.status === "DELIVERED" && order.deliveredAt && (
                    <p className="text-xs text-muted-foreground">Entregado el {dateTime(order.deliveredAt)}</p>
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
                            title={photo.type === "DELIVERY_FAILED" ? "Foto de no entrega" : "Foto de entrega"}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada temporal del storage */}
                            <img src={photo.url} alt="Foto del repartidor" className="size-20 object-cover" />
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

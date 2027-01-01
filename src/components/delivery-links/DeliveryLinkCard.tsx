"use client";

import { Ban, Copy, Eye, Flag, List, MessageCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useOrderDetailModal } from "@/components/orders/OrderDetailModal";
import {
  DELIVERY_LINK_STATUS_BADGE,
  DELIVERY_LINK_STATUS_LABEL,
  type DeliveryLinkSummary,
  type DeliveryRouteMoney,
  type DeliveryRouteOrder,
} from "@/services/deliveryLinksService";
import { money, RouteCodePill, RouteOrderStatus, RouteRenditionLine } from "./routeMoney";

const dateTime = (value: string) =>
  new Date(value).toLocaleString("es-PE", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

interface DeliveryLinkCardProps {
  link: DeliveryLinkSummary;
  /** undefined mientras carga. */
  orders?: DeliveryRouteOrder[];
  ordersFailed: boolean;
  route?: DeliveryRouteMoney;
  busy: boolean;
  /** Pedidos del link; el «Ver» de cada fila abre el resumen de ese pedido. */
  onView: () => void;
  onClosing: () => void;
  onCopy: () => void;
  onWhatsApp: () => void;
  onCancel: () => void;
  onOpen: () => void;
}

/** Un link con sus pedidos: qué debe cobrar en cada uno, cómo va y qué falta rendir. */
export function DeliveryLinkCard({
  link,
  orders,
  ordersFailed,
  route,
  busy,
  onView,
  onClosing,
  onCopy,
  onWhatsApp,
  onCancel,
  onOpen,
}: DeliveryLinkCardProps) {
  const { openOrderDetail } = useOrderDetailModal();
  const { counts } = link;
  const active = link.status === "ACTIVE";
  return (
    <section className="rounded-xl border bg-muted/40 p-4" data-testid="delivery-link-row">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm">
          <b>{link.driverName}</b>{" "}
          <span className="text-muted-foreground">
            · {link.courierName}
            {link.guideNumber && ` · ${link.guideNumber}`}
          </span>
        </h2>
        <Badge variant={DELIVERY_LINK_STATUS_BADGE[link.status]}>
          {DELIVERY_LINK_STATUS_LABEL[link.status]}
        </Badge>
      </header>
      <p className="mb-2.5 mt-1 text-sm text-muted-foreground">
        {link.label} · {counts.orders} {counts.orders === 1 ? "pedido" : "pedidos"} ·{" "}
        {counts.delivered} {counts.delivered === 1 ? "entregado" : "entregados"}
        {counts.failed > 0 && (
          <span className="font-medium text-red-700 dark:text-red-400">
            {" "}
            · {counts.failed} no {counts.failed === 1 ? "entregado" : "entregados"}
          </span>
        )}{" "}
        · {active ? `vence ${dateTime(link.expiresAt)}` : `creado ${dateTime(link.createdAt)}`}
      </p>
      {link.status === "CANCELLED" && link.cancelReason && (
        <p className="mb-2.5 text-xs text-muted-foreground">Motivo: {link.cancelReason}</p>
      )}

      <div className="mb-3 overflow-x-auto rounded-lg border bg-card">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="px-3 py-2 font-medium">Pedido</th>
              <th className="px-3 py-2 font-medium">Distrito</th>
              <th className="px-3 py-2 text-right font-medium">Cobrar</th>
              <th className="px-3 py-2 font-medium">Estado</th>
              <th className="px-3 py-2 font-medium">Código</th>
              <th className="px-3 py-2 font-medium">Fotos</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {orders?.map((order) => (
              <tr key={order.orderId} className="border-b last:border-0">
                <td className="px-3 py-2">
                  <b>{order.orderNumber}</b>
                  <br />
                  <span className="text-xs text-muted-foreground">{order.clientName ?? "–"}</span>
                </td>
                <td className="px-3 py-2">{order.district ?? "–"}</td>
                <td className="px-3 py-2 text-right">
                  {order.toCollect > 0 ? money(order.toCollect) : "Pagado"}
                </td>
                <td className="px-3 py-2">
                  <RouteOrderStatus order={order} />
                </td>
                <td className="px-3 py-2">
                  <RouteCodePill order={order} />
                </td>
                <td className="px-3 py-2">{order.photos || "—"}</td>
                <td className="px-3 py-2 text-right">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openOrderDetail(order.orderId)}
                    aria-label={`Ver ${order.orderNumber}`}
                  >
                    <Eye /> Ver
                  </Button>
                </td>
              </tr>
            ))}
            {!orders?.length && (
              <tr>
                <td colSpan={7} className="px-3 py-4 text-center text-muted-foreground">
                  {ordersFailed
                    ? "No se pudieron cargar los pedidos de este link."
                    : orders
                      ? "Este link no tiene pedidos."
                      : "Cargando pedidos…"}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <p className="mb-2.5 text-sm empty:hidden">
        <RouteRenditionLine route={route} />
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {active && (
          <>
            <Button variant="outline" size="sm" onClick={onCopy} disabled={busy}>
              <Copy /> Copiar link
            </Button>
            <Button variant="secondary" size="sm" onClick={onWhatsApp} disabled={busy}>
              <MessageCircle /> WhatsApp
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={onCancel}
              aria-label={`Anular link ${link.label}`}
            >
              <Ban /> Anular
            </Button>
          </>
        )}
        <span className="flex-1" />
        <Button
          variant="outline"
          size="sm"
          onClick={onView}
          aria-label={`Ver pedidos del link ${link.label}`}
        >
          <List /> Pedidos
        </Button>
        {link.status !== "CANCELLED" && (
          <Button
            variant="outline"
            size="sm"
            onClick={onClosing}
            aria-label={`Cierre del día del link ${link.label}`}
          >
            <Flag /> Cierre
          </Button>
        )}
        {active && (
          <Button size="sm" onClick={onOpen} disabled={busy}>
            <Eye /> Abrir como repartidor
          </Button>
        )}
      </div>
    </section>
  );
}

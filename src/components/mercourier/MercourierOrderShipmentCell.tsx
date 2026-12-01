"use client";

import { useQuery } from "@tanstack/react-query";
import { formatSoles, ShipmentStatusBadge } from "@/app/configuracion/integraciones/mercourier/_components/mercourierUi";
import { listMercourierShipments } from "@/services/mercourierService";
import { mercourierGuideShipmentsKey, shipmentsByOrder } from "./mercourierGuide";

/** Pedidos de MERCourier de una guía. Todas las filas comparten la misma consulta (misma llave). */
export function useMercourierGuideShipments(orderIds: string[], enabled = true) {
  return useQuery({
    queryKey: mercourierGuideShipmentsKey(orderIds),
    queryFn: async () => shipmentsByOrder((await listMercourierShipments({ orderIds, perPage: 100 })).items),
    enabled: enabled && orderIds.length > 0,
    staleTime: 15_000,
    retry: false,
  });
}

interface Props {
  orderIds: string[];
  orderId: string;
}

/** Estado del pedido de MERCourier de una venta dentro de la guía (como la celda de Olva). */
export function MercourierOrderShipmentCell({ orderIds, orderId }: Props) {
  const { data } = useMercourierGuideShipments(orderIds);
  const row = data?.get(orderId);
  if (!row) return <span className="text-xs text-muted-foreground">MERCourier: sin registrar</span>;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="merc-order-cell">
      <span className="font-semibold">{row.trackingCode}</span>
      <ShipmentStatusBadge status={row.status} label={row.statusLabel} />
      {row.status !== "ANULADO" && row.totalCost != null && (
        <span className="text-muted-foreground">Pagas {formatSoles(row.totalCost)}</span>
      )}
    </div>
  );
}

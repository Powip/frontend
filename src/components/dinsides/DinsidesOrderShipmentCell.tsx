"use client";

import { useQuery } from "@tanstack/react-query";
import { DinsidesStatusBadge } from "@/app/configuracion/integraciones/dinsides/_components/dinsidesUi";
import { formatSoles } from "@/app/configuracion/integraciones/mercourier/_components/mercourierUi";
import { listDinsidesShipments } from "@/services/dinsidesService";
import { dinsidesGuideShipmentsKey, shipmentsByOrder } from "./dinsidesGuide";

/** Envíos de Dinsides de una guía. Todas las filas comparten la misma consulta (misma llave). */
export function useDinsidesGuideShipments(orderIds: string[], enabled = true) {
  return useQuery({
    queryKey: dinsidesGuideShipmentsKey(orderIds),
    queryFn: async () =>
      shipmentsByOrder((await listDinsidesShipments({ orderIds, perPage: 100 })).items),
    enabled: enabled && orderIds.length > 0,
    staleTime: 15_000,
    retry: false,
  });
}

interface Props {
  orderIds: string[];
  orderId: string;
}

/** Estado del envío de Dinsides de una venta dentro de la guía (como la celda de MERCourier). */
export function DinsidesOrderShipmentCell({ orderIds, orderId }: Props) {
  const { data } = useDinsidesGuideShipments(orderIds);
  const row = data?.get(orderId);
  if (!row) return <span className="text-xs text-muted-foreground">Dinsides: sin registrar</span>;
  const cost = row.shippingCost == null ? null : Number(row.shippingCost);
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="dins-order-cell">
      <span className="font-semibold">{row.trackingCode}</span>
      <DinsidesStatusBadge status={row.status} />
      {row.status !== "anulado" && cost !== null && Number.isFinite(cost) && (
        <span className="text-muted-foreground">
          Envío {formatSoles(cost)}
          {row.shippingCostSource === "cotizado" && (
            <span title="Dinsides no da el precio de un envío hecho en su portal: es lo que cuesta cotizar ese destino ahora">
              {" "}
              (cotizado)
            </span>
          )}
        </span>
      )}
    </div>
  );
}

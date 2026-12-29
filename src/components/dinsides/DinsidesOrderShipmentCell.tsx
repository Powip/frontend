"use client";

import { useQuery } from "@tanstack/react-query";
import { DinsidesStatusBadge } from "@/app/configuracion/integraciones/dinsides/_components/dinsidesUi";
import { formatSoles } from "@/app/configuracion/integraciones/mercourier/_components/mercourierUi";
import {
  type DinsidesShipmentRow,
  getDinsidesConnection,
  listDinsidesShipments,
} from "@/services/dinsidesService";
import { dinsidesGuideShipmentsKey, shipmentsByOrder } from "./dinsidesGuide";

/** El backend acepta como máximo 100 ventas por consulta (`orderIds`) y entrega 100 envíos por página. */
const MAX_ORDER_IDS = 100;

/** Envíos de todas las ventas de la guía: pide de a 100 ventas y, por si acaso, página por página. */
export async function listAllGuideShipments(orderIds: string[]): Promise<DinsidesShipmentRow[]> {
  const perPage = 100;
  const items: DinsidesShipmentRow[] = [];
  for (let from = 0; from < orderIds.length; from += MAX_ORDER_IDS) {
    const group = orderIds.slice(from, from + MAX_ORDER_IDS);
    let recibidos = 0;
    for (let page = 1; page <= 50; page++) {
      const result = await listDinsidesShipments({ orderIds: group, perPage, page });
      items.push(...result.items);
      recibidos += result.items.length;
      if (result.items.length < perPage || recibidos >= result.total) break;
    }
  }
  return items;
}

/** Envíos de Dinsides de una guía. Todas las filas comparten la misma consulta (misma llave). */
export function useDinsidesGuideShipments(orderIds: string[], enabled = true) {
  return useQuery({
    queryKey: dinsidesGuideShipmentsKey(orderIds),
    queryFn: async () => shipmentsByOrder(await listAllGuideShipments(orderIds)),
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
  // Misma llave que el modal de envío: una sola consulta compartida.
  const connection = useQuery({
    queryKey: ["dinsides", "connection"],
    queryFn: getDinsidesConnection,
    staleTime: 60_000,
    retry: false,
  });
  if (!row) {
    const sinConexion = connection.data !== undefined && connection.data.connected !== true;
    return sinConexion ? (
      <span className="text-xs text-muted-foreground" data-testid="dins-sin-conexion">
        Dinsides: sin conexión. Sin conexión no se traen costo ni estado del envío.
      </span>
    ) : (
      <span className="text-xs text-muted-foreground">Dinsides: sin registrar</span>
    );
  }
  const cost = row.shippingCost == null ? null : Number(row.shippingCost);
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="dins-order-cell">
      <span className="font-semibold">{row.trackingCode}</span>
      <DinsidesStatusBadge status={row.status} />
      {row.saleVoided && (
        <span className="text-yellow-800 dark:text-yellow-300">
          Venta anulada: el envío sigue vigente en Dinsides
        </span>
      )}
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

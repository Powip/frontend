"use client";

import { useMemo } from "react";
import { reportCurrencyLabel } from "@/components/dashboard/ReportCurrencySelector";
import { useDashboardScope } from "@/contexts/DashboardScopeContext";
import { useMetricOrders } from "@/hooks/useMetricOrders";
import type { PedidoParaReporte } from "./ventasPorProducto";
import { VentasPorProductoCard } from "./VentasPorProductoCard";

type PedidoConTienda = PedidoParaReporte & { storeId?: string | null };

/**
 * Mismo bloque «Ventas por modelo, largo y color» de /metricas/ventas, pero con el periodo
 * y la tienda que la persona eligió en el Panel de Control (Ventas › Productos).
 * Los montos solo se muestran con `conMontos` (quien ve costos/facturación en esa pestaña).
 */
export function VentasPorModeloPanel({
  desde,
  hasta,
  tiendaId,
  conMontos,
}: {
  desde: string;
  hasta: string;
  tiendaId?: string;
  conMontos: boolean;
}) {
  const { orders, loading, error, retry } = useMetricOrders(desde, hasta);
  const { currency = "PEN" } = useDashboardScope();
  const pedidos = useMemo(
    () =>
      (orders as PedidoConTienda[]).filter(
        (o) => !tiendaId || !o.storeId || o.storeId === tiendaId,
      ),
    [orders, tiendaId],
  );
  if (error)
    return (
      <div className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
        No se pudieron cargar las ventas por modelo.{" "}
        <button type="button" className="underline" onClick={retry}>
          Reintentar
        </button>
      </div>
    );
  if (loading)
    return (
      <div className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
        Cargando ventas por modelo…
      </div>
    );
  return (
    <VentasPorProductoCard
      orders={pedidos}
      moneda={reportCurrencyLabel(currency)}
      conMontos={conMontos}
    />
  );
}

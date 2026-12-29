"use client";

import { useMemo } from "react";
import { reportCurrencyLabel } from "@/components/dashboard/ReportCurrencySelector";
import { esVentaPropia } from "@/utils/commercialOrderReporting";
import { useDashboardScope } from "@/contexts/DashboardScopeContext";
import { useMetricOrders } from "@/hooks/useMetricOrders";
import type { PedidoParaReporte } from "./ventasPorProducto";
import { VentasPorProductoCard } from "./VentasPorProductoCard";

/** Filtros del Panel de Control que este cuadro no puede aplicar (el pedido no trae su equivalente exacto). */
export type FiltroPanel = "canal" | "entrada" | "cobro" | "zona" | "asesor";

/** Texto de aviso según los filtros del panel que están activos; vacío si no hay ninguno. */
export function avisoFiltrosNoAplicados(activos: FiltroPanel[]): string | undefined {
  if (activos.length === 0) return undefined;
  const deCanal = activos.every((f) => f === "canal" || f === "entrada" || f === "cobro");
  if (deCanal)
    return "Este cuadro cuenta todos los canales: solo sigue el periodo y la tienda elegidos.";
  return `Este cuadro no aplica el filtro de ${activos.join(", ")}: solo sigue el periodo y la tienda elegidos.`;
}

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
  filtrosNoAplicados = [],
}: {
  desde: string;
  hasta: string;
  tiendaId?: string;
  conMontos: boolean;
  filtrosNoAplicados?: FiltroPanel[];
}) {
  const { orders, loading, error, retry } = useMetricOrders(desde, hasta);
  const { currency = "PEN" } = useDashboardScope();
  const pedidos = useMemo(
    () =>
      (orders as PedidoConTienda[]).filter(esVentaPropia).filter(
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
      aviso={avisoFiltrosNoAplicados(filtrosNoAplicados)}
    />
  );
}

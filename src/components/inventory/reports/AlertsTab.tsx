"use client";

import { useMemo } from "react";
import { toast } from "sonner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { invalidateInventoryAlerts, useInventoryAlerts } from "@/hooks/useInventoryAlerts";
import { useCompanyWarehouses } from "@/hooks/useCompanyWarehouses";
import { resolveOrderNumbers } from "@/services/orderNumbersService";
import { alertGroups, alertLotVariantIds, alertOrderIds, upcomingAlerts } from "@/lib/reports/alerts";
import { variantNames } from "@/lib/lots";
import { apiErrorMessage } from "@/lib/orderStock";
import { retryOrderStock } from "@/services/orderStockService";
import { fetchVariantsByIds } from "@/services/variantCodesService";
import ExpiryValueSection from "@/components/lots/ExpiryValueSection";
import { formatPeruDateTime } from "@/components/inventory/movementLabels";
import { Button } from "@/components/ui/button";
import AlertGroups from "./AlertGroups";

// FEAT-24 H10-D8 — Inventario › Alertas (mockup vAlertas). FEAT-46 T2: agrupadas por
// tipo, con filtro, y los pedidos trabados se reintentan desde su fila. Las alertas de hitos que todavía no existen se listan apagadas.

export default function AlertsTab() {
  const { auth } = useAuth();
  const companyId = auth?.company?.id ?? "";
  const alerts = useInventoryAlerts();
  const { nameOf } = useCompanyWarehouses();
  const orderIds = useMemo(() => (alerts.data ? alertOrderIds(alerts.data) : []), [alerts.data]);
  const orderNumbers = useQuery({
    queryKey: ["inventory-alert-order-numbers", companyId, orderIds],
    queryFn: () => resolveOrderNumbers(orderIds),
    enabled: orderIds.length > 0,
    staleTime: 5 * 60_000,
  });
  // FEAT-24 H5-L: las alertas de lotes traen solo la variante; el nombre sale del catálogo.
  const lotVariantIds = useMemo(() => (alerts.data ? alertLotVariantIds(alerts.data) : []), [alerts.data]);
  const lotVariants = useQuery({
    queryKey: ["lot-variant-names", companyId, lotVariantIds],
    queryFn: () => fetchVariantsByIds(lotVariantIds, companyId),
    enabled: lotVariantIds.length > 0,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const lotNames = useMemo(() => variantNames(lotVariants.data ?? []), [lotVariants.data]);
  const groups = useMemo(
    () =>
      alerts.data
        ? alertGroups(alerts.data, { orderNumbers: orderNumbers.data ?? {}, warehouseName: nameOf, variantName: (id) => lotNames.get(id)?.name })
        : [],
    [alerts.data, orderNumbers.data, nameOf, lotNames],
  );
  const queryClient = useQueryClient();
  const retry = useMutation({
    mutationFn: retryOrderStock,
    onSuccess: ({ retried }) => {
      toast.success(retried ? "Movimiento enviado de nuevo al inventario. Se aplica en unos segundos." : "Ya se está procesando: no hay nada más que reintentar.");
      return invalidateInventoryAlerts(queryClient);
    },
    onError: (error) => toast.error(apiErrorMessage(error, "No se pudo reintentar. Vuelve a probar en un momento.")),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold tracking-tight">Alertas</h3>
          <p className="max-w-3xl text-sm text-muted-foreground">Lo que necesita atención en tu inventario. Cada alerta trae el botón para resolverla.</p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => void alerts.refetch()} disabled={alerts.isFetching}>
          {alerts.isFetching ? "Actualizando…" : "Actualizar"}
        </Button>
      </div>

      {alerts.error ? (
        <div role="alert" className="rounded border border-destructive p-4 text-sm">
          No se pudieron cargar las alertas. {alerts.error instanceof Error ? alerts.error.message : ""}{" "}
          <Button variant="outline" size="sm" onClick={() => void alerts.refetch()}>Reintentar</Button>
        </div>
      ) : null}

      {alerts.data ? (
        <>
          <p className="text-xs text-muted-foreground">
            {alerts.data.total} {alerts.data.total === 1 ? "alerta" : "alertas"} · Actualizado el {formatPeruDateTime(alerts.data.generatedAt)}
          </p>
          <AlertGroups groups={groups} onRetry={(orderId) => retry.mutate(orderId)} retryingId={retry.isPending ? retry.variables : undefined} />

          {upcomingAlerts(alerts.data).length ? (
            <p className="text-xs text-muted-foreground">Llegan con próximas versiones: {upcomingAlerts(alerts.data).join(", ")}.</p>
          ) : null}
        </>
      ) : alerts.isFetching ? (
        <p role="status" className="text-sm text-muted-foreground">Cargando alertas…</p>
      ) : null}

      {/* FEAT-24 H5-L: «Vencimiento en dinero» (mockup vAlertas); las alertas de lotes llevan aquí. */}
      <ExpiryValueSection />
    </div>
  );
}

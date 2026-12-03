"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { getEnviosAdministracion } from "@/api/Administracion";
import { KpiCard } from "@/components/panel-control/KpiCard";
import { PanelCard } from "@/components/panel-control/PanelCard";
import { PanelEmpty, PanelError, PanelSkeleton } from "@/components/panel-control/PanelStates";
import { useAuth } from "@/contexts/AuthContext";
import { usePanel } from "@/features/panel-control/shared/state/panel-context";
import { formatNumber, formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { cn } from "@/lib/utils";
import { TablaTicketEnvios } from "@/app/administracion/envios/TablaTicketEnvios";

/**
 * FEAT-39 T4d (spec §6.11) — widget de envíos del Panel: pagado a couriers, cobrado de envío, resultado, envío gratis
 * asumido, flete perdido en rechazos y el ticket por zona. Misma fuente que Administración › Envíos
 * (`GET /administracion/envios`), con el periodo y la tienda del Panel. ms-ventas pide Finanzas o «Ver costos de envío».
 */
const pedidos = (n: number) => `${formatNumber(n)} ${n === 1 ? "pedido" : "pedidos"}`;

export function EnviosSubtab() {
  const { view } = usePanel();
  const { hasPermission } = useAuth();
  const permitido = view.access === "permitido";
  const desde = permitido ? view.period.desde : "";
  const hasta = permitido ? view.period.hasta : "";
  const tiendaId = permitido ? view.filters.tiendaId : null;
  const puedeVer = hasPermission("VIEW_FINANCES") || hasPermission("VIEW_SHIPPING_COSTS");

  const query = useQuery({
    queryKey: ["panel", "envios", desde, hasta, tiendaId],
    queryFn: ({ signal }) => getEnviosAdministracion(desde, hasta, tiendaId, signal),
    enabled: permitido && puedeVer && !!desde && !!hasta,
  });

  if (!permitido) return null;
  if (!puedeVer)
    return <PanelEmpty mensaje="Para ver los envíos necesitas el permiso «Ver costos de envío» o el de Finanzas." />;
  if (query.isPending) return <PanelSkeleton label="Cargando envíos" />;
  if (query.isError) return <PanelError error={query.error} onRetry={() => query.refetch()} />;

  const { resumen, ticket } = query.data;
  const resultado = resumen.resultado;
  return (
    <div className="space-y-4">
      <PanelCard
        titulo="Envíos"
        subtitulo="Pedidos entregados y rechazados del periodo · lo que cobras vs lo que pagas al courier"
        acciones={
          hasPermission("VIEW_FINANCES") ? (
            <Link href="/administracion/envios" className="text-xs font-semibold text-pc-primary hover:underline">
              Ver detalle en Administración →
            </Link>
          ) : undefined
        }
      >
        {resumen.pedidos === 0 && resumen.sinCosto === 0 ? (
          <PanelEmpty mensaje="Sin envíos entregados ni rechazados en el periodo" />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
              <KpiCard label="Pagado a couriers" value={formatSolesDecimales(resumen.pagado)} sub={pedidos(resumen.pedidos)} />
              <KpiCard label="Cobrado de envío" value={formatSolesDecimales(resumen.cobrado)} sub="a tus clientes" />
              <KpiCard
                label="Resultado de envíos"
                destacado
                value={
                  <span className={cn(resultado > 0 && "text-pc-ok", resultado < 0 && "text-pc-bad")}>
                    {resultado > 0 ? "+" : ""}
                    {formatSolesDecimales(resultado)}
                  </span>
                }
                sub={resultado > 0 ? "te deja" : resultado < 0 ? "te cuesta" : "queda en cero"}
              />
              <KpiCard
                label="Envío gratis que asumiste"
                value={formatSolesDecimales(resumen.gratis.monto)}
                sub={`${pedidos(resumen.gratis.pedidos)} · lo pone el negocio`}
              />
              <KpiCard
                label="Flete perdido en rechazos"
                value={formatSolesDecimales(resumen.rechazados.monto)}
                sub={`${formatNumber(resumen.rechazados.pedidos)} rechazados · ida + retorno`}
              />
            </div>
            {(resumen.sinCosto > 0 || resumen.estimado.pedidos > 0) && (
              <p className="text-[11px] text-pc-text-muted">
                {resumen.sinCosto > 0 && `${pedidos(resumen.sinCosto)} sin costo de envío (no suman). `}
                {resumen.estimado.pedidos > 0 &&
                  `${pedidos(resumen.estimado.pedidos)} con costo estimado (${formatSolesDecimales(resumen.estimado.monto)} sin liquidar).`}
              </p>
            )}
          </div>
        )}
      </PanelCard>
      <PanelCard titulo="Ticket promedio por zona" subtitulo="Cobras: solo entregados (gratis en 0) · pagas: también los rechazados">
        <TablaTicketEnvios filas={ticket} />
      </PanelCard>
    </div>
  );
}

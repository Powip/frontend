"use client";

import { Clock, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { CourierSummary } from "@/services/courierLiquidationsService";
import { miniChartBars, renditionTone, SCORE_INFO, soles, STATUS_INFO } from "./liquidationFormat";

const GENERAL_STATUS: Record<CourierSummary["estadoGeneral"], { label: string; pill: string }> = {
  vencido: { label: "⚠ Vencido", pill: STATUS_INFO.vencido.pill },
  pendiente: { label: "Pendiente", pill: STATUS_INFO.pendiente.pill },
  sin_cod: { label: "Sin COD", pill: STATUS_INFO.sin_cod.pill },
  al_dia: { label: "✓ Al día", pill: STATUS_INFO.liquidado.pill },
};

/** Mini gráfico de 8 semanas en CSS (spec §9.3): teal lo rendido, rojo lo pendiente. */
export function MiniChart({ history }: { history: CourierSummary["historialSemanal"] }) {
  const bars = miniChartBars(history);
  return (
    <div>
      <div className="mb-1 flex justify-between px-1 text-[10px] font-semibold uppercase text-muted-foreground">
        <span>Rendición últimas 8 semanas</span>
        <span className="flex gap-2">
          <span className="flex items-center">
            <span className="mr-1 inline-block h-2 w-2 rounded-sm bg-[#027778]" /> Rendido
          </span>
          <span className="flex items-center">
            <span className="mr-1 inline-block h-2 w-2 rounded-sm bg-red-400" /> Pendiente
          </span>
        </span>
      </div>
      <div className="flex h-[40px] items-end gap-1.5 px-1" role="img" aria-label="Historial de rendición de 8 semanas">
        {bars.map((bar) => (
          <div key={bar.label} className="group relative flex flex-1 flex-col items-center justify-end">
            <div
              className={`relative w-full rounded-t-sm ${bar.late ? "bg-red-200 dark:bg-red-500/30" : "bg-[#C0DDDE] dark:bg-teal-500/25"}`}
              style={{ height: `${bar.heightPx}px` }}
              title={bar.tooltip}
            >
              <div
                className={`absolute inset-x-0 bottom-0 rounded-t-sm ${bar.late ? "bg-red-500" : "bg-[#027778]"}`}
                style={{ height: `${bar.paidPct}%` }}
              />
              <span className="pointer-events-none absolute -top-6 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded bg-foreground px-1.5 py-0.5 text-[10px] text-background group-hover:block">
                {bar.tooltip}
              </span>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1.5 px-1 text-[9px] text-muted-foreground/70">
        {bars.map((bar) => (
          <span key={bar.label} className="flex-1 text-center">
            {bar.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function CourierProCard({
  courier,
  active,
  onFilter,
  onCharge,
}: {
  courier: CourierSummary;
  active: boolean;
  onFilter: () => void;
  onCharge: () => void;
}) {
  const score = SCORE_INFO[courier.score];
  const status = GENERAL_STATUS[courier.estadoGeneral];
  const overdue = courier.estadoGeneral === "vencido";
  const showCharge = overdue && courier.codPendiente > 0;
  return (
    <Card className={`border-border/50 shadow-md transition-all duration-200 hover:shadow-lg ${active ? "ring-2 ring-[#027778]" : ""}`}>
      <CardHeader className="p-5 pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border bg-secondary">
              <Truck className="h-5 w-5 text-muted-foreground" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="truncate text-lg font-bold">{courier.courierName}</h3>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${score.badge}`}
                  title={
                    courier.sample < 3
                      ? "Menos de 3 liquidaciones en 60 días: sin datos suficientes"
                      : `${courier.pctLiquidacionesOk ?? 0}% a tiempo · ${courier.vecesVencido} vencidas (60 días)`
                  }
                >
                  {score.label}
                </span>
              </div>
              <p className={`mt-0.5 flex items-center text-xs font-medium ${renditionTone(courier.avgDiasRendicion)}`}>
                <Clock className="mr-1 h-3 w-3" />
                {courier.avgDiasRendicion === null ? "Sin rendiciones aún" : `${courier.avgDiasRendicion}d prom. rendición`}
              </p>
            </div>
          </div>
          <span className={`shrink-0 rounded-md border px-2.5 py-1 text-xs font-semibold ${status.pill}`}>{status.label}</span>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 p-5 pt-2">
        <div className="grid grid-cols-3 gap-3 text-center">
          <div>
            <div
              className={`text-lg font-bold ${
                courier.codPendiente <= 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : overdue
                    ? "text-red-600 dark:text-red-400"
                    : "text-amber-600 dark:text-amber-400"
              }`}
            >
              {soles(courier.codPendiente)}
            </div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">COD pend.</div>
          </div>
          <div>
            <div className={`text-lg font-bold ${courier.enAgencia > 0 ? "text-blue-600 dark:text-blue-400" : ""}`}>{courier.enAgencia}</div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">En agencia</div>
          </div>
          <div>
            <div className="text-lg font-bold">{courier.guiasMes}</div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Guías del mes</div>
          </div>
        </div>
        {courier.fletePorPagar > 0 && (
          <p className="rounded-md bg-blue-50 px-2 py-1 text-center text-xs text-blue-700 dark:bg-blue-500/10 dark:text-blue-300">
            💸 Flete por pagar al courier: <strong>{soles(courier.fletePorPagar)}</strong>
          </p>
        )}
        <MiniChart history={courier.historialSemanal} />
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="outline"
            size="sm"
            className="border-emerald-200 bg-background text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 dark:border-emerald-500/30 dark:text-emerald-300"
            onClick={onFilter}
          >
            {active ? "Ver todas" : "Ver guías →"}
          </Button>
          {showCharge ? (
            <Button size="sm" className="bg-red-600 text-white hover:bg-red-700" onClick={onCharge}>
              📲 Cobrar {soles(courier.overdueAmount || courier.codPendiente)}
            </Button>
          ) : (
            <span className="text-xs font-medium text-muted-foreground">
              {courier.codPendiente > 0 ? `${courier.guiasActivas} guía(s) abiertas` : "Sin deuda pendiente"}
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

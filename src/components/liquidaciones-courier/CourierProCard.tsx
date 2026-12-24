"use client";

import type { CourierSummary } from "@/services/courierLiquidationsService";
import type { CourierMetric } from "./cardFilter";
import { miniChartBars, SCORE_INFO, soles } from "./liquidationFormat";

// Estructura y colores de liqui.html (.cc): cabecera con avatar, score y estado; 3 métricas; mini gráfico; pie con acciones.
const GENERAL_STATUS: Record<CourierSummary["estadoGeneral"], { label: string; pill: string }> = {
  vencido: { label: "⚠ Vencido", pill: "bg-[#fee2e2] text-[#dc2626] dark:bg-red-500/15 dark:text-red-300" },
  pendiente: { label: "Pendiente", pill: "bg-[#fff7ed] text-[#c2410c] dark:bg-orange-500/15 dark:text-orange-300" },
  sin_cod: { label: "Sin COD", pill: "bg-[#dcfce7] text-[#15803d] dark:bg-emerald-500/15 dark:text-emerald-300" },
  al_dia: { label: "✓ Al día", pill: "bg-[#dcfce7] text-[#15803d] dark:bg-emerald-500/15 dark:text-emerald-300" },
};
const COMPANY = /shalom|olva|marvisur|flores|urbano|scharff|chazki|savar|cruz del sur|civa|ittsa|oltursa|nirex|aliclic?k|eva\b|dinet|serpost|99 ?minutos|mer ?courier|dinsides/i;

/** Nombre que pone ms-courier a las guías que no tienen courier. */
const UNASSIGNED = "Sin courier";
/** Para frases como «¿Qué cobra … al cliente?»: una guía sin courier no tiene nombre que citar. */
export const courierWho = (name: string, fallback = "el courier"): string => (name === UNASSIGNED ? fallback : name);

/** Empresa courier (🚛) o motorizado independiente (🏍️), por el nombre. */
export function courierKind(name: string): { icon: string; label: string } {
  if (name === UNASSIGNED) return { icon: "❔", label: "Sin courier asignado" };
  return COMPANY.test(name) ? { icon: "🚛", label: "Empresa courier" } : { icon: "🏍️", label: "Independiente" };
}
function renditionClass(avg: number | null) {
  if (avg === null) return "text-muted-foreground";
  if (avg <= 2) return "text-[#15803d] dark:text-emerald-400";
  if (avg <= 4) return "text-[#d97706] dark:text-amber-400";
  return "text-[#dc2626] dark:text-red-400";
}

/** Mini gráfico de 8 semanas (spec §9.3): teal lo rendido sobre #C0DDDE; rojo cuando la semana quedó con deuda. */
export function MiniChart({ history }: { history: CourierSummary["historialSemanal"] }) {
  const bars = miniChartBars(history, 34);
  return (
    <div className="border-t border-border/60 px-3.5 py-2.5">
      <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-muted-foreground">
        <span>Rendición últimas 8 semanas</span>
        <span className="flex items-center gap-1.5 text-[9px] font-normal">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-[7px] w-[7px] rounded-[2px] bg-[#027778]" /> Rendido
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-[7px] w-[7px] rounded-[2px] bg-[#ef4444]" /> Pendiente
          </span>
        </span>
      </div>
      <div className="flex h-[50px] items-end gap-[3px]" role="img" aria-label="Historial de rendición de 8 semanas">
        {bars.map((bar, i) => (
          <div key={`${bar.label}-${i}`} className="flex flex-1 flex-col items-center gap-0.5">
            <div
              className={`group relative w-full rounded-t-[2px] ${bar.late ? "bg-[#fca5a5] dark:bg-red-500/40" : "bg-[#C0DDDE] dark:bg-teal-500/30"}`}
              style={{ height: `${bar.heightPx}px` }}
            >
              {bar.paidPct > 0 && (
                <div
                  className={`absolute inset-x-0 bottom-0 rounded-t-[2px] ${bar.late ? "bg-[#ef4444]" : "bg-[#027778]"}`}
                  style={{ height: `${bar.paidPct}%` }}
                />
              )}
              <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-[3px] hidden -translate-x-1/2 whitespace-nowrap rounded bg-[#111] px-1.5 py-0.5 text-[9px] text-white group-hover:block">
                {bar.tooltip}
              </span>
            </div>
            <span className="text-[8px] text-muted-foreground/60">S{i + 1}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Monto de la tarjeta; con `onClick` filtra la tabla por las guías que lo forman. */
function Metric({ label, value, tone, active, onClick, divider }: { label: string; value: string | number; tone: string; active?: boolean; onClick?: () => void; divider?: boolean }) {
  const className = `px-2.5 py-2 text-center ${divider ? "border-r border-border/40" : ""} ${active ? "bg-[#027778]/10" : ""}`;
  const body = (
    <>
      <span className={`block text-xs font-bold tabular-nums ${tone}`}>{value}</span>
      <span className="mt-px block text-[9px] uppercase tracking-[.04em] text-muted-foreground/70">{label}</span>
    </>
  );
  return onClick ? (
    <button type="button" aria-pressed={!!active} title="Ver las guías de este monto" className={`${className} hover:bg-muted/40`} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className={className}>{body}</div>
  );
}

export function CourierProCard({
  courier,
  active,
  onFilter,
  onCharge,
  onRegister,
  activeMetric = null,
  onMetric,
  businessCollects = false,
}: {
  courier: CourierSummary;
  active: boolean;
  onFilter: () => void;
  onCharge: () => void;
  /** Registrar lo que el courier ya pagó de sus guías vencidas. */
  onRegister?: () => void;
  activeMetric?: CourierMetric | null;
  onMetric?: (metric: CourierMetric) => void;
  /** FEAT-43 T3: ninguna de sus guías es tipo A. */
  businessCollects?: boolean;
}) {
  const score = SCORE_INFO[courier.score];
  const status = GENERAL_STATUS[courier.estadoGeneral];
  const kind = courierKind(courier.courierName);
  const overdue = courier.estadoGeneral === "vencido";
  const showCharge = overdue && courier.overdueAmount > 0;
  const codTone =
    courier.codPendiente <= 0 ? "text-[#15803d] dark:text-emerald-400" : overdue ? "text-[#dc2626] dark:text-red-400" : "text-[#d97706] dark:text-amber-400";
  return (
    <div
      className={`overflow-hidden rounded-[11px] border bg-card transition-shadow hover:shadow-[0_4px_18px_rgba(0,0,0,.08)] ${
        active ? "border-[#027778] ring-1 ring-[#027778]" : "border-border"
      }`}
    >
      <div className="flex items-start justify-between gap-2 border-b border-border/60 px-3.5 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] bg-muted text-lg" aria-hidden>
            {kind.icon}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[13px] font-bold">
              <span className="truncate">{courier.courierName}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${score.badge}`}
                title={
                  courier.sample < 3
                    ? "Menos de 3 liquidaciones en 60 días: sin datos suficientes"
                    : `${courier.pctLiquidacionesOk ?? 0}% a tiempo · ${courier.vecesVencido} vencidas (60 días)`
                }
              >
                {score.label}
              </span>
            </div>
            <p className="mt-px text-[10px] text-muted-foreground">
              {kind.label} · {courier.guiasMes} guía{courier.guiasMes === 1 ? "" : "s"} este mes
            </p>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${status.pill}`}>{status.label}</span>
          <span className={`text-[10px] ${renditionClass(courier.avgDiasRendicion)}`}>
            ⏱ {courier.avgDiasRendicion === null ? "Sin rendiciones aún" : `${courier.avgDiasRendicion}d prom. rendición`}
          </span>
        </div>
      </div>
      <div className="grid grid-cols-3 border-t border-border/40">
        <Metric
          divider
          label="COD pend."
          value={soles(courier.codPendiente)}
          tone={codTone}
          active={activeMetric === "codPendiente"}
          onClick={onMetric && (() => onMetric("codPendiente"))}
        />
        <Metric
          divider
          label="En agencia"
          value={courier.enAgencia > 0 ? courier.enAgencia : "—"}
          tone={courier.enAgencia > 0 ? "text-[#3b82f6]" : ""}
          active={activeMetric === "enAgencia"}
          onClick={onMetric && (() => onMetric("enAgencia"))}
        />
        <Metric label="Guías del mes" value={courier.guiasMes} tone="" />
      </div>
      <p className="border-t border-border/40 px-3.5 py-1.5 text-center text-[10px] leading-snug text-muted-foreground">
        COD pend. = cobrado al cliente − costos (si los descuenta) − pagos
      </p>
      {businessCollects && <p className="border-t border-border/40 px-3.5 py-1.5 text-center text-[11px] text-muted-foreground">El saldo lo cobra el negocio</p>}
      {courier.fletePorPagar > 0 && (
        <button
          type="button"
          disabled={!onMetric}
          aria-pressed={activeMetric === "fletePorPagar"}
          className="block w-full border-t border-border/40 bg-[#f0f9ff] px-3.5 py-1.5 text-center text-[11px] text-[#0369a1] enabled:hover:underline dark:bg-sky-500/10 dark:text-sky-300"
          onClick={() => onMetric?.("fletePorPagar")}
        >
          💸 Flete por pagar al courier: <strong>{soles(courier.fletePorPagar)}</strong>
        </button>
      )}
      <MiniChart history={courier.historialSemanal} />
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-t border-border/40 px-3.5 py-2">
        <button
          type="button"
          onClick={onFilter}
          className="inline-flex items-center gap-1 rounded-md border border-[#bbf7d0] bg-[#f0fdf4] px-3 py-1 text-[11px] font-semibold text-[#15803d] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
        >
          {active ? "Ver todas" : "Ver guías →"}
        </button>
        {showCharge ? (
          <div className="ml-auto flex flex-wrap justify-end gap-1.5">
            {onRegister && (
              <button
                type="button"
                onClick={onRegister}
                aria-label={`Registrar pago de ${courier.courierName}`}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-[#027778] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#026263]"
              >
                💵 Registrar pago
              </button>
            )}
            <button
              type="button"
              onClick={onCharge}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-[#dc2626] px-3 py-1 text-[11px] font-semibold text-white transition-opacity hover:opacity-90"
            >
              📲 Cobrar {soles(courier.overdueAmount)}
            </button>
          </div>
        ) : (
          <span data-card-note className="text-[10px] text-muted-foreground">
            {overdue ? "Pago por aprobar" : courier.codPendiente > 0 ? `${courier.guiasActivas} guía(s) abiertas` : "Sin deuda pendiente"}
          </span>
        )}
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useMemo } from "react";
import { LineChart } from "@/components/panel-control/charts/LineChart";
import { PanelCard } from "@/components/panel-control/PanelCard";
import { Skeleton } from "@/components/ui/skeleton";
import { axisNumber, axisSoles } from "@/features/panel-control/shared/utils/chart";
import { formatNumber, formatSoles } from "@/features/panel-control/shared/utils/format";
import { useActivacion, useAdminInsights, useAdminOverview, useServicios } from "@/hooks/useSuperadminData";
import { avisoActivacion } from "@/lib/superadmin/activacion";
import { monthName, monthShort, previousMonth } from "@/lib/superadmin/fechas";
import { avisoServicios, blockProblem, mesesConMovimiento } from "@/lib/superadmin/model";
import type { AdminOverview, FuenteInsights, InsightsAlert } from "@/lib/superadmin/types";
import { cn } from "@/lib/utils";
import { Bloque, SuperKpi } from "./ui";

// FEAT-37 — Resumen (tanda-1-diseno §6.1): cinco tarjetas, «Qué atender hoy» y dos gráficos. Desde T5-1 los avisos
// llegan armados en `alerts` de `admin/insights` (texto, tono, enlace y número); el navegador solo suma el de servicios
// de Powip caídos (D5-4), que sale de la ruta del servidor, y desde T5-3 «N altas fuera de plazo» (`outOfTime` de la cola
// de Activación, con enlace a Altas filtrada).
// Texto a revisar (Octa): `cobrado` y `pagan` nombran a Flow y a Shopify, que cobran solas.

const DEF = {
  mrr: "Lo que entra por mes de quienes pagan hoy: plan llevado a mes, add-ons vigentes con cobro y RUC extra con suscripción propia. No incluye mora. Se compara con el cierre del mes anterior, sin RUC extra en ninguno de los dos lados.",
  cobrado:
    "Pagos aprobados del mes: plan, diferencias por subir de plan y RUC extra. Proyección = cobrado + cobros automáticos (Flow y Shopify) que vencen en lo que queda del mes. No suma manuales por cobrar ni renovaciones apagadas.",
  pagan:
    "Clientes con una suscripción de Flow, Shopify o manual pagada y vigente, o con el cobro automático en curso (hasta 2 días después del vencimiento, sin rechazo).",
  mora: "No pagan hoy, ya pagaron algún plan y tienen una suscripción vencida o esperando la renovación. Monto = el próximo cobro.",
  bajas:
    "Coberturas que terminaron ese mes y no se renovaron en 5 días; si se cancelaron, sin esperar. Monto por mes.",
};

const COLORES = ["var(--pc-series-1)", "var(--pc-series-2)", "var(--pc-series-3)", "var(--pc-series-4)"];

function Tarjetas({ overview }: { overview: AdminOverview }) {
  const mesActual = overview.today.slice(0, 7);
  const mesAnterior = previousMonth(mesActual);
  const anterior = overview.months.find((m) => m.month === mesAnterior);
  const diferencia = overview.comparable.today - overview.comparable.previousClose;
  const contraCierre =
    Math.round(diferencia) === 0
      ? `= cierre ${monthShort(mesAnterior)}`
      : `${diferencia > 0 ? "+" : "−"}${formatSoles(Math.abs(diferencia))} vs cierre ${monthShort(mesAnterior)}`;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <SuperKpi
        label="MRR"
        value={formatSoles(overview.mrr.total)}
        definicion={DEF.mrr}
        sub={
          <>
            <span className="block">{contraCierre}</span>
            <span className="block">
              planes {formatSoles(overview.mrr.plans)} · add-ons {formatSoles(overview.mrr.addOns)} · RUC extra{" "}
              {formatSoles(overview.mrr.extraRuc)}
            </span>
          </>
        }
        meta={{ actual: overview.mrr.total, objetivo: overview.goals.mrr, formato: formatSoles }}
      />
      <SuperKpi
        label={`Cobrado en ${monthName(mesActual)}`}
        value={formatSoles(overview.collected.total)}
        definicion={DEF.cobrado}
        sub={`proyección ${formatSoles(overview.projection.total)}`}
      />
      <SuperKpi
        label="Clientes que pagan"
        value={formatNumber(overview.payingCustomers)}
        definicion={DEF.pagan}
        meta={{ actual: overview.payingCustomers, objetivo: overview.goals.customers, formato: formatNumber }}
      />
      <SuperKpi
        label="En mora"
        value={formatNumber(overview.overdue.customers)}
        definicion={DEF.mora}
        sub={formatSoles(overview.overdue.amount)}
      />
      <SuperKpi
        label={`Bajas de ${monthName(mesAnterior)}`}
        value={anterior ? formatNumber(anterior.lost) : "—"}
        definicion={DEF.bajas}
        sub={anterior ? `${formatSoles(anterior.lostAmount)} por mes` : "sin datos del mes"}
      />
    </div>
  );
}

/** Cómo se nombra cada fuente que el backend no pudo leer, y qué se pierde sin ella. */
const FUENTES: Record<FuenteInsights, { nombre: string; soloRiesgo?: boolean; riesgo?: boolean }> = {
  subscriptions: { nombre: "suscripciones" },
  companies: { nombre: "empresas" },
  users: { nombre: "usuarios", riesgo: true },
  usage: { nombre: "uso", riesgo: true },
  sunat: { nombre: "comprobantes de SUNAT", soloRiesgo: true },
  sunatProblems: { nombre: "problemas de SUNAT" },
  integrations: { nombre: "integraciones" },
};
const NOTA_RIESGO = "el aviso de riesgo cuenta sin esa regla";
const SE_PIERDEN = "los avisos que dependen de eso no se muestran";

/** Una fuente que no llegó: una consulta caída (con su permiso) o una fuente que el backend marcó en ERROR. */
interface Caida {
  clave: string;
  nombre: string;
  consecuencia: string;
  /** Además de sus avisos, el de riesgo cuenta sin la regla que la usa. */
  riesgo: boolean;
  permiso: boolean;
  refetch: () => unknown;
}

export function ResumenView() {
  const overview = useAdminOverview();
  const insights = useAdminInsights();
  // No es una fuente crítica del Resumen: si no llega, el aviso de servicios caídos no sale (y se dice).
  const servicios = useServicios();
  // T5-3: «N altas fuera de plazo» sale de la cola de Activación (`outOfTime`). Tampoco es crítica.
  const activacion = useActivacion();

  const avisos = useMemo(() => {
    const deServicios = avisoServicios(servicios.data?.servicios);
    const deInsights = insights.data?.alerts ?? [];
    // El de Activación (un «warn») va después de los rojos del backend, sin tocar el orden de los demás.
    const deActivacion = avisoActivacion(activacion.data);
    const corte = deInsights.reduce((ultimo, a, i) => (a.tone === "bad" ? i + 1 : ultimo), 0);
    return [
      ...(deServicios ? [deServicios] : []),
      ...deInsights.slice(0, corte),
      ...(deActivacion ? [deActivacion] : []),
      ...deInsights.slice(corte),
    ];
  }, [servicios.data, insights.data, activacion.data]);

  const caidos: Caida[] = [];
  if (insights.isError)
    caidos.push({
      clave: "insights",
      nombre: "clientes y suscripciones",
      consecuencia: SE_PIERDEN,
      riesgo: false,
      permiso: blockProblem(insights.error) === "permiso",
      refetch: insights.refetch,
    });
  for (const [fuente, estado] of Object.entries(insights.data?.sources ?? {}) as [FuenteInsights, string][]) {
    const f = FUENTES[fuente];
    if (estado !== "ERROR" || !f) continue;
    caidos.push({
      clave: fuente,
      nombre: f.nombre,
      consecuencia: f.soloRiesgo ? NOTA_RIESGO : SE_PIERDEN,
      riesgo: !!f.riesgo,
      permiso: false,
      refetch: insights.refetch,
    });
  }
  if (servicios.isError)
    caidos.push({
      clave: "servicios",
      nombre: "servicios de Powip",
      consecuencia: SE_PIERDEN,
      riesgo: false,
      permiso: blockProblem(servicios.error) === "permiso",
      refetch: servicios.refetch,
    });
  if (activacion.isError)
    caidos.push({
      clave: "activacion",
      nombre: "la cola de Activación",
      consecuencia: "el aviso de altas fuera de plazo no se muestra",
      riesgo: false,
      permiso: blockProblem(activacion.error) === "permiso",
      refetch: activacion.refetch,
    });

  // Sin un estado «cargando» por regla: mientras insights no llega, esqueleto. Tampoco se afirma «Nada pendiente»
  // mientras los servicios todavía no respondieron.
  const cargandoAvisos =
    (insights.data === undefined && !insights.isError) ||
    (avisos.length === 0 && servicios.data === undefined && !servicios.isError) ||
    (avisos.length === 0 && activacion.data === undefined && !activacion.isError);

  return (
    <div className="space-y-5">
      <Bloque query={overview} nombre="suscripciones" variante="kpis">
        {(data) => <Tarjetas overview={data} />}
      </Bloque>

      <section aria-label="Qué atender hoy" className="rounded-2xl border border-pc-border bg-pc-card p-4">
        <h2 className="text-[11px] font-bold uppercase tracking-[0.08em] text-pc-text-muted">Qué atender hoy</h2>
        {cargandoAvisos ? (
          <div className="mt-3 space-y-2" role="status" aria-label="Cargando avisos">
            <Skeleton className="h-5 w-80" />
            <Skeleton className="h-5 w-64" />
          </div>
        ) : avisos.length === 0 ? (
          <p className="mt-3 text-pc-text-muted">{caidos.length > 0 ? "Sin avisos con los datos que llegaron" : "Nada pendiente"}</p>
        ) : (
          <ListaAvisos avisos={avisos} />
        )}
        {caidos.length > 0 && (
          <ul className="mt-3 space-y-1 border-t border-pc-border-soft pt-3 text-[12px] text-pc-bad">
            {caidos.map((c) => (
              <li key={c.clave} className="flex items-center gap-2">
                {c.permiso ? (
                  <span>
                    Tu cuenta no tiene permiso para ver {c.nombre}: {c.consecuencia}.
                  </span>
                ) : (
                  <>
                    <span>
                      No se pudo leer {c.nombre}: {c.consecuencia}.
                    </span>
                    <button
                      type="button"
                      onClick={() => void c.refetch()}
                      className="font-semibold underline outline-none focus-visible:ring-2 focus-visible:ring-pc-primary"
                    >
                      Reintentar
                    </button>
                  </>
                )}
                {c.riesgo && <span>El aviso de riesgo cuenta sin esa regla.</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {overview.data && <Graficos overview={overview.data} />}
    </div>
  );
}

function ListaAvisos({ avisos }: { avisos: InsightsAlert[] }) {
  return (
    <ul className="mt-2 divide-y divide-pc-border-soft">
      {avisos.map((aviso) => (
        <li key={aviso.id} className="flex items-center gap-3 py-2">
          <span
            aria-hidden
            className={cn(
              "size-2 shrink-0 rounded-full",
              aviso.tone === "bad" ? "bg-pc-bad" : aviso.tone === "warn" ? "bg-pc-warn" : "bg-pc-info",
            )}
          />
          <span className="mr-auto">{aviso.text}</span>
          <Link
            href={aviso.href}
            aria-label={`Ver: ${aviso.text}`}
            className="whitespace-nowrap font-semibold text-pc-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary"
          >
            Ver →
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Graficos({ overview }: { overview: AdminOverview }) {
  const meses = mesesConMovimiento(overview.months);
  if (meses.length === 0) return null;
  const etiquetas = meses.map((m) => monthShort(m.month));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <PanelCard titulo="MRR al cierre y clientes" subtitulo="Desde el primer pago registrado; entre paréntesis, clientes al cierre">
        <LineChart
          ariaLabel="MRR al cierre de cada mes"
          etiquetas={meses.map((m) => `${monthShort(m.month)} (${m.closingCustomers})`)}
          series={[{ id: "mrr", nombre: "MRR al cierre", color: COLORES[0], valores: meses.map((m) => m.closingMrr) }]}
          formatAxis={axisSoles}
          formatValue={formatSoles}
        />
      </PanelCard>
      <PanelCard titulo="Movimiento por mes" subtitulo="Clientes que entraron, renovaron, volvieron y se fueron">
        <LineChart
          ariaLabel="Movimiento de clientes por mes"
          etiquetas={etiquetas}
          series={[
            { id: "nuevos", nombre: "Nuevos", color: COLORES[0], valores: meses.map((m) => m.newCustomers) },
            { id: "renovaron", nombre: "Renovaron", color: COLORES[1], valores: meses.map((m) => m.renewed) },
            { id: "volvieron", nombre: "Volvieron", color: COLORES[2], valores: meses.map((m) => m.returned) },
            { id: "bajas", nombre: "Bajas", color: COLORES[3], valores: meses.map((m) => m.lost) },
          ]}
          formatAxis={axisNumber}
          formatValue={formatNumber}
        />
      </PanelCard>
    </div>
  );
}

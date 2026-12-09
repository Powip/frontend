"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { LineChart } from "@/components/panel-control/charts/LineChart";
import { PanelCard } from "@/components/panel-control/PanelCard";
import { Skeleton } from "@/components/ui/skeleton";
import { axisNumber, axisSoles } from "@/features/panel-control/shared/utils/chart";
import { formatNumber, formatSoles } from "@/features/panel-control/shared/utils/format";
import { useContextoSenales } from "@/hooks/useContextoSenales";
import {
  useAdminClients,
  useAdminOverview,
  useIntegraciones,
  usePlanes,
  usePlatformUsage,
  useServicios,
  useSunatUsage,
  useSuperadminCompanies,
  useUsersSummary,
} from "@/hooks/useSuperadminData";
import { monthName, monthShort, previousMonth } from "@/lib/superadmin/fechas";
import { blockProblem, buildAvisos, buildClientRows, mesesConMovimiento } from "@/lib/superadmin/model";
import { senalesCargando } from "@/lib/superadmin/senales";
import type { AdminOverview } from "@/lib/superadmin/types";
import { cn } from "@/lib/utils";
import { Bloque, type QueryBloque, SuperKpi } from "./ui";

// FEAT-37 — Resumen (tanda-1-diseno §6.1): cinco tarjetas, «Qué atender hoy» y dos gráficos.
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

const NOMBRE: Record<string, string> = {
  overview: "suscripciones",
  clients: "clientes",
  usage: "uso",
  users: "usuarios",
  companies: "empresas",
  servicios: "servicios de Powip",
  integraciones: "integraciones",
  planes: "precios de los planes",
  sunat: "comprobantes de SUNAT",
};

/** Fuentes que el Resumen ya mira y que también alimentan las reglas del aviso de riesgo: si caen, el aviso cuenta sin ellas. */
const ALIMENTAN_RIESGO = new Set(["overview", "usage", "users"]);
/** Fuentes que solo sirven al aviso de riesgo: si caen, no se pierde ningún otro aviso. */
const SOLO_RIESGO = new Set(["planes", "sunat"]);
const NOTA_RIESGO = "el aviso de riesgo cuenta sin esa regla";

export function ResumenView({ now: nowProp }: { now?: Date }) {
  const [now] = useState(() => nowProp ?? new Date());
  const overview = useAdminOverview();
  const clients = useAdminClients();
  const usage = usePlatformUsage();
  const users = useUsersSummary();
  const companies = useSuperadminCompanies();
  // Plan 11: los avisos de servicios caídos y SUNAT. No es una fuente crítica del Resumen: si no llega, esos dos avisos no salen.
  const servicios = useServicios();
  // Plan 18 F2: tampoco es crítica. Sin ella (o con su bloque en `ok: false`) el aviso de «conectadas sin acceso» no sale.
  const integracionesQuery = useIntegraciones();
  const integraciones = integracionesQuery.data?.ok ? integracionesQuery.data.data : null;
  // Plan 13 R1: add-ons, uso, SUNAT y precios de los planes para «N clientes que pagan están en riesgo».
  const contextoSenales = useContextoSenales();
  // Precios de los planes y comprobantes de SUNAT: no son críticos, pero si fallan el aviso de riesgo cuenta sin esas reglas y se dice.
  const planesQuery = usePlanes();
  const sunatQuery = useSunatUsage();
  const sunatCaida: QueryBloque<unknown> = {
    data: sunatQuery.data,
    isPending: sunatQuery.isPending,
    isError: sunatQuery.isError || sunatQuery.data?.sunat?.ok === false,
    isFetching: sunatQuery.isFetching,
    error: sunatQuery.error,
    refetch: sunatQuery.refetch,
  };

  // `servicios` e `integraciones` no frenan la carga (los avisos de siempre salen sin ellos), pero si fallan se dice:
  // sin eso, «Nada pendiente» afirmaría algo que no se pudo mirar. Que ms-integrations no responda llega como
  // `{ ok: false }` con un 200, y también cuenta como falla.
  const integracionesCaidas: QueryBloque<unknown> = {
    data: integracionesQuery.data,
    isPending: integracionesQuery.isPending,
    isError: integracionesQuery.isError || integracionesQuery.data?.ok === false,
    isFetching: integracionesQuery.isFetching,
    error: integracionesQuery.error,
    refetch: integracionesQuery.refetch,
  };
  const fuentes = {
    overview,
    clients,
    usage,
    users,
    companies,
    servicios,
    integraciones: integracionesCaidas,
    planes: planesQuery,
    sunat: sunatCaida,
  } as Record<string, QueryBloque<unknown>>;
  const cargando = [overview, clients, usage, users, companies].some((q) => q.data === undefined && !q.isError);

  const avisos = useMemo(() => {
    const rows = buildClientRows({
      companies: companies.data ?? null,
      clients: clients.data ?? null,
      users: users.data ?? null,
      usage: usage.data ?? null,
      now,
      integraciones,
    });
    return buildAvisos({
      overview: overview.data ?? null,
      clients: clients.data ?? null,
      rows,
      users: users.data ?? null,
      companies: companies.data ?? null,
      now,
      plataforma: servicios.data ?? null,
      contextoSenales,
    });
  }, [overview.data, clients.data, usage.data, users.data, companies.data, servicios.data, integraciones, contextoSenales, now]);

  const caidos = Object.entries(fuentes).filter(([, q]) => q.isError);
  // Mientras las señales cargan, «Nada pendiente» no se puede afirmar: el aviso de riesgo todavía no sabe si va a salir.
  const cargandoAvisos = cargando || (avisos.length === 0 && senalesCargando(contextoSenales));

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
          <ul className="mt-2 divide-y divide-pc-border-soft">
            {avisos.map((aviso) => (
              <li key={aviso.id} className="flex items-center gap-3 py-2">
                <span
                  aria-hidden
                  className={cn(
                    "size-2 shrink-0 rounded-full",
                    aviso.tono === "bad" ? "bg-pc-bad" : aviso.tono === "warn" ? "bg-pc-warn" : "bg-pc-info",
                  )}
                />
                <span className="mr-auto">{aviso.texto}</span>
                <Link
                  href={aviso.href}
                  aria-label={`Ver: ${aviso.texto}`}
                  className="whitespace-nowrap font-semibold text-pc-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary"
                >
                  Ver →
                </Link>
              </li>
            ))}
          </ul>
        )}
        {caidos.length > 0 && (
          <ul className="mt-3 space-y-1 border-t border-pc-border-soft pt-3 text-[12px] text-pc-bad">
            {caidos.map(([clave, q]) => {
              // Lo que se pierde: de las fuentes solo del aviso de riesgo, esa regla; del resto, los avisos que dependen de ella.
              const consecuencia = SOLO_RIESGO.has(clave) ? NOTA_RIESGO : "los avisos que dependen de eso no se muestran";
              return (
                <li key={clave} className="flex items-center gap-2">
                  {blockProblem(q.error) === "permiso" ? (
                    <span>
                      Tu cuenta no tiene permiso para ver {NOMBRE[clave]}: {consecuencia}.
                    </span>
                  ) : (
                    <>
                      <span>
                        No se pudo leer {NOMBRE[clave]}: {consecuencia}.
                      </span>
                      <button
                        type="button"
                        onClick={() => void q.refetch()}
                        className="font-semibold underline outline-none focus-visible:ring-2 focus-visible:ring-pc-primary"
                      >
                        Reintentar
                      </button>
                    </>
                  )}
                  {ALIMENTAN_RIESGO.has(clave) && <span>El aviso de riesgo cuenta sin esa regla.</span>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {overview.data && <Graficos overview={overview.data} />}
    </div>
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

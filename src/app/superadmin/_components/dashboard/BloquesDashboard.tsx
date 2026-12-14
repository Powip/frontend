"use client";

/**
 * FEAT-37 T6-2a — los bloques del Dashboard del superadmin (`buildDashboard` del mockup). Cada uno pinta lo que ya llegó
 * del servidor: no calcula plata, porcentajes ni estados (la diferencia contra el cierre del KPI MRR es la de siempre). El
 * ancho de una barra contra el mayor valor es solo visual. Lo que Powip todavía no mide va de ejemplo, con su insignia, y
 * se apaga con `NEXT_PUBLIC_SUPERADMIN_EJEMPLOS=off` (`ejemplo/dashboard.ts`).
 */

import {
  AlertTriangle,
  Banknote,
  CalendarDays,
  Check,
  DollarSign,
  Flame,
  ShoppingCart,
  Target,
  TrendingUp,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { LineChart } from "@/components/panel-control/charts/LineChart";
import { Skeleton } from "@/components/ui/skeleton";
import { axisNumber, axisSoles } from "@/features/panel-control/shared/utils/chart";
import { formatNumber, formatSoles } from "@/features/panel-control/shared/utils/format";
import type { PipelineSummary } from "@/hooks/usePipelineSummary";
import type { EstadoFila, FilaBase, RespuestaMonitor, Servicios, UptimeFila } from "@/lib/server/plataforma";
import { enLista } from "@/lib/superadmin/activacion";
import {
  ACTIVIDAD_EJEMPLO,
  CICLO_EJEMPLO,
  CONECTADOS_EJEMPLO,
  INFRAESTRUCTURA_EJEMPLO,
  KPIS_EJEMPLO,
  PRODUCTO_EJEMPLO,
  RIESGO_EJEMPLO,
  SOPORTE_EJEMPLO,
} from "@/lib/superadmin/ejemplo/dashboard";
import { ejemplosVisibles } from "@/lib/superadmin/ejemplo/flag";
import { haceTexto, monthName, monthShort, previousMonth } from "@/lib/superadmin/fechas";
import { formatearUptime, porcentaje } from "@/lib/superadmin/formato";
import { mesesConMovimiento } from "@/lib/superadmin/model";
import { clientesEnRiesgo, pasosEmbudo } from "@/lib/superadmin/panel";
import { hrefPerfil } from "@/lib/superadmin/perfil";
import type { AdminInsights, AdminMonth, AdminOnboarding, AdminOverview, InsightsAlert, InsightsRow } from "@/lib/superadmin/types";
import { cn } from "@/lib/utils";
import { InsigniaEjemplo, Proximamente, SoloEjemplo, todaviaNoDisponible } from "../ejemplo";
import { Dona, Embudo, Medidor, Sparkline } from "../graficos";
import {
  AvatarInicial,
  Definicion,
  EstadoCliente,
  FranjaFuente,
  Pastilla,
  PastillaConRazones,
  type QueryBloque,
  SecHead,
  SuperKpi,
  Tarjeta,
} from "../ui";

// Texto a revisar (Octa): `cobrado` y `pagan` nombran a Flow y a Shopify, que cobran solas.
export const DEF = {
  mrr: "Lo que entra por mes de quienes pagan hoy: plan llevado a mes, add-ons vigentes con cobro y RUC extra con suscripción propia. No incluye mora. Se compara con el cierre del mes anterior, sin RUC extra en ninguno de los dos lados.",
  cobrado:
    "Pagos aprobados del mes: plan, diferencias por subir de plan y RUC extra. Proyección = cobrado + cobros automáticos (Flow y Shopify) que vencen en lo que queda del mes. No suma manuales por cobrar ni renovaciones apagadas.",
  pagan:
    "Clientes con una suscripción de Flow, Shopify o manual pagada y vigente, o con el cobro automático en curso (hasta 2 días después del vencimiento, sin rechazo).",
  mora: "No pagan hoy, ya pagaron algún plan y tienen una suscripción vencida o esperando la renovación. Monto = el próximo cobro.",
  bajas:
    "Coberturas que terminaron ese mes y no se renovaron en 5 días; si se cancelaron, sin esperar. Monto por mes.",
  nuevos: 'Los "Nuevos" del mes en curso de "Movimiento por mes"; los cuenta el servidor.',
  ingreso:
    "Del cierre del mes anterior a hoy: con cuánto MRR arrancó el mes, cuánto sumaron las altas y cuánto los que volvieron. El NRR del mes lo calcula el servidor.",
  efectividad: "Leads cerrados o con el pago recibido ÷ leads contactados (todos menos «nuevo»). Lo calcula el servidor.",
};

const COLORES = ["var(--pc-series-1)", "var(--pc-series-2)", "var(--pc-series-3)", "var(--pc-series-4)"];

/** Sombra de las tarjetas del mockup (la misma de `Tarjeta`). */
const SOMBRA_SA = "shadow-[0_1px_2px_rgba(16,20,40,0.04),0_4px_16px_rgba(16,20,40,0.04)]";

/** El punto de color de un aviso, por el tono que manda el servidor. */
const PUNTO_AVISO: Record<InsightsAlert["tone"], string> = { bad: "bg-pc-bad", warn: "bg-pc-warn", info: "bg-pc-info" };

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

/** El mes en curso y el anterior de `admin/overview`, si vinieron. */
function mesesDe(overview: AdminOverview): { mesActual: string; mesAnterior: string; actual?: AdminMonth; anterior?: AdminMonth } {
  const mesActual = overview.today.slice(0, 7);
  const mesAnterior = previousMonth(mesActual);
  return {
    mesActual,
    mesAnterior,
    actual: overview.months.find((m) => m.month === mesActual),
    anterior: overview.months.find((m) => m.month === mesAnterior),
  };
}

const numeroO = (n: number | undefined): string => (typeof n === "number" ? formatNumber(n) : "—");

/** `.card .bd` del mockup sin cabecera: para los bloques que ya tienen su título en la sección. */
export function Caja({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("min-w-0 rounded-[14px] border border-pc-border bg-pc-card px-[17px] py-[15px]", SOMBRA_SA, className)}>{children}</div>;
}

/** Una sección del Dashboard: su encabezado del mockup y su contenido, como una región con el mismo nombre. */
export function SeccionDashboard({
  numero,
  titulo,
  subtitulo,
  accion,
  primero = true,
  children,
}: {
  numero: ReactNode;
  titulo: string;
  subtitulo?: string;
  accion?: { texto: string; href: string };
  /** En una columna de la grilla el encabezado va pegado arriba; suelto, con el margen de una sección nueva. */
  primero?: boolean;
  children: ReactNode;
}) {
  return (
    <section aria-label={titulo} className="min-w-0">
      <SecHead numero={numero} titulo={titulo} subtitulo={subtitulo} accion={accion} primero={primero} />
      {children}
    </section>
  );
}

/** Una sección que es toda de ejemplo: con `off` queda su encabezado y la tarjeta «Próximamente». */
export function SeccionEjemplo({ numero, titulo, children }: { numero: ReactNode; titulo: string; children: ReactNode }) {
  if (ejemplosVisibles()) {
    return (
      <SeccionDashboard numero={numero} titulo={titulo}>
        {children}
      </SeccionDashboard>
    );
  }
  return (
    <div className="min-w-0">
      <SecHead numero={numero} titulo={titulo} primero />
      <Proximamente titulo={titulo} />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// 1. Business Overview
// ---------------------------------------------------------------------------------------------------------------

/** Los cuatro KPIs reales de `admin/overview`. */
export function KpisNegocio({ overview }: { overview: AdminOverview }) {
  const { mesAnterior, actual, anterior } = mesesDe(overview);
  // La única cuenta de este bloque, la de siempre: la diferencia contra el cierre anterior que ya era del KPI MRR.
  const diferencia = overview.comparable.today - overview.comparable.previousClose;
  const conDiferencia = Math.round(diferencia) !== 0;
  return (
    <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
      <SuperKpi
        label="MRR"
        icono={DollarSign}
        tono="teal"
        value={formatSoles(overview.mrr.total)}
        definicion={DEF.mrr}
        variacion={
          conDiferencia
            ? { texto: `${formatSoles(Math.abs(diferencia))} vs cierre ${monthShort(mesAnterior)}`, sube: diferencia > 0 }
            : undefined
        }
        sub={
          <>
            {!conDiferencia && <span className="block">{`= cierre ${monthShort(mesAnterior)}`}</span>}
            <span className="block">
              planes {formatSoles(overview.mrr.plans)} · add-ons {formatSoles(overview.mrr.addOns)} · RUC extra{" "}
              {formatSoles(overview.mrr.extraRuc)}
            </span>
          </>
        }
        meta={{ actual: overview.mrr.total, objetivo: overview.goals.mrr, formato: formatSoles }}
      />
      <SuperKpi
        label="Clientes activos"
        icono={Users}
        tono="green"
        value={formatNumber(overview.payingCustomers)}
        definicion={DEF.pagan}
        meta={{ actual: overview.payingCustomers, objetivo: overview.goals.customers, formato: formatNumber }}
      />
      <SuperKpi label="Nuevos este mes" icono={UserPlus} tono="blue" value={numeroO(actual?.newCustomers)} definicion={DEF.nuevos} />
      <SuperKpi
        label="Churn"
        icono={Flame}
        tono="red"
        value={numeroO(anterior?.lost)}
        definicion={DEF.bajas}
        sub={anterior ? `${formatSoles(anterior.lostAmount)} por mes · ${monthName(mesAnterior)}` : "sin datos del mes"}
      />
    </div>
  );
}

/** La segunda fila del mockup: Powip no tiene trials, cobrado del día ni agenda de demos. */
export function KpisEjemplo() {
  const { trials, conversion, ingresosHoy, demosHoy } = KPIS_EJEMPLO;
  return (
    <SoloEjemplo>
      <div className="mt-3.5 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <SuperKpi label="Trials activos" icono={Target} tono="amber" value={formatNumber(trials)} sub={<InsigniaEjemplo />} />
        <SuperKpi
          label="Conversión trial→pago"
          icono={TrendingUp}
          tono="teal"
          value={conversion.valor}
          variacion={{ texto: conversion.variacion, sube: true }}
          sub={<InsigniaEjemplo />}
        />
        <SuperKpi
          label="Ingresos hoy"
          icono={ShoppingCart}
          tono="green"
          value={formatSoles(ingresosHoy.valor)}
          sub={
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <span>{ingresosHoy.actualizado}</span>
              <InsigniaEjemplo />
            </span>
          }
        />
        <SuperKpi label="Demos hoy" icono={CalendarDays} tono="blue" value={formatNumber(demosHoy)} sub={<InsigniaEjemplo />} />
      </div>
    </SoloEjemplo>
  );
}

/** «MRR — últimos 12 meses» y «Clientes activos — 12 meses»: los cierres de `admin/overview`, desde el primer movimiento. */
export function Tendencias({ overview }: { overview: AdminOverview }) {
  const meses = mesesConMovimiento(overview.months).slice(-12);
  const pocos = meses.length < 2;
  const nota = <p className="text-[11px] text-pc-text-muted">Todavía no hay dos meses con datos.</p>;
  return (
    <>
      <Tarjeta titulo="MRR — últimos 12 meses" herramientas={<span className="text-[13px] font-extrabold text-pc-text">{formatSoles(overview.mrr.total)}</span>}>
        {pocos ? nota : <Sparkline datos={meses.map((m) => m.closingMrr)} color="var(--sa-primary)" etiqueta="MRR al cierre de cada mes, últimos 12 meses" />}
      </Tarjeta>
      <Tarjeta
        titulo="Clientes activos — 12 meses"
        herramientas={<span className="text-[13px] font-extrabold text-pc-text">{formatNumber(overview.payingCustomers)}</span>}
      >
        {pocos ? (
          nota
        ) : (
          <Sparkline datos={meses.map((m) => m.closingCustomers)} color="var(--sa-blue)" etiqueta="Clientes al cierre de cada mes, últimos 12 meses" />
        )}
      </Tarjeta>
    </>
  );
}

/**
 * «Alertas importantes»: los primeros 5 avisos de «Qué atender hoy», sin enlace (cada uno lo tiene en el Centro de
 * Acción). Una lista vacía solo es un «todo bien» si ya llegó todo y se pudo leer todo.
 */
export function AlertasImportantes({ avisos, esperando, incompleto }: { avisos: InsightsAlert[]; esperando: boolean; incompleto: boolean }) {
  const primeros = avisos.slice(0, 5);
  // Mientras se espera y no llegó ningún aviso, un «(0)» sería un cero inventado: va sin cuenta.
  const verTodas = esperando && avisos.length === 0 ? "Ver todas" : `Ver todas (${avisos.length})`;
  return (
    <Tarjeta titulo="Alertas importantes" accion={{ texto: verTodas, href: "#centro-de-accion" }}>
      {primeros.length === 0 ? (
        esperando ? (
          <p role="status" className="text-[12px] text-pc-text-muted">
            Cargando…
          </p>
        ) : (
          <p className="text-[12px] text-pc-text-muted">{incompleto ? "Sin avisos con los datos que llegaron" : "No hay nada para atender hoy"}</p>
        )
      ) : (
        <ul className="divide-y divide-pc-border-soft">
          {primeros.map((aviso) => (
            <li key={aviso.id} className="flex items-start gap-2.5 py-2 text-[12px] font-medium text-pc-text">
              <span aria-hidden="true" className={cn("mt-[5px] size-2 shrink-0 rounded-full", PUNTO_AVISO[aviso.tone])} />
              <span>{aviso.text}</span>
            </li>
          ))}
        </ul>
      )}
      {esperando && primeros.length > 0 && <p className="mt-2 text-[11px] text-pc-text-muted">Todavía cargando algunos datos</p>}
      {incompleto && <p className="mt-2 text-[11px] text-pc-bad">No se pudieron leer todos los datos.</p>}
    </Tarjeta>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Composición de clientes
// ---------------------------------------------------------------------------------------------------------------

/** El cuadrito de 4 números del mockup (`pvs`). */
function Cifra({ valor, etiqueta }: { valor: ReactNode; etiqueta: string }) {
  return (
    <div className="flex-1 rounded-[10px] bg-pc-surface-muted px-2 py-2.5 text-center">
      <div className="text-[15px] font-extrabold tabular-nums text-pc-text">{valor}</div>
      <div className="mt-0.5 text-[9.5px] uppercase tracking-[0.3px] text-pc-text-muted">{etiqueta}</div>
    </div>
  );
}

/**
 * Dona con los segmentos del mes en curso que manda el servidor (Recurrentes = renovaron, Nuevos, Reactivados = volvieron)
 * y al centro los que pagan hoy. Sin porcentajes. «En riesgo» es un conteo de insights, no un segmento.
 */
export function ComposicionClientes({ overview, enRiesgo }: { overview: AdminOverview; enRiesgo: number | null | undefined }) {
  const { mesActual, mesAnterior, actual, anterior } = mesesDe(overview);
  const segmentos = [
    { etiqueta: "Recurrentes", valor: actual?.renewed, color: "var(--sa-primary)" },
    { etiqueta: "Nuevos este mes", valor: actual?.newCustomers, color: "var(--sa-green)" },
    { etiqueta: "Reactivados", valor: actual?.returned, color: "var(--sa-blue)" },
  ];
  const pagan = formatNumber(overview.payingCustomers);
  const descripcion = `Clientes de ${monthName(mesActual)}: ${segmentos.map((s) => `${numeroO(s.valor)} ${s.etiqueta.toLowerCase()}`).join(", ")}. ${pagan} pagan hoy.`;
  const churn = anterior
    ? `${formatNumber(anterior.lost)} ${plural(anterior.lost, "cliente", "clientes")}`
    : "sin datos del mes";
  return (
    <Tarjeta titulo="Composición de clientes" herramientas={<span className="text-[11px] font-semibold text-pc-text-muted">{`${pagan} pagan hoy`}</span>}>
      <div className="flex flex-wrap items-center gap-5">
        {/* El centro son los que pagan hoy, no la suma de los segmentos: por eso no dice «Total». */}
        <Dona segmentos={segmentos.map((s) => ({ ...s, valor: s.valor ?? 0 }))} centro={pagan} pieCentro="pagan hoy" etiqueta={descripcion} />
        <ul className="min-w-[10rem] flex-1 space-y-2 text-[12px]">
          {segmentos.map((s) => (
            <li key={s.etiqueta} className="flex items-center gap-2">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-[3px]" style={{ background: s.color }} />
              <span className="mr-auto text-pc-text">{s.etiqueta}</span>
              <span className="font-bold tabular-nums text-pc-text">{numeroO(s.valor)}</span>
            </li>
          ))}
          <li className="flex items-center gap-2 text-pc-text-muted">
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-[3px] border-2 border-[color:var(--sa-amber)]" />
            <span>{`En riesgo: ${typeof enRiesgo === "number" ? formatNumber(enRiesgo) : "—"}`}</span>
          </li>
          <SoloEjemplo>
            <li className="flex flex-wrap items-center gap-2 text-pc-text-muted">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-[3px] border-2 border-dashed border-pc-border" />
              <span>{`En trial: ${KPIS_EJEMPLO.trials}`}</span>
              <span aria-hidden="true">·</span>
              <InsigniaEjemplo />
            </li>
          </SoloEjemplo>
        </ul>
      </div>
      <p className="mt-2.5 border-t border-pc-border-soft pt-2.5 text-[11.5px] text-pc-text-muted">
        {`Churn de ${monthName(mesAnterior)}: ${churn} · Reactivados en ${monthName(mesActual)}: ${numeroO(actual?.returned)}`}
      </p>
    </Tarjeta>
  );
}

/** Barras proporcionales al mayor valor (solo visual) con el monto que manda el servidor a la derecha. */
function BarrasMonto({ filas }: { filas: { etiqueta: string; valor: number | undefined; color: string }[] }) {
  const mayor = Math.max(0, ...filas.map((f) => f.valor ?? 0));
  return (
    <ul className="space-y-2.5">
      {filas.map((f) => (
        <li key={f.etiqueta} className="flex items-center gap-3 text-[12px]">
          <span className="w-44 shrink-0 text-pc-text">{f.etiqueta}</span>
          <span aria-hidden="true" className="h-2 flex-1 overflow-hidden rounded-full bg-pc-border-soft">
            <span
              className="block h-full rounded-full"
              style={{ width: `${mayor > 0 ? ((f.valor ?? 0) / mayor) * 100 : 0}%`, background: f.color }}
            />
          </span>
          <span className="w-20 shrink-0 text-right font-bold tabular-nums text-pc-text">{formatSoles(f.valor)}</span>
        </li>
      ))}
    </ul>
  );
}

/** «Ingreso: nuevo vs recurrente» con la cascada del MRR del mes en curso (servidor) y el NRR del mes. */
export function IngresoNuevoRecurrente({ overview }: { overview: AdminOverview }) {
  const { actual } = mesesDe(overview);
  return (
    <Tarjeta titulo="Ingreso: nuevo vs recurrente" definicion={DEF.ingreso}>
      <BarrasMonto
        filas={[
          { etiqueta: "MRR al inicio del mes", valor: actual?.openingMrr, color: "var(--sa-primary)" },
          { etiqueta: "MRR nuevo (altas del mes)", valor: actual?.newMrr, color: "var(--sa-green)" },
          { etiqueta: "MRR que volvió", valor: actual?.returnedMrr, color: "var(--sa-blue)" },
        ]}
      />
      <div className="mt-3 flex gap-2.5">
        <Cifra valor={numeroO(actual?.renewed)} etiqueta="Recurrentes" />
        <Cifra valor={numeroO(actual?.newCustomers)} etiqueta="Nuevos" />
        <Cifra valor={numeroO(actual?.returned)} etiqueta="Reactivados" />
        <Cifra valor={porcentaje(actual?.nrr)} etiqueta="NRR del mes" />
      </div>
    </Tarjeta>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// 2. Salud de la Plataforma
// ---------------------------------------------------------------------------------------------------------------

const ESTADO_FILA: Record<EstadoFila, { texto: string; tono: "ok" | "info" | "bad" | "neutro" }> = {
  OPERATIVO: { texto: "Operativo", tono: "ok" },
  NUEVO: { texto: "Nuevo", tono: "info" },
  CON_FALLAS: { texto: "Con fallas", tono: "bad" },
  PROXIMAMENTE: { texto: "Próximamente", tono: "neutro" },
};

interface FilaSalud {
  clave: string;
  emoji: string;
  nombre: string;
  estado: EstadoFila | null;
  uptime: UptimeFila | null;
}

/**
 * «{n} de {total} servicios de Powip responden»: lento responde; uno sin configurar no entra en el total y se dice aparte
 * («· N sin configurar»).
 */
function textoServicios(servicios: Servicios): string {
  const medidos = servicios.servicios.filter((s) => s.estado !== "sin-configurar");
  const sinConfigurar = servicios.servicios.length - medidos.length;
  const responden = medidos.filter((s) => s.estado === "ok" || s.estado === "lento").length;
  const texto = `${responden} de ${medidos.length} servicios de Powip responden`;
  return sinConfigurar > 0 ? `${texto} · ${sinConfigurar} sin configurar` : texto;
}

/**
 * La lista del monitor de integraciones (canales, couriers, pagos y apps) con su estado y su uptime de 30 días, con el
 * mismo formato que Integraciones (piso a un decimal: con una falla nunca se ve 100).
 */
export function SaludPlataforma({ monitor, servicios }: { monitor: RespuestaMonitor["monitor"]; servicios: QueryBloque<Servicios> }) {
  // Couriers y apps no traen uptime: «—».
  const fila = (f: FilaBase, uptime: UptimeFila | null): FilaSalud => ({
    clave: f.codigo,
    emoji: f.emoji,
    nombre: f.nombre,
    estado: f.estado,
    uptime,
  });
  const filas: FilaSalud[] = [
    ...monitor.canales.filas.map((f) => fila(f, f.uptime)),
    ...monitor.couriers.filas.map((f) => fila(f, null)),
    ...monitor.pagos.filas.map((f) => fila(f, f.uptime)),
    ...monitor.apps.filas.map((f) => fila(f, null)),
  ];
  const faltan = [
    ...new Set([monitor.canales, monitor.couriers, monitor.pagos, monitor.apps].filter((s) => s.error).flatMap((s) => s.faltan)),
  ];
  return (
    <Caja>
      {servicios.isError ? (
        <FranjaFuente
          nombre="servicios de Powip"
          error={servicios.error}
          onReintentar={() => void servicios.refetch()}
          reintentando={!!servicios.isFetching}
        />
      ) : (
        <p className="mb-2 text-[11.5px] font-semibold text-pc-text-muted">
          {servicios.data ? textoServicios(servicios.data) : "Cargando servicios de Powip…"}
        </p>
      )}
      {filas.length === 0 ? (
        <p className="text-[12px] text-pc-text-muted">El monitor no trajo integraciones.</p>
      ) : (
        <ul className="divide-y divide-pc-border-soft">
          {filas.map((f) => (
            <li key={f.clave} className="flex items-center gap-2.5 py-2 text-[12.5px]">
              <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-lg bg-pc-surface-muted text-[14px]">
                {f.emoji}
              </span>
              <span className="mr-auto font-semibold text-pc-text">{f.nombre}</span>
              {f.estado ? (
                <Pastilla tono={ESTADO_FILA[f.estado].tono}>{ESTADO_FILA[f.estado].texto}</Pastilla>
              ) : (
                <span className="text-pc-text-muted">—</span>
              )}
              <span className="w-14 shrink-0 text-right text-[11.5px] tabular-nums text-pc-text-muted">{formatearUptime(f.uptime?.fraccion)}</span>
            </li>
          ))}
        </ul>
      )}
      {faltan.length > 0 && (
        <p className="mt-2 text-[11px] text-pc-text-muted">{`Sin datos de ${faltan.join(", ")}: lo que depende de eso dice «—».`}</p>
      )}
    </Caja>
  );
}

/** «Infraestructura»: telemetría que Powip no junta (las 8 métricas del mockup). */
export function InfraestructuraEjemplo() {
  return (
    <SoloEjemplo>
      <Tarjeta titulo="Infraestructura" insignia={<InsigniaEjemplo />} className="mt-3.5">
        <dl className="grid grid-cols-4 gap-2">
          {INFRAESTRUCTURA_EJEMPLO.map((m) => (
            <div key={m.etiqueta} className="rounded-[10px] bg-pc-surface-muted px-1.5 py-2 text-center">
              <dd className="text-[13px] font-extrabold text-pc-text">{m.valor}</dd>
              <dt className="text-[9.5px] uppercase text-pc-text-muted">{m.etiqueta}</dt>
            </div>
          ))}
        </dl>
      </Tarjeta>
    </SoloEjemplo>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// 3. Actividad en tiempo real (ejemplo)
// ---------------------------------------------------------------------------------------------------------------

export function ActividadEjemplo() {
  return (
    <Tarjeta titulo="Eventos de la red" insignia={<InsigniaEjemplo />}>
      <ul className="divide-y divide-pc-border-soft">
        {ACTIVIDAD_EJEMPLO.map((e) => (
          <li key={`${e.hace}-${e.negocio}`} className="flex items-center gap-2 py-2 text-[12px]">
            <span className="w-16 shrink-0 text-[11px] text-pc-text-muted">{e.hace}</span>
            <span className="flex w-28 shrink-0 items-center gap-1.5 font-bold text-pc-text">
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: e.color }} />
              {e.negocio}
            </span>
            <span className="mr-auto text-pc-text">{e.accion}</span>
            <span className="text-[11px] text-pc-text-muted">{e.referencia}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2.5 text-center">
        <Pastilla tono="ok">{`${CONECTADOS_EJEMPLO} conectados en tiempo real`}</Pastilla>
      </p>
    </Tarjeta>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// 4. Clientes (Empresas)
// ---------------------------------------------------------------------------------------------------------------

/** Los pedidos creados en 30 días (`usage.created`, lo cuenta el servidor). */
function pedidosTexto(r: InsightsRow): string {
  if (!r.companyId) return "—";
  return r.usage ? formatNumber(r.usage.created) : "sin datos";
}

/**
 * La tabla corta del mockup: Empresa · Plan · MRR · Pedidos 30d · Último acceso · Estado, de las filas que llegan. Sin
 * filas, «Todavía no hay empresas» solo si se leyeron las fuentes que las arman (`faltan` vacío); si no, se dice qué no
 * se pudo leer.
 */
export function TablaEmpresas({
  rows,
  now,
  faltan = [],
  onReintentar,
  reintentando = false,
}: {
  rows: InsightsRow[];
  now: Date;
  /** Las fuentes de las filas (suscripciones, empresas) que el servidor marcó en ERROR, por su nombre. */
  faltan?: string[];
  onReintentar: () => void;
  reintentando?: boolean;
}) {
  if (rows.length === 0) {
    return faltan.length > 0 ? (
      <FranjaFuente nombre={enLista(faltan)} onReintentar={onReintentar} reintentando={reintentando} />
    ) : (
      <Caja>
        <p className="text-[12px] text-pc-text-muted">Todavía no hay empresas.</p>
      </Caja>
    );
  }
  const th = "px-2 py-2 text-left text-[10.5px] font-bold uppercase tracking-[0.3px] text-pc-text-muted";
  return (
    <Caja className="overflow-x-auto px-2.5 py-2">
      <table className="w-full min-w-[34rem] text-[12px]">
        <thead>
          <tr className="border-b border-pc-border">
            <th className={th}>Empresa</th>
            <th className={th}>Plan</th>
            <th className={th}>MRR</th>
            <th className={th}>Pedidos 30d</th>
            <th className={th}>Último acceso</th>
            <th className={th}>Estado</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-b border-pc-border-soft last:border-b-0">
              <td className="px-2 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <AvatarInicial nombre={r.name} id={r.key} />
                  <Link
                    href={hrefPerfil(r.key)}
                    className="max-w-[11rem] truncate font-semibold text-pc-text outline-none hover:text-pc-primary hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary"
                  >
                    {r.name}
                  </Link>
                </div>
              </td>
              <td className="px-2 py-2">{r.client?.plan ? <Pastilla tono="teal">{r.client.plan}</Pastilla> : "—"}</td>
              <td className="px-2 py-2 font-bold tabular-nums">{r.client && r.client.mrr > 0 ? formatSoles(r.client.mrr) : "—"}</td>
              <td className="px-2 py-2 tabular-nums">{pedidosTexto(r)}</td>
              <td className="px-2 py-2 text-pc-text-muted">{r.signInKnown ? haceTexto(r.lastSignInAt, now) : "sin datos"}</td>
              <td className="px-2 py-2">
                <EstadoCliente state={r.state} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Caja>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// 5. Clientes en Riesgo
// ---------------------------------------------------------------------------------------------------------------

/** Las pastillas de la columna «Señales» de Empresas: reglas que cumple (las cuenta el servidor) y sus razones. */
function SenalesFila({ r }: { r: InsightsRow }) {
  const { count, risk, opportunities } = r.signals;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {count.risk > 0 && (
        <PastillaConRazones tono="bad" razones={risk.map((s) => s.detail)}>
          {`${count.risk} de riesgo`}
        </PastillaConRazones>
      )}
      {count.opportunities > 0 && (
        <PastillaConRazones tono="info" razones={opportunities.map((s) => s.detail)}>
          {`${count.opportunities} ${plural(count.opportunities, "oportunidad", "oportunidades")}`}
        </PastillaConRazones>
      )}
    </span>
  );
}

/** Los clientes en riesgo de más MRR (riesgo de `admin/insights`), con sus señales y el enlace a su perfil. */
export function RiesgoReal({ data }: { data: AdminInsights }) {
  const filas = clientesEnRiesgo(data.rows);
  const total = data.filterCounts["en-riesgo"];
  const faltanFuentes = Object.values(data.sources).some((estado) => estado === "ERROR");
  return (
    <Tarjeta
      titulo="En riesgo hoy"
      subtitulo={typeof total === "number" ? `${formatNumber(total)} en total · los de más MRR` : undefined}
      definicion={data.riskHelp}
    >
      {filas.length === 0 ? (
        <p className="text-[12px] text-pc-text-muted">{faltanFuentes ? "Sin clientes en riesgo con los datos que llegaron" : "Ningún cliente en riesgo hoy"}</p>
      ) : (
        <ul className="divide-y divide-pc-border-soft">
          {filas.map((r) => (
            <li key={r.key} className="flex flex-wrap items-center gap-2 py-2 text-[12px]">
              <AvatarInicial nombre={r.name} id={r.key} />
              <span className="min-w-0 max-w-[9rem] truncate font-semibold text-pc-text">{r.name}</span>
              <span className="font-bold tabular-nums text-pc-text">{r.client && r.client.mrr > 0 ? formatSoles(r.client.mrr) : "—"}</span>
              <SenalesFila r={r} />
              <Link
                href={hrefPerfil(r.key)}
                className="ml-auto whitespace-nowrap text-[11.5px] font-semibold text-pc-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary"
              >
                Ver perfil
              </Link>
            </li>
          ))}
        </ul>
      )}
      {faltanFuentes && filas.length > 0 && (
        <p className="mt-2 text-[11px] text-pc-text-muted">Faltan datos: la lista puede quedarse corta.</p>
      )}
    </Tarjeta>
  );
}

/** El medidor, los factores y los «críticos» del mockup: insights no trae puntaje ni factores. */
export function RiesgoEjemplo() {
  return (
    <SoloEjemplo>
      <Tarjeta titulo="Probabilidad de churn" insignia={<InsigniaEjemplo />} className="mt-3.5">
        <div className="flex items-center gap-3.5">
          <div className="w-[108px] shrink-0 text-center">
            <Medidor valor={RIESGO_EJEMPLO.probabilidad} color="var(--sa-red)" etiqueta={`Probabilidad promedio de churn: ${RIESGO_EJEMPLO.probabilidad} %`} />
            <p className="text-[10px] leading-tight text-pc-text-muted">Prob. promedio de churn</p>
          </div>
          <ul className="flex-1 space-y-1.5 text-[11.5px] text-pc-text">
            {RIESGO_EJEMPLO.factores.map((f) => (
              <li key={f} className="flex items-center gap-1.5">
                <X aria-hidden="true" className="size-3.5 shrink-0 text-pc-bad" />
                {f}
              </li>
            ))}
          </ul>
        </div>
        <div className="mt-3 border-t border-pc-border-soft pt-2.5">
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.4px] text-pc-text-muted">Clientes críticos (score &gt; 80 %)</p>
          <ul>
            {RIESGO_EJEMPLO.criticos.map((c) => (
              <li key={c.negocio} className="flex items-center gap-2.5 py-1.5 text-[12px]">
                <AvatarInicial nombre={c.negocio} id={c.negocio} />
                <span className="font-semibold text-pc-text">{c.negocio}</span>
                <span className="font-extrabold text-pc-bad">{c.score}</span>
                <span className="ml-auto text-[11px] text-pc-text-muted">{c.ultimoAcceso}</span>
                <button
                  type="button"
                  onClick={todaviaNoDisponible}
                  className="rounded-lg border border-pc-border bg-pc-card px-2.5 py-1 text-[11.5px] font-semibold text-pc-text outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary"
                >
                  Contactar
                </button>
              </li>
            ))}
          </ul>
        </div>
      </Tarjeta>
    </SoloEjemplo>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// 6. Embudo Comercial
// ---------------------------------------------------------------------------------------------------------------

/** Un número chico con su etiqueta, como «Conversión global» y «Tiempo del ciclo» del mockup. */
function Metrica({ valor, etiqueta, extra }: { valor: string; etiqueta: ReactNode; extra?: ReactNode }) {
  return (
    <div className="flex-1 rounded-[10px] bg-pc-surface-muted px-2.5 py-2.5 text-center">
      <div className="text-[16px] font-extrabold tabular-nums text-pc-text">{valor}</div>
      <div className="mt-0.5 inline-flex items-center gap-1 text-[9.5px] uppercase text-pc-text-muted">{etiqueta}</div>
      {extra && <div className="mt-1">{extra}</div>}
    </div>
  );
}

/**
 * Los leads por etapa del CRM (`states_count` del resumen del pipeline) y, con la cola de Activación, «En activación» y
 * «Activos». La efectividad la calcula el servidor. Sin el resumen del CRM no se dibujan pasos: serían ceros falsos.
 */
export function EmbudoComercial({
  pipeline,
  activacion,
}: {
  pipeline: QueryBloque<Pick<PipelineSummary, "states_count" | "effectiveness">>;
  activacion: QueryBloque<AdminOnboarding>;
}) {
  if (pipeline.isError) {
    return (
      <FranjaFuente
        nombre="el resumen del CRM"
        error={pipeline.error}
        onReintentar={() => void pipeline.refetch()}
        reintentando={!!pipeline.isFetching}
      />
    );
  }
  if (!pipeline.data) {
    return (
      <div role="status" aria-label="Cargando el embudo comercial">
        <Skeleton className="h-56 w-full rounded-[14px]" />
      </div>
    );
  }
  const efectividad = pipeline.data.effectiveness;
  return (
    <Caja>
      <p className="mb-2.5 text-[11px] text-pc-text-muted">Leads por etapa del CRM y clientes de la cola de Activación</p>
      <Embudo pasos={pasosEmbudo(pipeline.data.states_count, activacion.data)} />
      {activacion.isError && (
        <p className="mt-2 text-[11px] text-pc-text-muted">No se pudo leer la cola de Activación: faltan «En activación» y «Activos».</p>
      )}
      <div className="mt-3 flex gap-2.5">
        <Metrica
          valor={typeof efectividad === "number" && Number.isFinite(efectividad) ? `${efectividad}%` : "—"}
          etiqueta={
            <>
              Efectividad
              <Definicion termino="Efectividad">{DEF.efectividad}</Definicion>
            </>
          }
        />
        <SoloEjemplo>
          <Metrica valor={CICLO_EJEMPLO} etiqueta="Tiempo del ciclo" extra={<InsigniaEjemplo />} />
        </SoloEjemplo>
      </div>
    </Caja>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// 7. KPIs de Producto y 8. Soporte & Experiencia (ejemplo)
// ---------------------------------------------------------------------------------------------------------------

/** Barras de adopción (`.adopt` del mockup) con el valor escrito a la derecha. */
function BarrasAdopcion({ filas }: { filas: readonly { etiqueta: string; ancho: number; valor: string }[] }) {
  return (
    <ul className="space-y-2">
      {filas.map((f) => (
        <li key={f.etiqueta} className="flex items-center gap-2.5 text-[11.5px]">
          <span className="w-32 shrink-0 text-pc-text">{f.etiqueta}</span>
          <span aria-hidden="true" className="h-2 flex-1 overflow-hidden rounded-full bg-pc-border-soft">
            <span className="block h-full rounded-full bg-pc-primary" style={{ width: `${f.ancho}%` }} />
          </span>
          <span className="w-9 shrink-0 text-right font-bold tabular-nums text-pc-text">{f.valor}</span>
        </li>
      ))}
    </ul>
  );
}

const SUBTITULO_BLOQUE = "mb-2 text-[11px] font-bold uppercase tracking-[0.4px] text-pc-text-muted";

export function ProductoEjemplo() {
  return (
    <Tarjeta titulo="Uso y adopción" insignia={<InsigniaEjemplo />}>
      <div className="mb-3.5 grid grid-cols-4 gap-2">
        {PRODUCTO_EJEMPLO.metricas.map((m) => (
          <div key={m.etiqueta} className="rounded-[10px] bg-pc-surface-muted px-1 py-2 text-center">
            <div className="text-[15px] font-extrabold text-pc-text">{m.valor}</div>
            <div className="text-[9.5px] uppercase text-pc-text-muted">{m.etiqueta}</div>
            <div className="text-[9.5px] font-bold text-pc-ok">{`▲ ${m.variacion}`}</div>
          </div>
        ))}
      </div>
      <p className={SUBTITULO_BLOQUE}>Adopción de módulos</p>
      <BarrasAdopcion filas={PRODUCTO_EJEMPLO.adopcion.map((a) => ({ etiqueta: a.modulo, ancho: a.porcentaje, valor: `${a.porcentaje}%` }))} />
    </Tarjeta>
  );
}

export function SoporteEjemplo() {
  const mayor = Math.max(...SOPORTE_EJEMPLO.temas.map((t) => t.tickets));
  return (
    <Tarjeta titulo="Tickets y satisfacción" insignia={<InsigniaEjemplo />}>
      <div className="grid grid-cols-5 gap-2">
        {SOPORTE_EJEMPLO.metricas.map((m) => (
          <div key={m.etiqueta} className="rounded-[10px] bg-pc-surface-muted px-1 py-2.5 text-center">
            <div className="text-[15px] font-extrabold text-pc-text">{m.valor}</div>
            <div className="mt-0.5 text-[9px] uppercase text-pc-text-muted">{m.etiqueta}</div>
          </div>
        ))}
      </div>
      <div className="mt-3.5 flex flex-wrap gap-5 border-t border-pc-border-soft pt-3">
        <div className="min-w-[12rem] flex-1">
          <p className={SUBTITULO_BLOQUE}>Top temas</p>
          <BarrasAdopcion
            filas={SOPORTE_EJEMPLO.temas.map((t) => ({ etiqueta: t.tema, ancho: (t.tickets / mayor) * 100, valor: String(t.tickets) }))}
          />
        </div>
        <div className="w-[130px] shrink-0 text-center">
          <p className={SUBTITULO_BLOQUE}>Satisfacción</p>
          <p aria-label={`${SOPORTE_EJEMPLO.estrellas} de 5 estrellas`} className="text-[18px] tracking-[2px] text-[color:var(--sa-amber)]">
            {"★".repeat(SOPORTE_EJEMPLO.estrellas)}
            <span className="text-pc-border">{"★".repeat(5 - SOPORTE_EJEMPLO.estrellas)}</span>
          </p>
          <p className="mt-1 text-[22px] font-extrabold text-pc-text">{SOPORTE_EJEMPLO.csat}</p>
          <p className="text-[10px] text-pc-text-muted">CSAT global</p>
        </div>
      </div>
    </Tarjeta>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// ★ Centro de Acción
// ---------------------------------------------------------------------------------------------------------------

/**
 * La lista de «Qué atender hoy» como tareas: cada aviso con su enlace y un botón para tacharlo. Tachar es solo visual
 * (estado local, como en el mockup): no se guarda ni se manda nada.
 */
export function ListaCentroDeAccion({ avisos }: { avisos: InsightsAlert[] }) {
  const [hechas, setHechas] = useState<ReadonlySet<string>>(() => new Set());
  const alternar = (id: string) =>
    setHechas((antes) => {
      const despues = new Set(antes);
      if (despues.has(id)) despues.delete(id);
      else despues.add(id);
      return despues;
    });
  return (
    <ul className="mt-2 divide-y divide-pc-border-soft">
      {avisos.map((aviso) => {
        const hecha = hechas.has(aviso.id);
        return (
          <li key={aviso.id} className="flex items-center gap-3 py-2">
            <button
              type="button"
              aria-pressed={hecha}
              aria-label={`Marcar como hecha: ${aviso.text}`}
              onClick={() => alternar(aviso.id)}
              className={cn(
                "grid size-[18px] shrink-0 place-items-center rounded-full border-2 outline-none focus-visible:ring-2 focus-visible:ring-pc-primary",
                hecha ? "border-pc-ok bg-pc-ok text-white" : "border-pc-border text-transparent hover:border-pc-primary",
              )}
            >
              <Check aria-hidden="true" className="size-3" />
            </button>
            <span aria-hidden className={cn("size-2 shrink-0 rounded-full", PUNTO_AVISO[aviso.tone])} />
            <span className={cn("mr-auto", hecha && "text-pc-text-muted line-through")}>{aviso.text}</span>
            <Link
              href={aviso.href}
              aria-label={`Ver: ${aviso.text}`}
              className="whitespace-nowrap font-semibold text-pc-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary"
            >
              Ver →
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Cobranza y cierre; Movimiento por mes (los de hoy, después de los bloques del mockup)
// ---------------------------------------------------------------------------------------------------------------

/** «Cobrado en {mes}», «En mora» y el gráfico «MRR al cierre y clientes» (§11.3: lo de hoy no se quita). */
export function CobranzaYCierre({ overview }: { overview: AdminOverview }) {
  const { mesActual } = mesesDe(overview);
  const meses = mesesConMovimiento(overview.months);
  return (
    <section aria-label="Cobranza y cierre" className="min-w-0">
      <SecHead numero={<Banknote aria-hidden="true" />} titulo="Cobranza y cierre" subtitulo="Lo cobrado en el mes, la mora y el MRR al cierre de cada mes" />
      <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
        <div className="grid content-start gap-3.5">
          <SuperKpi
            label={`Cobrado en ${monthName(mesActual)}`}
            icono={Banknote}
            tono="teal"
            value={formatSoles(overview.collected.total)}
            definicion={DEF.cobrado}
            sub={`proyección ${formatSoles(overview.projection.total)}`}
          />
          <SuperKpi
            label="En mora"
            icono={AlertTriangle}
            tono="red"
            value={formatNumber(overview.overdue.customers)}
            definicion={DEF.mora}
            sub={formatSoles(overview.overdue.amount)}
          />
        </div>
        <Tarjeta titulo="MRR al cierre y clientes" subtitulo="Desde el primer pago registrado; entre paréntesis, clientes al cierre">
          {meses.length === 0 ? (
            <p className="text-[12px] text-pc-text-muted">Todavía no hay meses con pagos.</p>
          ) : (
            <LineChart
              ariaLabel="MRR al cierre de cada mes"
              etiquetas={meses.map((m) => `${monthShort(m.month)} (${m.closingCustomers})`)}
              series={[{ id: "mrr", nombre: "MRR al cierre", color: COLORES[0], valores: meses.map((m) => m.closingMrr) }]}
              formatAxis={axisSoles}
              formatValue={formatSoles}
            />
          )}
        </Tarjeta>
      </div>
    </section>
  );
}

/** «Movimiento por mes»: clientes que entraron, renovaron, volvieron y se fueron, desde el primer movimiento. */
export function MovimientoPorMes({ overview }: { overview: AdminOverview }) {
  const meses = mesesConMovimiento(overview.months);
  return (
    <SeccionDashboard
      numero={<TrendingUp aria-hidden="true" />}
      titulo="Movimiento por mes"
      subtitulo="Clientes que entraron, renovaron, volvieron y se fueron"
      primero={false}
    >
      <Caja>
        {meses.length === 0 ? (
          <p className="text-[12px] text-pc-text-muted">Todavía no hay meses con movimiento.</p>
        ) : (
          <LineChart
            ariaLabel="Movimiento de clientes por mes"
            etiquetas={meses.map((m) => monthShort(m.month))}
            series={[
              { id: "nuevos", nombre: "Nuevos", color: COLORES[0], valores: meses.map((m) => m.newCustomers) },
              { id: "renovaron", nombre: "Renovaron", color: COLORES[1], valores: meses.map((m) => m.renewed) },
              { id: "volvieron", nombre: "Volvieron", color: COLORES[2], valores: meses.map((m) => m.returned) },
              { id: "bajas", nombre: "Bajas", color: COLORES[3], valores: meses.map((m) => m.lost) },
            ]}
            formatAxis={axisNumber}
            formatValue={formatNumber}
          />
        )}
      </Caja>
    </SeccionDashboard>
  );
}

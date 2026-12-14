"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { AdminTable, type ColumnaTabla } from "@/app/administracion/_components/ui";
import { ShopifyHealthCard } from "@/components/superadmin/ShopifyHealthCard";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { formatNumber, formatSoles, formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { useMonitor, useServicios, useSuperadminCompanies } from "@/hooks/useSuperadminData";
import type {
  EstadoFila,
  FilaApp,
  FilaCanal,
  FilaCourier,
  FilaPago,
  KpisMonitor,
  Monitor,
  Problemas,
  ProblemasIntegraciones,
  SeccionMonitor,
  ServicioSalud,
  Servicios,
  UptimeFila,
} from "@/lib/server/plataforma";
import { haceTexto, horaLima } from "@/lib/superadmin/fechas";
import { hrefPerfil } from "@/lib/superadmin/perfil";
import { OperacionRed } from "./OperacionRed";
import { Bloque, Definicion, Pastilla, SuperKpi } from "./ui";

// FEAT-37 T4-3 — Integraciones (tanda-4-diseno §7.1). En este orden: cuatro indicadores, Canales, Couriers, Pasarelas de
// pago, Partners y apps, «Servicios de Powip» (plan 11), «COD de la red» y «Señales de riesgo de la red» (T5-6) y la
// tarjeta de salud de Shopify. Los números ya llegan
// calculados del servidor: acá solo se muestran. Un dato que no llegó es «—», nunca 0. Sin los botones Aprobar y
// Reconectar del dibujo ni sus notas de pie: dicen cosas que ya no son ciertas.

const SIN_DATO = "—";

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

const num = (n: number | null): string => (n === null ? SIN_DATO : formatNumber(n));
/** Soles: enteros sin decimales, el resto con 2 (igual que Unit Economics). */
const soles = (n: number | null | undefined): string =>
  typeof n !== "number" || !Number.isFinite(n) ? SIN_DATO : Number.isInteger(n) ? formatSoles(n) : formatSolesDecimales(n);
/** Décimas de punto porcentual que se ven de una fracción: 0,075 → 75 («7.5 %»). Es lo que muestra `pct` y lo que mira el rojo. */
const decimasPct = (fraccion: number | null): number | null =>
  fraccion === null || !Number.isFinite(fraccion) ? null : Math.round(fraccion * 1000);
/** Fracción a porcentaje con un decimal: 0,075 → «7.5 %». */
const pct = (fraccion: number | null): string => {
  const decimas = decimasPct(fraccion);
  return decimas === null ? SIN_DATO : `${(decimas / 10).toFixed(1)} %`;
};

/**
 * Uptime con piso a un decimal de porcentaje: 0,9996 es «99.9 %», no «100.0 %» (con una sola falla nunca se ve 100). Se
 * trunca sobre las diezmilésimas que manda el backend, con un margen de 1e-6 para que 0,57 × 10 000 (5699,999…) no se
 * coma un décimo. Sin dato (menos de 20 llamadas o solo webhooks) es «—».
 */
export function formatearUptime(fraccion: number | null | undefined): string {
  if (typeof fraccion !== "number" || !Number.isFinite(fraccion)) return SIN_DATO;
  const diezmilesimas = Math.floor(fraccion * 10_000 + 1e-6);
  const decimas = Math.floor(diezmilesimas / 10);
  return `${(decimas / 10).toFixed(1)} %`;
}

const DEF = {
  activas: "Integraciones de canales, couriers y pagos que no están en Próximamente (Operativo, Nuevo o Con fallas). Las apps no cuentan.",
  pedidos:
    "Pedidos de toda la red en los últimos 30 días cerrados más hoy (días de Lima): no anulados y sin leads, igual que «Creados» de Uso de la plataforma. Los leads se cuentan aparte.",
  gmv: "Suma del total de esos pedidos. El ticket promedio es el GMV ÷ pedidos.",
  transacciones:
    "Pagos aprobados por Mercado Pago más cobros pagados por Yape / Plin en 30 días. Comisión POWIP: la de Mercado Pago más la de Yape, si existe.",
  uptime:
    "Llamadas a la integración que salen bien ÷ todas, en los últimos 30 días (días de Lima); cuenta como falla: sin respuesta, timeout, 5xx o 429. «—»: menos de 20 llamadas o solo recibe webhooks.",
  entregados: "Entregados ÷ envíos que ya terminaron (entregados más devueltos). Los que van en camino no cuentan.",
  devoluciones: "Devueltos ÷ envíos que ya terminaron. En rojo si pasa del 10 %.",
  nuevo: "Integrada hace menos de 30 días.",
} as const;

const ESTADO_FILA: Record<EstadoFila, { texto: string; tono: "ok" | "info" | "bad" | "warn" }> = {
  OPERATIVO: { texto: "Operativo", tono: "ok" },
  NUEVO: { texto: "Nuevo", tono: "info" },
  CON_FALLAS: { texto: "Con fallas", tono: "bad" },
  PROXIMAMENTE: { texto: "Próximamente", tono: "warn" },
};

function Nombre({ emoji, nombre }: { emoji: string; nombre: string }) {
  return (
    <span className="font-semibold">
      <span aria-hidden className="mr-2 align-middle text-[15px]">
        {emoji}
      </span>
      {nombre}
    </span>
  );
}

function Estado({ fila }: { fila: { nombre: string; estado: EstadoFila | null; motivosFallas: string[] } }) {
  if (!fila.estado) return <span className="text-pc-text-muted">{SIN_DATO}</span>;
  const { texto, tono } = ESTADO_FILA[fila.estado];
  return (
    <span className="inline-flex items-center gap-1.5">
      <Pastilla tono={tono}>{texto}</Pastilla>
      {fila.estado === "CON_FALLAS" && fila.motivosFallas.length > 0 && (
        <Definicion termino={`Con fallas en ${fila.nombre}`}>{fila.motivosFallas.join(" · ")}</Definicion>
      )}
      {fila.estado === "NUEVO" && <Definicion termino={`Nuevo: ${fila.nombre}`}>{DEF.nuevo}</Definicion>}
    </span>
  );
}

const MENSAJE_META = "WhatsApp API y Meta comparten la API de Meta: el uptime es el mismo";

/** «dd-MM» de un día de Lima `YYYY-MM-DD`, cortando el texto (sin pasar por Date, que lo correría un día según la zona). */
function ddMM(dia: string | null): string | null {
  const m = dia ? /^\d{4}-(\d{2})-(\d{2})/.exec(dia) : null;
  return m ? `${m[2]}-${m[1]}` : null;
}

function Uptime({ nombre, uptime, comparteMeta }: { nombre: string; uptime: UptimeFila | null; comparteMeta?: boolean }) {
  if (!uptime) return <span className="text-pc-text-muted">{SIN_DATO}</span>;
  const desde = ddMM(uptime.medidoDesde);
  const notas: string[] = [];
  if (desde) notas.push(`midiendo desde el ${desde}`);
  if (comparteMeta) notas.push(MENSAJE_META);
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-x-1 gap-y-0.5 text-pc-text-muted">
      <span>{formatearUptime(uptime.fraccion)}</span>
      {desde && <span className="text-[10.5px]">{` · midiendo desde ${desde}`}</span>}
      {notas.length > 0 && <Definicion termino={`Uptime de ${nombre}`}>{notas.join(". ")}</Definicion>}
    </span>
  );
}

const conTip = (titulo: string, definicion: string): ReactNode => (
  <span className="inline-flex items-center gap-1">
    {titulo}
    <Definicion termino={titulo}>{definicion}</Definicion>
  </span>
);

const COLUMNAS_CANALES: ColumnaTabla<FilaCanal>[] = [
  { id: "integracion", header: "Integración", align: "left", cell: (f) => <Nombre emoji={f.emoji} nombre={f.nombre} /> },
  { id: "tiendas", header: "Tiendas", cell: (f) => num(f.tiendas) },
  {
    id: "pedidos",
    header: "Pedidos 30 d",
    cell: (f) => (
      <span className="inline-flex items-center gap-1.5">
        {num(f.pedidos)}
        {f.pedidos !== null && f.leads !== null && (
          <Definicion termino={`Pedidos de ${f.nombre}`}>{`además ${formatNumber(f.leads)} ${plural(f.leads, "lead", "leads")}`}</Definicion>
        )}
      </span>
    ),
  },
  { id: "gmv", header: "Ventas (GMV)", cell: (f) => <span className="font-bold">{soles(f.gmv)}</span> },
  { id: "ticket", header: "Ticket prom.", cell: (f) => soles(f.ticket) },
  {
    id: "uptime",
    header: conTip("Uptime", DEF.uptime),
    cell: (f) => <Uptime nombre={f.nombre} uptime={f.uptime} comparteMeta={f.comparteMeta} />,
  },
  { id: "estado", header: "Estado", align: "left", cell: (f) => <Estado fila={f} /> },
];

/** Devoluciones por encima del 10 % van en rojo (el dibujo del jefe): se compara lo que se ve, así 0,1004 («10.0 %») no se pinta de rojo. */
const LIMITE_DEVOLUCIONES_DECIMAS = 100;

const COLUMNAS_COURIERS: ColumnaTabla<FilaCourier>[] = [
  { id: "courier", header: "Courier", align: "left", cell: (f) => <Nombre emoji={f.emoji} nombre={f.nombre} /> },
  { id: "tiendas", header: "Tiendas", cell: (f) => num(f.tiendas) },
  { id: "envios", header: "Envíos 30 d", cell: (f) => num(f.envios) },
  {
    id: "entregados",
    header: conTip("Entregados", DEF.entregados),
    cell: (f) => <span className={f.entregados === null ? "text-pc-text-muted" : "font-bold text-pc-ok"}>{pct(f.entregados)}</span>,
  },
  {
    id: "devoluciones",
    header: conTip("Devoluciones", DEF.devoluciones),
    cell: (f) => (
      <span className={(decimasPct(f.devoluciones) ?? 0) > LIMITE_DEVOLUCIONES_DECIMAS ? "font-bold text-pc-bad" : "text-pc-text-muted"}>
        {pct(f.devoluciones)}
      </span>
    ),
  },
  { id: "estado", header: "Estado", align: "left", cell: (f) => <Estado fila={f} /> },
];

const COLUMNAS_PAGOS: ColumnaTabla<FilaPago>[] = [
  { id: "pasarela", header: "Pasarela", align: "left", cell: (f) => <Nombre emoji={f.emoji} nombre={f.nombre} /> },
  { id: "transacciones", header: "Transacciones 30 d", cell: (f) => num(f.transacciones) },
  { id: "monto", header: "Monto procesado", cell: (f) => <span className="font-bold">{soles(f.monto)}</span> },
  {
    id: "comision",
    header: "Comisión POWIP",
    cell: (f) => <span className={f.comision ? "font-bold text-pc-ok" : "text-pc-text-muted"}>{soles(f.comision)}</span>,
  },
  { id: "uptime", header: conTip("Uptime", DEF.uptime), cell: (f) => <Uptime nombre={f.nombre} uptime={f.uptime} /> },
  { id: "estado", header: "Estado", align: "left", cell: (f) => <Estado fila={f} /> },
];

const COLUMNAS_APPS: ColumnaTabla<FilaApp>[] = [
  { id: "integracion", header: "Integración", align: "left", cell: (f) => <Nombre emoji={f.emoji} nombre={f.nombre} /> },
  { id: "queHace", header: "Qué hace", align: "left", cell: (f) => <span className="text-pc-text-muted">{f.queHace}</span> },
  { id: "negocios", header: "Negocios usándola", cell: (f) => num(f.negocios) },
  { id: "estado", header: "Estado", align: "left", cell: (f) => <Estado fila={f} /> },
];

function Tarjeta({ titulo, subtitulo, id, children }: { titulo: string; subtitulo?: string; id?: string; children: ReactNode }) {
  return (
    <section
      id={id}
      aria-label={titulo}
      className="min-w-0 rounded-2xl border border-pc-border bg-pc-card p-4 shadow-[0_1px_2px_rgba(16,32,42,0.04)] sm:p-5"
    >
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <h3 className="text-sm font-semibold text-pc-text">{titulo}</h3>
        {subtitulo && <p className="text-xs text-pc-text-muted">{subtitulo}</p>}
      </header>
      {children}
    </section>
  );
}

function AvisoDeError({ faltan, onReintentar, reintentando }: { faltan: string[]; onReintentar: () => void; reintentando: boolean }) {
  return (
    <div
      role="alert"
      className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-pc-bad/30 bg-pc-bad-soft px-3 py-2 text-[12.5px] text-pc-bad"
    >
      <span>{`No se pudo leer ${faltan.join(" y ")}: lo que depende de eso se muestra «${SIN_DATO}».`}</span>
      <Button type="button" variant="outline" size="sm" disabled={reintentando} onClick={onReintentar}>
        {reintentando ? "Reintentando…" : "Reintentar"}
      </Button>
    </div>
  );
}

function SeccionTabla<F extends { codigo: string; estado: EstadoFila | null }>({
  titulo,
  subtitulo,
  seccion,
  columnas,
  onReintentar,
  reintentando,
}: {
  titulo: string;
  subtitulo: string;
  seccion: SeccionMonitor<F>;
  columnas: ColumnaTabla<F>[];
  onReintentar: () => void;
  reintentando: boolean;
}) {
  return (
    <Tarjeta titulo={titulo} subtitulo={subtitulo}>
      {seccion.error && <AvisoDeError faltan={seccion.faltan} onReintentar={onReintentar} reintentando={reintentando} />}
      <AdminTable
        caption={titulo}
        columns={columnas}
        rows={seccion.filas}
        getRowKey={(f) => f.codigo}
        ordenable={false}
        rowClassName={(f) => (f.estado === "PROXIMAMENTE" ? "opacity-60" : undefined)}
      />
    </Tarjeta>
  );
}

function Indicadores({ kpis }: { kpis: KpisMonitor }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <SuperKpi label="Integraciones activas" value={formatNumber(kpis.integracionesActivas)} sub="canales, couriers y pagos" definicion={DEF.activas} />
      <SuperKpi
        label="Pedidos procesados"
        value={kpis.pedidos === null ? SIN_DATO : `30 d: ${formatNumber(kpis.pedidos)}`}
        sub="toda la red"
        definicion={DEF.pedidos}
      />
      <SuperKpi label="GMV procesado" value={soles(kpis.gmv)} sub={`ticket prom. ${soles(kpis.ticket)}`} definicion={DEF.gmv} />
      <SuperKpi
        label="Transacciones de pago"
        value={num(kpis.transacciones)}
        sub={`comisión POWIP ${soles(kpis.comision)}`}
        definicion={DEF.transacciones}
      />
    </div>
  );
}

function ContenidoMonitor({ monitor, onReintentar, reintentando }: { monitor: Monitor; onReintentar: () => void; reintentando: boolean }) {
  const comun = { onReintentar, reintentando };
  return (
    <div className="space-y-5">
      <Indicadores kpis={monitor.kpis} />
      <SeccionTabla
        titulo="Canales / Ecommerce"
        subtitulo="Cuánto procesa cada canal conectado"
        seccion={monitor.canales}
        columnas={COLUMNAS_CANALES}
        {...comun}
      />
      <SeccionTabla
        titulo="Couriers"
        subtitulo="Envíos, entrega y devolución por courier"
        seccion={monitor.couriers}
        columnas={COLUMNAS_COURIERS}
        {...comun}
      />
      <SeccionTabla
        titulo="Pasarelas de pago"
        subtitulo="Transacciones, monto procesado y comisión"
        seccion={monitor.pagos}
        columnas={COLUMNAS_PAGOS}
        {...comun}
      />
      <SeccionTabla
        titulo="Integraciones de partners & apps"
        subtitulo="Apps de terceros y partners conectadas al ecosistema"
        seccion={monitor.apps}
        columnas={COLUMNAS_APPS}
        {...comun}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Servicios de Powip (plan 11, tanda-3-diseno §5.2)
// ---------------------------------------------------------------------------------------------------------------

const PUNTO_SERVICIO: Record<ServicioSalud["estado"], string> = {
  ok: "bg-pc-ok",
  lento: "bg-pc-warn",
  caido: "bg-pc-bad",
  "sin-configurar": "bg-pc-text-soft",
};

function textoServicio(s: ServicioSalud): string {
  switch (s.estado) {
    case "ok":
      return `responde · ${s.ms} ms`;
    case "lento":
      return `lento · ${((s.ms ?? 0) / 1000).toFixed(1)} s`;
    case "caido":
      return s.causa === "tiempo" ? "NO RESPONDE (3 s)" : `NO RESPONDE · ${s.detalle ?? "sin respuesta"}`;
    default:
      return "sin configurar";
  }
}

interface EmpresaDeProblema {
  companyId: string;
  texto: string;
}

function Problema({
  etiqueta,
  regla,
  extra,
  empresas = [],
  nombreDe,
  children,
}: {
  etiqueta: string;
  /** Una línea que dice qué es y dónde se mira (tanda-3-diseno §4.3). */
  regla: string;
  extra?: string[];
  empresas?: EmpresaDeProblema[];
  nombreDe: (companyId: string) => string;
  children: ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  return (
    <li className="py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-14 font-semibold text-pc-text">{etiqueta}</span>
        <span className="mr-auto">{children}</span>
        {empresas.length > 0 && (
          <button
            type="button"
            onClick={() => setAbierto((v) => !v)}
            aria-expanded={abierto}
            className="whitespace-nowrap rounded font-semibold text-pc-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary"
          >
            {abierto ? "Ocultar empresas" : "Ver empresas"}
          </button>
        )}
      </div>
      <p className="mt-0.5 text-[11.5px] text-pc-text-muted">{regla}</p>
      {extra?.map((linea) => (
        <p key={linea} className="text-[11.5px] text-pc-text-muted">
          {linea}
        </p>
      ))}
      {abierto && (
        <ul aria-label={`Empresas de ${etiqueta}`} className="mt-1.5 space-y-1 rounded-xl bg-pc-bg px-3 py-2 text-[12.5px]">
          {empresas.map((e, i) => (
            <li key={`${e.companyId}-${i}`} className="flex flex-wrap gap-x-2">
              <Link
                href={hrefPerfil(e.companyId)}
                className="font-semibold text-pc-primary underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary"
              >
                {nombreDe(e.companyId)}
              </Link>
              <span className="text-pc-text-muted">{` · ${e.texto}`}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function ProblemaCaido({ etiqueta, texto, onReintentar, reintentando }: { etiqueta: string; texto: string; onReintentar: () => void; reintentando: boolean }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
      <span className="min-w-14 font-semibold text-pc-text">{etiqueta}</span>
      <span className="mr-auto text-pc-bad">{`No se pudo leer ${texto}`}</span>
      <Button type="button" variant="outline" size="sm" disabled={reintentando} onClick={onReintentar}>
        {reintentando ? "Reintentando…" : "Reintentar"}
      </Button>
    </li>
  );
}

function resumenShalom(b: ProblemasIntegraciones["shalomNoResponde"]): string {
  const hoy = b.empresas.filter((e) => e.count24h > 0).length;
  const empresas = b.count24h > 0 ? ` (${hoy} ${plural(hoy, "empresa", "empresas")})` : "";
  return `no respondió ${b.count24h} ${plural(b.count24h, "vez", "veces")} en 24 h${empresas} · ${b.count7d} en 7 días`;
}

function desde(oldest: string | null, now: Date): string | null {
  return oldest ? `desde ${haceTexto(oldest, now)}` : null;
}

/** Una fecha que sí se puede leer, o null: un dato que falta o que no es fecha no deja «hace NaN min» en pantalla. */
const fechaLegible = (x: unknown): string | null => (typeof x === "string" && !Number.isNaN(Date.parse(x)) ? x : null);

function ProblemasAbiertos({
  problemas,
  now,
  nombreDe,
  onReintentar,
  reintentando,
}: {
  problemas: Problemas;
  now: Date;
  nombreDe: (companyId: string) => string;
  onReintentar: () => void;
  reintentando: boolean;
}) {
  const reintento = { onReintentar, reintentando };
  const { sunat, integraciones, ventasStock, logisticaStock } = problemas;
  const stockLeido = [ventasStock, logisticaStock];
  const stockCaido = stockLeido.some((b) => !b.ok);
  const stockTotal = (ventasStock.ok ? ventasStock.data.count : 0) + (logisticaStock.ok ? logisticaStock.data.count : 0);
  const stockDesde = stockLeido
    .flatMap((b) => (b.ok && b.data.oldest ? [b.data.oldest] : []))
    .sort()[0];

  return (
    <ul aria-label="Problemas abiertos" className="divide-y divide-pc-border-soft text-[13px]">
      {sunat.ok ? (
        <Problema
          etiqueta="SUNAT"
          regla="Sin enviar: comprobantes cuyo envío a SUNAT falló y ya no se reintenta (7 días). Rechazados: SUNAT los devolvió con error (CDR rechazado). Se mira en ms-sunat: sunat_outbox (estado FAILED) y sunat_document (cdr_status REJECTED)."
          extra={[
            ...(desde(sunat.data.sinEnviar.oldest, now) ? [`Lo más viejo sin enviar, ${desde(sunat.data.sinEnviar.oldest, now)}`] : []),
            ...(desde(fechaLegible(sunat.data.rechazados.oldest), now)
              ? [`Lo más viejo rechazado, ${desde(fechaLegible(sunat.data.rechazados.oldest), now)}`]
              : []),
            ...(sunat.data.sinEnviar.masViejos > 0
              ? [`${formatNumber(sunat.data.sinEnviar.masViejos)} ${plural(sunat.data.sinEnviar.masViejos, "más viejo", "más viejos")} sin cerrar`]
              : []),
          ]}
          empresas={[
            ...sunat.data.sinEnviar.empresas.map((e) => ({ companyId: e.companyId, texto: `${e.count} sin enviar` })),
            ...sunat.data.rechazados.empresas.map((e) => ({
              companyId: e.companyId,
              texto: `${e.count} ${plural(e.count, "rechazado", "rechazados")}`,
            })),
          ]}
          nombreDe={nombreDe}
        >
          {`${sunat.data.sinEnviar.count7d} sin enviar en 7 días · ${sunat.data.rechazados.count7d} ${plural(sunat.data.rechazados.count7d, "rechazado", "rechazados")} en 7 días (${sunat.data.rechazados.count24h} en 24 h)`}
        </Problema>
      ) : (
        <ProblemaCaido etiqueta="SUNAT" texto="SUNAT" {...reintento} />
      )}

      {integraciones.ok ? (
        <>
          <Problema
            etiqueta="Shalom"
            regla="Avisos «Shalom no responde»: cada uno es una racha de envíos que Shalom rechazó. Se mira en ms-integrations: avisos shalom.provider_down de wa_in_app_notifications; el rastreo con error, en shalom_shipments (sync_error)."
            extra={[
              ...(integraciones.data.shalomNoResponde.oldest ? [`Desde ${haceTexto(integraciones.data.shalomNoResponde.oldest, now)}`] : []),
              `rastreo con error: ${integraciones.data.shalomRastreo.count7d} en 7 días (se reintenta solo)`,
            ]}
            empresas={integraciones.data.shalomNoResponde.empresas.map((e) => ({
              companyId: e.companyId,
              texto: `${e.count24h} en 24 h · ${e.count7d} en 7 días`,
            }))}
            nombreDe={nombreDe}
          >
            {resumenShalom(integraciones.data.shalomNoResponde)}
          </Problema>
          <Problema
            etiqueta="Olva"
            regla="Envíos de Olva que terminaron en FAILED. Se mira en ms-integrations: olva_shipments con status FAILED."
            extra={desde(integraciones.data.olva.oldest, now) ? [`Lo más viejo, ${desde(integraciones.data.olva.oldest, now)}`] : []}
            empresas={integraciones.data.olva.empresas.map((e) => ({
              companyId: e.companyId,
              texto: `${e.count24h} en 24 h · ${e.count7d} en 7 días`,
            }))}
            nombreDe={nombreDe}
          >
            {`${integraciones.data.olva.count24h} ${plural(integraciones.data.olva.count24h, "envío fallido", "envíos fallidos")} en 24 h · ${integraciones.data.olva.count7d} en 7 días`}
          </Problema>
          <Problema
            etiqueta="Flow"
            regla="Avisos en cuarentena: los únicos que quedan trabados; los que están en reintento se resuelven solos. Se mira en ms-integrations: flow_processed_event con state QUARANTINED."
            extra={desde(integraciones.data.flow.oldest, now) ? [`El más viejo, ${desde(integraciones.data.flow.oldest, now)}`] : []}
            nombreDe={nombreDe}
          >
            {`${integraciones.data.flow.cuarentena} ${plural(integraciones.data.flow.cuarentena, "aviso", "avisos")} en cuarentena`}
          </Problema>
        </>
      ) : (
        <ProblemaCaido etiqueta="Shalom · Olva · Flow" texto="integraciones (Shalom, Olva y Flow)" {...reintento} />
      )}

      <Problema
        etiqueta="Stock"
        regla="Mensajes de stock sin publicar hace más de 15 minutos (cola de ventas y de logística). Se mira en ms-ventas: order_stock_outbox; y en ms-logistics: order_stock_state_outbox."
        extra={stockDesde ? [`El más viejo, ${desde(stockDesde, now)}`] : []}
        nombreDe={nombreDe}
      >
        <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>
            {!stockCaido && stockTotal === 0
              ? "0 · sin cola"
              : `ventas ${ventasStock.ok ? ventasStock.data.count : "sin lectura"} · logística ${logisticaStock.ok ? logisticaStock.data.count : "sin lectura"}`}
          </span>
          {stockCaido && (
            <>
              <span className="text-pc-bad">No se pudo leer parte de la cola</span>
              <Button type="button" variant="outline" size="sm" disabled={reintentando} onClick={onReintentar}>
                {reintentando ? "Reintentando…" : "Reintentar"}
              </Button>
            </>
          )}
        </span>
      </Problema>
    </ul>
  );
}

function ContenidoServicios({
  data,
  now,
  nombreDe,
  onReintentar,
  reintentando,
}: {
  data: Servicios;
  now: Date;
  nombreDe: (companyId: string) => string;
  onReintentar: () => void;
  reintentando: boolean;
}) {
  return (
    <div className="space-y-4">
      <ul aria-label="Servicios" className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
        {data.servicios.map((s) => (
          <li key={s.id} className="flex items-center gap-2">
            <span aria-hidden className={`size-2 shrink-0 rounded-full ${PUNTO_SERVICIO[s.estado]}`} />
            <span className="font-semibold text-pc-text">{s.nombre}</span>
            <span className={s.estado === "caido" ? "font-semibold text-pc-bad" : "text-pc-text-muted"}>{textoServicio(s)}</span>
          </li>
        ))}
      </ul>
      <div>
        <h4 className="text-[11px] font-bold uppercase tracking-[0.08em] text-pc-text-muted">Problemas abiertos</h4>
        <ProblemasAbiertos problemas={data.problemas} now={now} nombreDe={nombreDe} onReintentar={onReintentar} reintentando={reintentando} />
      </div>
    </div>
  );
}

/** El texto que mandó la ruta del servidor (por ejemplo, que ms-auth no responde), si mandó uno. */
function textoDelServidor(error: unknown): string | undefined {
  const texto = (error as { response?: { data?: { error?: unknown } } } | null)?.response?.data?.error;
  return typeof texto === "string" ? texto : undefined;
}

export function IntegracionesView({ now: nowProp }: { now?: Date }) {
  const [now] = useState(() => nowProp ?? new Date());
  const { auth } = useAuth();
  const monitor = useMonitor();
  const servicios = useServicios();
  const companies = useSuperadminCompanies();

  // El aviso del Resumen llega con `#servicios`, pero el monitor de arriba crece cuando llegan sus datos y el navegador ya
  // había hecho su salto con el esqueleto: la sección queda a medio camino. Al llegar el monitor, una sola vez, se vuelve a ella.
  const seccionServicios = useRef<HTMLElement>(null);
  const yaSaltoAServicios = useRef(false);
  const monitorLlego = monitor.data !== undefined;
  useEffect(() => {
    if (!monitorLlego || yaSaltoAServicios.current || window.location.hash !== "#servicios") return;
    yaSaltoAServicios.current = true;
    seccionServicios.current?.scrollIntoView({ block: "start" });
  }, [monitorLlego]);

  const nombres = useMemo(() => new Map((companies.data ?? []).map((c) => [c.id, c.name])), [companies.data]);
  const nombreDe = (companyId: string) => nombres.get(companyId) ?? `Empresa ${companyId.slice(0, 8)}`;

  return (
    <div className="space-y-5">
      <Bloque query={monitor} nombre="el monitor de integraciones" variante="kpis" detalle={textoDelServidor}>
        {(data) => <ContenidoMonitor monitor={data.monitor} onReintentar={() => void monitor.refetch()} reintentando={!!monitor.isFetching} />}
      </Bloque>

      <section
        ref={seccionServicios}
        id="servicios"
        aria-label="Servicios de Powip"
        className="min-w-0 scroll-mt-16 rounded-2xl border border-pc-border bg-pc-card p-4 shadow-[0_1px_2px_rgba(16,32,42,0.04)] sm:p-5"
      >
        <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h3 className="text-sm font-semibold text-pc-text">Servicios de Powip</h3>
          <p className="text-xs text-pc-text-muted">Salud de cada servicio y problemas que ninguno resuelve solo</p>
          {servicios.data && (
            <span className="ml-auto text-xs text-pc-text-muted">{`actualizado ${horaLima(new Date(servicios.data.generadoEn))}`}</span>
          )}
        </header>
        <Bloque query={servicios} nombre="los servicios de Powip" variante="tabla" detalle={textoDelServidor}>
          {(data) => (
            <ContenidoServicios
              data={data}
              now={now}
              nombreDe={nombreDe}
              onReintentar={() => void servicios.refetch()}
              reintentando={!!servicios.isFetching}
            />
          )}
        </Bloque>
      </section>

      {/* T5-6: después de «Servicios de Powip», así lo que cargan no corre la sección a la que lleva #servicios. */}
      <OperacionRed />

      <ShopifyHealthCard token={auth?.accessToken} />
    </div>
  );
}

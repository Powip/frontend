"use client";

import { DollarSign, Download, Flame, Package, Plug, Store, TrendingUp } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useMemo, useState } from "react";
import { AdminTable, type ColumnaTabla } from "@/app/administracion/_components/ui";
import { PanelNoDisponible, PanelSkeleton } from "@/components/panel-control/PanelStates";
import {
  formatNumber,
  formatPercent,
  formatSoles,
  formatSolesDecimales,
} from "@/features/panel-control/shared/utils/format";
import {
  useAdminInsights,
  useAdminOverview,
  useMonitor,
  useOffers,
  usePlatformCod,
} from "@/hooks/useSuperadminData";
import type { FilaCourier, SeccionMonitor } from "@/lib/server/plataforma";
import type { SheetColumn } from "@/lib/reports/excel";
import { datosParaOfrecer, ultimaOferta } from "@/lib/superadmin/addons";
import { RUBROS_EJEMPLO } from "@/lib/superadmin/ejemplo/oportunidades";
import { descargarTabla } from "@/lib/superadmin/excel";
import { haceTexto } from "@/lib/superadmin/fechas";
import { porcentaje } from "@/lib/superadmin/formato";
import { blockProblem } from "@/lib/superadmin/model";
import { COLUMNAS_EXCEL, filasExcel, type ParAddOn } from "@/lib/superadmin/oportunidades";
import { hrefPerfil } from "@/lib/superadmin/perfil";
import type {
  AdminInsights,
  AdminOffer,
  AdminOverview,
  FuenteInsights,
  InsightsAddOn,
  InsightsNetwork,
  InsightsNetworkRow,
  InsightsPair,
  InsightsRow,
} from "@/lib/superadmin/types";
import { cn } from "@/lib/utils";
import { OfrecerDialog } from "./acciones/OfrecerDialog";
import { CanalesDeLaRed } from "./CanalesDeLaRed";
import { InsigniaEjemplo, SoloEjemplo } from "./ejemplo";
import { Bloque, FranjaFuente, Pastilla, SecHead, SuperKpi, Tarjeta } from "./ui";

// FEAT-37 T4-2 — Oportunidades (tanda-4-diseno §8.6): los add-ons de la red, los dos avisos del jefe (tiene y no se
// cobra, paga y no lo usa), a quién venderle qué y, con el plan 13, las «Alertas proactivas»: los clientes con señales de
// riesgo o de oportunidad. Desde T5-1 todo llega calculado en `network` y en las filas de `admin/insights` (D5-2: «con
// add-ons» y el porcentaje cuentan dueños); acá se pinta, se pagina y se exporta.
//
// FEAT-37 T6-2b — la pestaña toma el orden del mockup (`buildOportunidades`): cuatro KPI de la red, «Add-ons de la red»,
// «Alertas proactivas», «Radar de Upsell — toda la red» (con su Excel), «Canales de venta de la red» y, al final,
// «Couriers y segmentación» (los couriers de la red y la segmentación por rubro y por plan). Cada KPI sale de su fuente y
// falla solo: un número que no llegó es «—» con su aviso, nunca 0.
// Lo único de ejemplo es la segmentación por rubro (el cuestionario no trae el rubro); por plan es real. Regla de oro: no
// se calcula plata ni porcentajes, solo se muestra lo que manda el servidor.

const SIN_DATO = "—";
const POR_PAGINA = 10;
/** Cuántos nombres caben en la columna «Negocios» antes de cortar con «…». */
const NEGOCIOS_VISIBLES = 3;

const BOTON_OFRECER =
  "rounded-lg border border-pc-border px-2.5 py-1 text-[12px] font-semibold outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary";
const BOTON_EXPORTAR =
  "rounded-lg border border-pc-border bg-pc-card px-3 py-1.5 text-[12px] font-semibold text-pc-text outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary disabled:opacity-50";
const CLASE_ENLACE =
  "font-medium text-pc-text outline-none hover:text-pc-primary hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary";

/** Soles: enteros sin decimales, el resto con 2 (igual que el historial y Unit Economics). */
const soles = (n: number | null | undefined): string =>
  typeof n !== "number" || !Number.isFinite(n)
    ? SIN_DATO
    : Number.isInteger(n)
      ? formatSoles(n)
      : formatSolesDecimales(n);

/** Una sección con su encabezado del mockup (cuadrito, título, subtítulo y, a la derecha, sus herramientas). */
function Seccion({
  numero,
  titulo,
  subtitulo,
  herramientas,
  children,
}: {
  numero: ReactNode;
  titulo: string;
  subtitulo: string;
  herramientas?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={titulo} className="min-w-0">
      <SecHead numero={numero} titulo={titulo} subtitulo={subtitulo}>
        {herramientas}
      </SecHead>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

/** `.card .bd` del mockup sin cabecera: para una tabla que ya tiene su título en la sección. */
function Caja({ children }: { children: ReactNode }) {
  return <div className="min-w-0 rounded-[14px] border border-pc-border bg-pc-card p-2.5">{children}</div>;
}

function BotonExportar({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={cn(BOTON_EXPORTAR, "inline-flex items-center gap-1.5")}>
      <Download aria-hidden="true" className="size-[13px]" />
      Exportar
    </button>
  );
}

// --- Add-ons de la red ---

function Negocios({ nombres }: { nombres: string[] }) {
  if (nombres.length === 0) return <>{SIN_DATO}</>;
  const cortado = nombres.length > NEGOCIOS_VISIBLES;
  const completo = nombres.join(", ");
  return (
    <span
      title={cortado ? completo : undefined}
      className="block max-w-[16rem] truncate text-[12px] text-pc-text-muted"
    >
      {cortado ? `${nombres.slice(0, NEGOCIOS_VISIBLES).join(", ")}…` : completo}
    </span>
  );
}

const COLUMNAS_RED: ColumnaTabla<InsightsNetworkRow>[] = [
  {
    id: "addon",
    header: "Add-on",
    align: "left",
    cell: (f) => (
      <span className="inline-flex items-center gap-2">
        <span aria-hidden="true">{f.icon}</span>
        <span className="font-medium">{f.label}</span>
        {f.comingSoon && <Pastilla tono="info">Próximamente</Pastilla>}
      </span>
    ),
  },
  { id: "clientes", header: "Clientes", cell: (f) => (f.customers === null ? SIN_DATO : formatNumber(f.customers)) },
  { id: "porcentaje", header: "% de los que pagan", cell: (f) => formatPercent(f.pct) },
  { id: "loUsan", header: "Lo usan", cell: (f) => (f.usedBy === null ? SIN_DATO : formatNumber(f.usedBy)) },
  { id: "ingreso", header: "Ingreso por mes", cell: (f) => soles(f.income) },
  { id: "negocios", header: "Negocios", align: "left", cell: (f) => <Negocios nombres={f.businesses} /> },
];

function ListaDeAlerta({
  titulo,
  pares,
  vacio,
  sinDato,
}: {
  titulo: string;
  pares: ParAddOn[];
  vacio: string;
  /** Sin el uso de algunos negocios, «todo bien» no se puede afirmar. */
  sinDato: boolean;
}) {
  return (
    <Tarjeta
      titulo={titulo}
      herramientas={<span className="text-[12px] font-semibold tabular-nums text-pc-text-muted">{pares.length}</span>}
    >
      {pares.length > 0 ? (
        <ul className="max-h-64 divide-y divide-pc-border-soft overflow-auto text-[13px]">
          {pares.map((p) => (
            <li key={`${p.row.key}|${p.item.key}`} className="py-1.5">
              <Link href={hrefPerfil(p.row.key)} className={CLASE_ENLACE}>
                {`${p.row.name} · ${p.item.label}`}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-pc-text-muted">{sinDato ? "Sin datos de uso para saberlo" : vacio}</p>
      )}
    </Tarjeta>
  );
}

// --- Oportunidades ---

/** Un add-on a la venta que una fila que paga todavía no tiene, con lo que sumaría al MRR. */
interface Oportunidad extends ParAddOn {
  mrr: number;
}

function Ofrecer({
  oportunidad,
  ofertas,
  now,
  onOfrecer,
}: {
  oportunidad: Oportunidad;
  ofertas: AdminOffer[] | undefined;
  now: Date;
  onOfrecer: (o: Oportunidad) => void;
}) {
  const { row, item } = oportunidad;
  const anterior = ultimaOferta(ofertas, row.ownerId, item.code);
  const texto = anterior ? "Ofrecer de nuevo" : "Ofrecer";
  return (
    <div className="flex items-center justify-end gap-2">
      {anterior && (
        <span className="text-[11px] text-pc-text-muted">{`ofrecido ${haceTexto(anterior.createdAt, now)}`}</span>
      )}
      {row.ownerId && (
        <button
          type="button"
          aria-label={`${texto} ${item.label} a ${row.name}`}
          onClick={() => onOfrecer(oportunidad)}
          className={BOTON_OFRECER}
        >
          {texto}
        </button>
      )}
    </div>
  );
}

const claveOportunidad = (o: Oportunidad) => `${o.row.key}|${o.item.key}`;

// --- Alertas proactivas ---

/** Un cliente con alguna señal que se cumple: su fila, con lo que la dispara en `signals`. */
type Alerta = InsightsRow;

const datos = (lista: { detail: string }[]): string => lista.map((s) => s.detail).join(" · ");

const COLUMNAS_ALERTAS: ColumnaTabla<Alerta>[] = [
  {
    id: "empresa",
    header: "Empresa",
    align: "left",
    cell: (a) => (
      <Link href={hrefPerfil(a.key)} className={CLASE_ENLACE}>
        {a.name}
      </Link>
    ),
  },
  {
    id: "riesgo",
    header: "En riesgo",
    align: "left",
    cell: (a) =>
      a.signals.risk.length > 0 ? <span className="text-[12px] text-pc-bad">{datos(a.signals.risk)}</span> : SIN_DATO,
  },
  {
    id: "oportunidad",
    header: "Oportunidad",
    align: "left",
    cell: (a) =>
      a.signals.opportunities.length > 0 ? (
        <span className="text-[12px] text-pc-info">{datos(a.signals.opportunities)}</span>
      ) : (
        SIN_DATO
      ),
  },
];

const claveAlerta = (a: Alerta) => a.key;

// --- Fuentes que el backend no pudo leer ---

/** Qué se pierde en esta pestaña sin cada fuente (las que no la alimentan no se anuncian). */
const FUENTES_RED: Partial<Record<FuenteInsights, { nombre: string; consecuencia: string }>> = {
  subscriptions: { nombre: "suscripciones", consecuencia: "la red y las oportunidades pueden quedar incompletas" },
  companies: { nombre: "empresas", consecuencia: "pueden faltar negocios" },
  usage: { nombre: "uso", consecuencia: "el uso de Courier y Marketplace dice «—»" },
  sunat: { nombre: "comprobantes de SUNAT", consecuencia: "el uso de Facturación Electrónica dice «—»" },
  users: { nombre: "usuarios", consecuencia: "las alertas proactivas cuentan sin «sin ingresos»" },
};

function FuentesCaidas({ sources, onRetry }: { sources: AdminInsights["sources"]; onRetry: () => void }) {
  const caidas = (Object.entries(sources) as [FuenteInsights, string][]).flatMap(([fuente, estado]) => {
    const f = FUENTES_RED[fuente];
    return estado === "ERROR" && f ? [{ fuente, ...f }] : [];
  });
  if (caidas.length === 0) return null;
  return (
    <ul className="space-y-1 rounded-xl border border-pc-border bg-pc-card p-3 text-[12px] text-pc-bad">
      {caidas.map((c) => (
        <li key={c.fuente} className="flex flex-wrap items-center gap-2">
          <span>
            No se pudo leer {c.nombre}: {c.consecuencia}.
          </span>
          <button
            type="button"
            onClick={onRetry}
            className="font-semibold underline outline-none focus-visible:ring-2 focus-visible:ring-pc-primary"
          >
            Reintentar
          </button>
        </li>
      ))}
    </ul>
  );
}

// --- Radar de Upsell: el Excel ---

const COLUMNAS_RADAR: SheetColumn[] = [
  { header: "Empresa", key: "empresa", width: 32 },
  { header: "Add-on", key: "addon", width: 26 },
  { header: "+MRR", key: "mrr", width: 12, numFmt: '"S/" #,##0.00' },
];

// --- KPI de la red ---

const DEF_GMV =
  "Suma del total de los pedidos de toda la red en los últimos 30 días cerrados más hoy (días de Lima): no anulados y sin leads.";
/** La ventana (`window.days`) la manda «COD de la red»: no se escribe un número a mano. Sin respuesta, no se la nombra. */
const defCod = (dias: number | undefined): string =>
  `Saldo contra entrega que el comprador todavía tiene que pagar en los pedidos ${
    typeof dias === "number" ? `de los últimos ${dias} días ` : ""
  }de toda la red que están en tránsito (despachados y sin entregar). Los adelantos pendientes se dicen aparte.`;

const upsells = (n: number): string => `${n} ${n === 1 ? "upsell" : "upsells"}`;

/**
 * Los cuatro KPI de arriba, cada uno con su fuente: las oportunidades y las empresas en riesgo salen de `admin/insights`
 * (que ya llegó), el GMV del monitor de integraciones y el COD en tránsito de «COD de la red». Si una fuente falla, solo su
 * KPI dice «—» (y su aviso con «Reintentar»): nunca un 0 que parezca real ni un dato viejo tras el fallo.
 */
function KpisDeLaRed({ red, enRiesgo, ayudaRiesgo }: { red: InsightsNetwork; enRiesgo: number | null; ayudaRiesgo: string }) {
  const monitor = useMonitor();
  const cod = usePlatformCod();
  const gmv = monitor.isError ? undefined : monitor.data?.monitor.kpis.gmv;
  const totales = cod.isError ? undefined : cod.data?.totals;
  // El monitor responde 200 aunque ms-ventas no conteste (el GMV llega en null y la sección dice qué servicio faltó): sin este
  // aviso el «—» se leería como «no hay ventas».
  const gmvSinLeer = !monitor.isError && monitor.data !== undefined && gmv === null;
  const faltanDelGmv = monitor.data?.monitor.canales.faltan ?? [];
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <SuperKpi
          label="MRR en oportunidades"
          icono={TrendingUp}
          tono="green"
          value={soles(red.potentialMrr)}
          sub={upsells(red.opportunities.length)}
          definicion="Lo que sumaría al MRR cada add-on a la venta que un cliente que paga todavía no tiene: el total de «Radar de Upsell»."
        />
        <SuperKpi
          label="GMV total de la red"
          icono={DollarSign}
          tono="teal"
          loading={!monitor.isError && !monitor.data}
          value={soles(gmv)}
          sub={typeof gmv === "number" ? "últimos 30 días · todas las tiendas" : undefined}
          definicion={DEF_GMV}
        />
        <SuperKpi
          label="COD en tránsito"
          icono={Package}
          tono="blue"
          loading={!cod.isError && !cod.data}
          value={soles(totales?.inTransit)}
          sub={totales ? `adelantos ${soles(totales.advances)}` : undefined}
          definicion={defCod(cod.isError ? undefined : cod.data?.window.days)}
        />
        <SuperKpi
          label="Empresas en riesgo"
          icono={Flame}
          tono="red"
          value={typeof enRiesgo === "number" ? formatNumber(enRiesgo) : SIN_DATO}
          sub={typeof enRiesgo === "number" ? (enRiesgo > 0 ? "requieren intervención" : "ninguna por ahora") : undefined}
          definicion={ayudaRiesgo}
        />
      </div>
      {(monitor.isError || gmvSinLeer) && (
        <FranjaFuente
          nombre="el GMV de la red"
          error={monitor.isError ? monitor.error : undefined}
          detalle={!monitor.isError && faltanDelGmv.length > 0 ? `no respondió ${faltanDelGmv.join(" y ")}` : undefined}
          onReintentar={() => void monitor.refetch()}
          reintentando={!!monitor.isFetching}
        />
      )}
      {cod.isError && (
        <FranjaFuente
          nombre="el COD en tránsito"
          error={cod.error}
          onReintentar={() => void cod.refetch()}
          reintentando={!!cod.isFetching}
        />
      )}
    </div>
  );
}

// --- Couriers de la red ---

const COLUMNAS_COURIERS: ColumnaTabla<FilaCourier>[] = [
  {
    id: "courier",
    header: "Courier",
    align: "left",
    cell: (f) => (
      <span className="inline-flex items-center gap-2">
        <span aria-hidden="true">{f.emoji}</span>
        <span className="font-medium">{f.nombre}</span>
        {f.estado === "PROXIMAMENTE" && <Pastilla tono="info">Próximamente</Pastilla>}
      </span>
    ),
  },
  { id: "tiendas", header: "Tiendas", cell: (f) => (f.tiendas === null ? SIN_DATO : formatNumber(f.tiendas)) },
  {
    id: "entrega",
    header: "Entrega",
    cell: (f) => (
      <span className={f.entregados === null ? "text-pc-text-muted" : "font-bold text-pc-ok"}>{porcentaje(f.entregados)}</span>
    ),
  },
  { id: "devolucion", header: "Devolución", cell: (f) => <span className="text-pc-text-muted">{porcentaje(f.devoluciones)}</span> },
];

function TablaCouriers({
  seccion,
  onReintentar,
  reintentando,
}: {
  seccion: SeccionMonitor<FilaCourier>;
  onReintentar: () => void;
  reintentando: boolean;
}) {
  return (
    <div className="space-y-3">
      {seccion.error && (
        <FranjaFuente
          nombre={seccion.faltan.length > 0 ? seccion.faltan.join(" y ") : "algún servicio"}
          detalle={`lo que depende de eso se muestra «${SIN_DATO}»`}
          onReintentar={onReintentar}
          reintentando={reintentando}
        />
      )}
      <AdminTable
        caption="Couriers de la red"
        columns={COLUMNAS_COURIERS}
        rows={seccion.filas}
        getRowKey={(f) => f.codigo}
        ordenable={false}
        rowClassName={(f) => (f.estado === "PROXIMAMENTE" ? "opacity-60" : undefined)}
        emptyMessage="El monitor no trajo couriers"
      />
    </div>
  );
}

/** Las tasas son las del monitor de integraciones (fracciones del servidor): acá solo se dicen con `porcentaje()`. */
function CouriersDeLaRed() {
  const monitor = useMonitor();
  return (
    <Tarjeta titulo="Couriers de la red">
      <Bloque query={monitor} nombre="los couriers de la red">
        {(data) => (
          <TablaCouriers
            seccion={data.monitor.couriers}
            onReintentar={() => void monitor.refetch()}
            reintentando={!!monitor.isFetching}
          />
        )}
      </Bloque>
    </Tarjeta>
  );
}

// --- Segmentación de la red ---

const COLUMNAS_PLAN: ColumnaTabla<AdminOverview["byPlan"][number]>[] = [
  { id: "plan", header: "Plan", align: "left", cell: (p) => <span className="font-medium">{p.plan}</span> },
  { id: "clientes", header: "Clientes", cell: (p) => formatNumber(p.customers) },
  { id: "mrr", header: "MRR", cell: (p) => <span className="font-bold">{soles(p.mrr)}</span> },
];

/** Por rubro es de ejemplo: el cuestionario de registro no trae el rubro del negocio. */
function SegmentacionPorRubro() {
  return (
    <SoloEjemplo>
      <Tarjeta titulo="Segmentación de la red por rubro" insignia={<InsigniaEjemplo />}>
        <ul className="space-y-2.5">
          {RUBROS_EJEMPLO.map(({ rubro, porcentaje: parte }) => (
            <li key={rubro} className="flex items-center gap-3 text-[12px]">
              <span className="w-40 shrink-0 truncate font-semibold text-pc-text" title={rubro}>
                {rubro}
              </span>
              <span aria-hidden="true" className="h-2 flex-1 overflow-hidden rounded-full bg-pc-border-soft">
                <span className="block h-full rounded-full bg-pc-primary" style={{ width: `${parte}%` }} />
              </span>
              <span className="w-10 shrink-0 text-right font-bold tabular-nums text-pc-text">{`${parte} %`}</span>
            </li>
          ))}
        </ul>
      </Tarjeta>
    </SoloEjemplo>
  );
}

/** Por plan es real: `overview.byPlan` (Plan, clientes y MRR) como lo manda el resumen. */
function SegmentacionPorPlan({ byPlan }: { byPlan: AdminOverview["byPlan"] }) {
  return (
    <Tarjeta titulo="Segmentación de la red por plan">
      <AdminTable
        caption="Segmentación de la red por plan"
        columns={COLUMNAS_PLAN}
        rows={byPlan}
        getRowKey={(p) => p.plan}
        ordenable={false}
        emptyMessage="Todavía no hay clientes con plan"
      />
    </Tarjeta>
  );
}

// --- La vista ---

function Contenido({
  overview,
  insights,
  ofertas,
  now,
  onRetry,
}: {
  overview: AdminOverview;
  insights: AdminInsights;
  ofertas: AdminOffer[] | undefined;
  now: Date;
  onRetry: () => void;
}) {
  const red = insights.network;
  const { resolver, porKey } = useMemo(() => {
    const filas = new Map(insights.rows.map((r) => [r.key, r]));
    /** El par del backend con su fila y su add-on; se descarta si alguno no está (no debería pasar). */
    const resolverPar = (p: InsightsPair): ParAddOn | null => {
      const row = filas.get(p.rowKey);
      const item: InsightsAddOn | undefined = row?.addOns?.find((a) => a.key === p.addOnKey);
      return row && item ? { row, item } : null;
    };
    return {
      porKey: filas,
      resolver: (pares: InsightsPair[]): ParAddOn[] => pares.flatMap((p) => resolverPar(p) ?? []),
    };
  }, [insights.rows]);
  const pares = useMemo(() => resolver(red.pairs), [resolver, red.pairs]);
  const sinCobrar = useMemo(() => resolver(red.unbilled), [resolver, red.unbilled]);
  const noLoUsa = useMemo(() => resolver(red.notUsed), [resolver, red.notUsed]);
  const oportunidades = useMemo(
    () =>
      red.opportunities.flatMap((o): Oportunidad[] => {
        const [par] = resolver([o]);
        return par ? [{ ...par, mrr: o.mrr }] : [];
      }),
    [resolver, red.opportunities],
  );
  const alertas = useMemo(
    () => red.proactive.rowKeys.flatMap((k) => porKey.get(k) ?? []),
    [porKey, red.proactive.rowKeys],
  );
  const [ofreciendo, setOfreciendo] = useState<Oportunidad | null>(null);

  const columnasOportunidades: ColumnaTabla<Oportunidad>[] = [
    { id: "empresa", header: "Empresa", align: "left", cell: (o) => o.row.name },
    {
      id: "addon",
      header: "Add-on a vender",
      align: "left",
      cell: (o) => <Pastilla tono="info">{o.item.label}</Pastilla>,
    },
    {
      id: "mrr",
      header: "+MRR",
      cell: (o) => <span className="font-bold text-pc-ok">{soles(o.mrr)}</span>,
    },
    {
      id: "accion",
      header: <span className="sr-only">Acción</span>,
      align: "right",
      cell: (o) => (
        <Ofrecer
          oportunidad={o}
          ofertas={ofertas}
          now={now}
          onOfrecer={setOfreciendo}
        />
      ),
    },
  ];

  const exportar = () =>
    descargarTabla({
      titulo: "addons_por_negocio",
      filtros: [["Clientes", "Los que pagan"]],
      hoja: "Add-ons por negocio",
      columnas: COLUMNAS_EXCEL,
      filas: filasExcel(pares),
    });

  // El radar exporta las mismas filas que muestra (todas, no solo la página): empresa, add-on y el +MRR del servidor.
  const exportarRadar = () =>
    descargarTabla({
      titulo: "oportunidades_upsell",
      filtros: [["Clientes", "Los que pagan"]],
      hoja: "Radar de upsell",
      columnas: COLUMNAS_RADAR,
      filas: oportunidades.map((o) => ({ empresa: o.row.name, addon: o.item.label, mrr: o.mrr })),
    });

  const datosOferta = ofreciendo ? datosParaOfrecer(ofreciendo.row) : null;

  return (
    <div className="min-w-0">
      <div className="space-y-4">
        <FuentesCaidas sources={insights.sources} onRetry={onRetry} />
        <KpisDeLaRed red={red} enRiesgo={insights.filterCounts["en-riesgo"]} ayudaRiesgo={insights.riskHelp} />
      </div>

      <Seccion
        numero={<Plug aria-hidden="true" />}
        titulo="Add-ons de la red"
        subtitulo="Qué negocios tienen cada add-on, cuánto aporta y quién todavía no lo tiene"
        herramientas={<BotonExportar onClick={() => void exportar()} disabled={pares.length === 0} />}
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <SuperKpi
            label="Clientes con add-ons"
            icono={Plug}
            tono="green"
            value={`${red.withAddOns}/${red.payingOwners}`}
            sub={`${formatPercent(red.withAddOnsPct)} de los que pagan · ${red.totalAddOns} ${red.totalAddOns === 1 ? "add-on" : "add-ons"} en total`}
          />
          <SuperKpi label="Ingreso de add-ons" icono={DollarSign} tono="teal" value={soles(overview.mrr.addOns)} sub="por mes" />
          <SuperKpi
            label="Add-ons sin cobrar"
            icono={Flame}
            tono="amber"
            value={red.unbilled.length}
            sub="los tiene o los usa y no se cobran"
          />
        </div>

        <Caja>
          <AdminTable
            caption="Add-ons de la red"
            columns={COLUMNAS_RED}
            rows={red.rows}
            getRowKey={(f) => f.key}
            ordenable={false}
          />
        </Caja>

        <div className="grid gap-3 md:grid-cols-2">
          <ListaDeAlerta
            titulo="Tiene add-on y no lo cobrás"
            pares={sinCobrar}
            vacio="Todo cobrado ✓"
            sinDato={red.usageUnknown}
          />
          <ListaDeAlerta
            titulo="Paga y no lo usa"
            pares={noLoUsa}
            vacio="Todos los add-ons se usan ✓"
            sinDato={red.usageUnknownAmongOwners}
          />
        </div>
        {red.usageUnknown && (
          <p className="text-[12px] text-pc-text-muted">
            Sin datos de uso de algunos negocios: pueden faltar casos en estas dos listas.
          </p>
        )}
      </Seccion>

      <div className="mt-[26px] space-y-4">
        <Tarjeta
          titulo="Alertas proactivas"
          subtitulo="Clientes con señales de riesgo o de oportunidad, con lo que las dispara"
        >
          <AdminTable
            caption="Alertas proactivas"
            columns={COLUMNAS_ALERTAS}
            rows={alertas}
            getRowKey={claveAlerta}
            pageSize={POR_PAGINA}
            itemName="alertas"
            ordenable={false}
            emptyMessage="Ningún cliente con señales por ahora"
          />
          {red.proactive.missingData && (
            <p className="mt-2 text-[12px] text-pc-text-muted">
              Sin datos de algunas fuentes (usuarios, uso, SUNAT, add-ons o precios): pueden faltar alertas.
            </p>
          )}
        </Tarjeta>

        <Tarjeta
          titulo="Radar de Upsell — toda la red"
          subtitulo={`Negocios que todavía no tienen cada add-on · +${soles(red.potentialMrr)} MRR potencial`}
          herramientas={<BotonExportar onClick={() => void exportarRadar()} disabled={oportunidades.length === 0} />}
        >
          <AdminTable
            caption="Oportunidades de add-ons"
            columns={columnasOportunidades}
            rows={oportunidades}
            getRowKey={claveOportunidad}
            pageSize={POR_PAGINA}
            itemName="oportunidades"
            ordenable={false}
            emptyMessage="Todos los clientes que pagan ya tienen los add-ons a la venta"
          />
        </Tarjeta>
      </div>

      <Seccion
        numero={<Store aria-hidden="true" />}
        titulo="Canales de venta de la red"
        subtitulo="En qué canales venden tus negocios"
      >
        <CanalesDeLaRed />
      </Seccion>

      <Seccion
        numero={<Package aria-hidden="true" />}
        titulo="Couriers y segmentación"
        subtitulo="Cómo entregan los couriers y cómo se reparte la red"
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <CouriersDeLaRed />
          <div className="min-w-0 space-y-4">
            <SegmentacionPorRubro />
            <SegmentacionPorPlan byPlan={overview.byPlan} />
          </div>
        </div>
      </Seccion>

      {ofreciendo && datosOferta && (
        <OfrecerDialog {...datosOferta} fila={ofreciendo.item} onClose={() => setOfreciendo(null)} />
      )}
    </div>
  );
}

export function OportunidadesView({ now: nowProp }: { now?: Date }) {
  const [now] = useState(() => nowProp ?? new Date());
  const overview = useAdminOverview();
  const insights = useAdminInsights();
  // No tumba la pestaña: sin ofertas no se dice qué ya se ofreció.
  const ofertas = useOffers();

  const principales = [
    { nombre: "los add-ons de la red", query: insights },
    { nombre: "las suscripciones", query: overview },
  ];
  const caidos = principales.filter((p) => p.query.isError);
  if (caidos.length > 0) {
    const [primero] = caidos;
    return (
      <PanelNoDisponible
        titulo={
          blockProblem(primero.query.error) === "permiso"
            ? `Tu cuenta no tiene permiso para ver ${primero.nombre}`
            : `No se pudo leer ${primero.nombre}`
        }
        mensaje="El resto del panel sigue funcionando."
        onRetry={() => caidos.forEach((c) => void c.query.refetch())}
        reintentando={caidos.some((c) => c.query.isFetching)}
      />
    );
  }
  if (!overview.data || !insights.data) {
    return <PanelSkeleton variant="kpis" label="oportunidades" />;
  }

  return (
    <Contenido
      overview={overview.data}
      insights={insights.data}
      ofertas={ofertas.data}
      now={now}
      onRetry={() => void insights.refetch()}
    />
  );
}

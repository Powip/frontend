"use client";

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
import { useAdminInsights, useAdminOverview, useOffers } from "@/hooks/useSuperadminData";
import { datosParaOfrecer, ultimaOferta } from "@/lib/superadmin/addons";
import { descargarTabla } from "@/lib/superadmin/excel";
import { haceTexto } from "@/lib/superadmin/fechas";
import { blockProblem } from "@/lib/superadmin/model";
import { COLUMNAS_EXCEL, filasExcel, type ParAddOn } from "@/lib/superadmin/oportunidades";
import type {
  AdminInsights,
  AdminOffer,
  AdminOverview,
  FuenteInsights,
  InsightsAddOn,
  InsightsNetworkRow,
  InsightsPair,
  InsightsRow,
} from "@/lib/superadmin/types";
import { OfrecerDialog } from "./acciones/OfrecerDialog";
import { Pastilla, SuperKpi } from "./ui";

// FEAT-37 T4-2 — Oportunidades (tanda-4-diseno §8.6): los add-ons de la red, los dos avisos del jefe (tiene y no se
// cobra, paga y no lo usa), a quién venderle qué y, con el plan 13, las «Alertas proactivas»: los clientes con señales de
// riesgo o de oportunidad. Desde T5-1 todo llega calculado en `network` y en las filas de `admin/insights` (D5-2: «con
// add-ons» y el porcentaje cuentan dueños); acá se pinta, se pagina y se exporta.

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

function Seccion({
  titulo,
  subtitulo,
  acciones,
  children,
}: {
  titulo: string;
  subtitulo: string;
  acciones?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={titulo} className="min-w-0 space-y-3">
      <header className="flex flex-wrap items-start gap-2">
        <div className="mr-auto min-w-[min(100%,14rem)]">
          <h2 className="text-base font-bold text-pc-text">{titulo}</h2>
          <p className="mt-0.5 text-xs text-pc-text-muted">{subtitulo}</p>
        </div>
        {acciones}
      </header>
      {children}
    </section>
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
    <section aria-label={titulo} className="min-w-0 rounded-2xl border border-pc-border bg-pc-card p-4">
      <header className="flex items-baseline gap-2">
        <h3 className="text-[13px] font-bold text-pc-text">{titulo}</h3>
        <span className="ml-auto text-[12px] font-semibold tabular-nums text-pc-text-muted">{pares.length}</span>
      </header>
      {pares.length > 0 ? (
        <ul className="mt-2 max-h-64 divide-y divide-pc-border-soft overflow-auto text-[13px]">
          {pares.map((p) => (
            <li key={`${p.row.key}|${p.item.key}`} className="py-1.5">
              <Link href={`/superadmin/clientes?ficha=${encodeURIComponent(p.row.key)}`} className={CLASE_ENLACE}>
                {`${p.row.name} · ${p.item.label}`}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[13px] text-pc-text-muted">{sinDato ? "Sin datos de uso para saberlo" : vacio}</p>
      )}
    </section>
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
      <Link href={`/superadmin/clientes?ficha=${encodeURIComponent(a.key)}`} className={CLASE_ENLACE}>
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

  const datosOferta = ofreciendo ? datosParaOfrecer(ofreciendo.row) : null;

  return (
    <div className="space-y-8">
      <FuentesCaidas sources={insights.sources} onRetry={onRetry} />
      <Seccion
        titulo="Add-ons de la red"
        subtitulo="Qué negocios tienen cada add-on, cuánto aporta y quién todavía no lo tiene"
        acciones={
          <button
            type="button"
            onClick={() => void exportar()}
            disabled={pares.length === 0}
            className={BOTON_EXPORTAR}
          >
            Exportar
          </button>
        }
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <SuperKpi
            label="Clientes con add-ons"
            value={`${red.withAddOns}/${red.payingOwners}`}
            sub={`${formatPercent(red.withAddOnsPct)} de los que pagan · ${red.totalAddOns} ${red.totalAddOns === 1 ? "add-on" : "add-ons"} en total`}
          />
          <SuperKpi label="Ingreso de add-ons" value={soles(overview.mrr.addOns)} sub="por mes" />
          <SuperKpi label="Add-ons sin cobrar" value={red.unbilled.length} sub="los tiene o los usa y no se cobran" />
        </div>

        <AdminTable
          caption="Add-ons de la red"
          columns={COLUMNAS_RED}
          rows={red.rows}
          getRowKey={(f) => f.key}
          ordenable={false}
        />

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

      <Seccion
        titulo="Oportunidades de add-ons"
        subtitulo={`Negocios que todavía no tienen cada add-on · +${soles(red.potentialMrr)} MRR potencial`}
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
      </Seccion>

      <Seccion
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
          <p className="text-[12px] text-pc-text-muted">
            Sin datos de algunas fuentes (usuarios, uso, SUNAT, add-ons o precios): pueden faltar alertas.
          </p>
        )}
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

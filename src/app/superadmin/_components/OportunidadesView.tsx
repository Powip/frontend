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
import { useContextoSenales } from "@/hooks/useContextoSenales";
import {
  useAdminClients,
  useAdminOverview,
  useOffers,
  usePlatformUsage,
  useSunatUsage,
  useSuperadminCompanies,
  useUsersSummary,
} from "@/hooks/useSuperadminData";
import { datosParaOfrecer, type FilaAddOn, type SunatUso, ultimaOferta } from "@/lib/superadmin/addons";
import { descargarTabla } from "@/lib/superadmin/excel";
import { haceTexto } from "@/lib/superadmin/fechas";
import { blockProblem, buildClientRows, type ClientRow } from "@/lib/superadmin/model";
import {
  armarRed,
  COLUMNAS_EXCEL,
  type FilaDeRed,
  filasExcel,
  type Oportunidad,
  type ParAddOn,
} from "@/lib/superadmin/oportunidades";
import { type ContextoSenales, contarReglas, evaluarSenales, type SenalesDeFila, senalesCargando } from "@/lib/superadmin/senales";
import type { AdminClients, AdminOffer, AdminOverview, PlatformUsage, UserSummary } from "@/lib/superadmin/types";
import type { Company } from "@/services/companyService";
import { OfrecerDialog } from "./acciones/OfrecerDialog";
import { Pastilla, SuperKpi } from "./ui";

// FEAT-37 T4-2 — Oportunidades (tanda-4-diseno §8.6): los add-ons de la red, los dos avisos del jefe (tiene y no se
// cobra, paga y no lo usa), a quién venderle qué y, con el plan 13, las «Alertas proactivas»: los clientes con señales de
// riesgo o de oportunidad.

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

const COLUMNAS_RED: ColumnaTabla<FilaDeRed>[] = [
  {
    id: "addon",
    header: "Add-on",
    align: "left",
    cell: (f) => (
      <span className="inline-flex items-center gap-2">
        <span aria-hidden="true">{f.fila.icono}</span>
        <span className="font-medium">{f.fila.label}</span>
        {f.proximamente && <Pastilla tono="info">Próximamente</Pastilla>}
      </span>
    ),
  },
  { id: "clientes", header: "Clientes", cell: (f) => formatNumber(f.clientes) },
  { id: "porcentaje", header: "% de los que pagan", cell: (f) => formatPercent(f.porcentaje) },
  { id: "loUsan", header: "Lo usan", cell: (f) => formatNumber(f.loUsan) },
  { id: "ingreso", header: "Ingreso por mes", cell: (f) => soles(f.ingreso) },
  { id: "negocios", header: "Negocios", align: "left", cell: (f) => <Negocios nombres={f.negocios} /> },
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
            <li key={`${p.row.key}|${p.item.fila.key}`} className="py-1.5">
              <Link href={`/superadmin/clientes?ficha=${encodeURIComponent(p.row.key)}`} className={CLASE_ENLACE}>
                {`${p.row.name} · ${p.item.fila.label}`}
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
  const { row, fila } = oportunidad;
  const anterior = ultimaOferta(ofertas, row.ownerId, fila.code);
  const texto = anterior ? "Ofrecer de nuevo" : "Ofrecer";
  return (
    <div className="flex items-center justify-end gap-2">
      {anterior && (
        <span className="text-[11px] text-pc-text-muted">{`ofrecido ${haceTexto(anterior.createdAt, now)}`}</span>
      )}
      {row.ownerId && (
        <button
          type="button"
          aria-label={`${texto} ${fila.label} a ${row.name}`}
          onClick={() => onOfrecer(oportunidad)}
          className={BOTON_OFRECER}
        >
          {texto}
        </button>
      )}
    </div>
  );
}

const claveOportunidad = (o: Oportunidad) => `${o.row.key}|${o.fila.key}`;

// --- Alertas proactivas ---

/** Un cliente con alguna señal que se cumple, con lo que la dispara. */
interface Alerta {
  row: ClientRow;
  senales: SenalesDeFila;
}

const datos = (lista: { dato: string }[]): string => lista.map((s) => s.dato).join(" · ");

const COLUMNAS_ALERTAS: ColumnaTabla<Alerta>[] = [
  {
    id: "empresa",
    header: "Empresa",
    align: "left",
    cell: (a) => (
      <Link href={`/superadmin/clientes?ficha=${encodeURIComponent(a.row.key)}`} className={CLASE_ENLACE}>
        {a.row.name}
      </Link>
    ),
  },
  {
    id: "riesgo",
    header: "En riesgo",
    align: "left",
    cell: (a) =>
      a.senales.riesgo.length > 0 ? <span className="text-[12px] text-pc-bad">{datos(a.senales.riesgo)}</span> : SIN_DATO,
  },
  {
    id: "oportunidad",
    header: "Oportunidad",
    align: "left",
    cell: (a) =>
      a.senales.oportunidades.length > 0 ? (
        <span className="text-[12px] text-pc-info">{datos(a.senales.oportunidades)}</span>
      ) : (
        SIN_DATO
      ),
  },
];

const claveAlerta = (a: Alerta) => a.row.key;

// --- La vista ---

function Contenido({
  overview,
  clients,
  companies,
  users,
  usage,
  sunat,
  ofertas,
  contextoSenales,
  now,
}: {
  overview: AdminOverview;
  clients: AdminClients;
  companies: Company[];
  users: UserSummary[] | null;
  /** null = todavía carga o falló: el uso de ese bloque es desconocido («—»), nunca un 0. */
  usage: PlatformUsage | null;
  sunat: SunatUso;
  ofertas: AdminOffer[] | undefined;
  contextoSenales: ContextoSenales;
  now: Date;
}) {
  const rows = useMemo(
    () => buildClientRows({ companies, clients, users, usage, now }),
    [companies, clients, users, usage, now],
  );
  // Un servidor que todavía no manda los campos nuevos deja la pestaña sin datos de add-ons, no rota.
  const red = useMemo(
    () => armarRed({ rows, catalogo: overview.addOnCatalog ?? [], byAddOn: overview.byAddOn ?? [], usage, sunat }),
    [rows, overview.addOnCatalog, overview.byAddOn, usage, sunat],
  );
  // Las mismas reglas que Clientes y el Resumen. Una regla sin datos no cuenta: solo se avisa que pueden faltar alertas.
  const { alertas, faltanDatos } = useMemo(() => {
    const evaluadas = rows.map((row) => ({ row, senales: evaluarSenales(row, now, contextoSenales) }));
    return {
      alertas: evaluadas
        .filter((a) => a.senales.riesgo.length > 0 || a.senales.oportunidades.length > 0)
        .sort((a, b) => {
          // Como la columna «Señales» de Clientes: por reglas que se cumplen, no por señales.
          const ra = contarReglas(a.senales);
          const rb = contarReglas(b.senales);
          return rb.riesgo - ra.riesgo || rb.oportunidades - ra.oportunidades || a.row.name.localeCompare(b.row.name);
        }),
      // Solo si una fuente FALLÓ. Mientras alguna carga no hay nada que avisar (se dice «Cargando señales…»), y lo que le falta a
      // un cliente con la fuente ya cargada (una empresa sin usuarios en la lista) no es una fuente caída: no se repite para siempre.
      faltanDatos: evaluadas.some((a) => a.senales.reglas.some((r) => r.estado === "sin-datos" && r.alcance === "fuente")),
    };
  }, [rows, now, contextoSenales]);
  // Mientras alguna fuente carga las alertas están a medias: ni «ningún cliente» ni «faltan datos» se pueden afirmar.
  const cargandoSenales = senalesCargando(contextoSenales);
  const [ofreciendo, setOfreciendo] = useState<{ rowKey: string; fila: FilaAddOn } | null>(null);

  const columnasOportunidades: ColumnaTabla<Oportunidad>[] = [
    { id: "empresa", header: "Empresa", align: "left", cell: (o) => o.row.name },
    {
      id: "addon",
      header: "Add-on a vender",
      align: "left",
      cell: (o) => <Pastilla tono="info">{o.fila.label}</Pastilla>,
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
          onOfrecer={(x) => setOfreciendo({ rowKey: x.row.key, fila: x.fila })}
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
      filas: filasExcel(red.pares),
    });

  const total = red.pagan.length;
  const porcentaje = formatPercent(total > 0 ? red.conAddOns / total : null);
  const filaOfrecida = ofreciendo ? red.pagan.find((r) => r.key === ofreciendo.rowKey) : undefined;
  const datosOferta = filaOfrecida ? datosParaOfrecer(filaOfrecida) : null;

  return (
    <div className="space-y-8">
      <Seccion
        titulo="Add-ons de la red"
        subtitulo="Qué negocios tienen cada add-on, cuánto aporta y quién todavía no lo tiene"
        acciones={
          <button
            type="button"
            onClick={() => void exportar()}
            disabled={red.pares.length === 0}
            className={BOTON_EXPORTAR}
          >
            Exportar
          </button>
        }
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <SuperKpi
            label="Clientes con add-ons"
            value={`${red.conAddOns}/${total}`}
            sub={`${porcentaje} de los que pagan · ${red.totalAddOns} ${red.totalAddOns === 1 ? "add-on" : "add-ons"} en total`}
          />
          <SuperKpi label="Ingreso de add-ons" value={soles(overview.mrr.addOns)} sub="por mes" />
          <SuperKpi label="Add-ons sin cobrar" value={red.sinCobrar.length} sub="los tiene o los usa y no se cobran" />
        </div>

        <AdminTable
          caption="Add-ons de la red"
          columns={COLUMNAS_RED}
          rows={red.filas}
          getRowKey={(f) => f.fila.key}
          ordenable={false}
        />

        <div className="grid gap-3 md:grid-cols-2">
          <ListaDeAlerta
            titulo="Tiene add-on y no lo cobrás"
            pares={red.sinCobrar}
            vacio="Todo cobrado ✓"
            sinDato={red.usoSinDato}
          />
          <ListaDeAlerta
            titulo="Paga y no lo usa"
            pares={red.noLoUsa}
            vacio="Todos los add-ons se usan ✓"
            sinDato={red.usoSinDatoDeLosQueLoTienen}
          />
        </div>
        {red.usoSinDato && (
          <p className="text-[12px] text-pc-text-muted">
            Sin datos de uso de algunos negocios: pueden faltar casos en estas dos listas.
          </p>
        )}
      </Seccion>

      <Seccion
        titulo="Oportunidades de add-ons"
        subtitulo={`Negocios que todavía no tienen cada add-on · +${soles(red.mrrPotencial)} MRR potencial`}
      >
        <AdminTable
          caption="Oportunidades de add-ons"
          columns={columnasOportunidades}
          rows={red.oportunidades}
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
          emptyMessage={cargandoSenales ? "Cargando señales…" : "Ningún cliente con señales por ahora"}
        />
        {faltanDatos && !cargandoSenales && (
          <p className="text-[12px] text-pc-text-muted">
            Sin datos de algunas fuentes (usuarios, uso, SUNAT, add-ons o precios): pueden faltar alertas.
          </p>
        )}
      </Seccion>

      {ofreciendo && filaOfrecida && datosOferta && (
        <OfrecerDialog {...datosOferta} fila={ofreciendo.fila} onClose={() => setOfreciendo(null)} />
      )}
    </div>
  );
}

export function OportunidadesView({ now: nowProp }: { now?: Date }) {
  const [now] = useState(() => nowProp ?? new Date());
  const overview = useAdminOverview();
  const clients = useAdminClients();
  const companies = useSuperadminCompanies();
  // Estos cuatro no tumban la pestaña: sin ellos el uso, el contacto y lo ya ofrecido quedan en «—» o vacíos.
  const users = useUsersSummary();
  const usage = usePlatformUsage();
  const sunat = useSunatUsage();
  const ofertas = useOffers();
  const contextoSenales = useContextoSenales();

  const principales = [
    { nombre: "los add-ons de la red", query: overview },
    { nombre: "las suscripciones", query: clients },
    { nombre: "las empresas", query: companies },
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
  if (!overview.data || !clients.data || !companies.data) {
    return <PanelSkeleton variant="kpis" label="oportunidades" />;
  }

  return (
    <Contenido
      overview={overview.data}
      clients={clients.data}
      companies={companies.data}
      users={users.data ?? null}
      usage={usage.data ?? null}
      sunat={sunat.data?.sunat ?? null}
      ofertas={ofertas.data}
      contextoSenales={contextoSenales}
      now={now}
    />
  );
}

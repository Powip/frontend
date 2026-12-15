"use client";

import type { ReactNode } from "react";
import { AdminTable, type ColumnaTabla } from "@/app/administracion/_components/ui";
import { formatNumber, formatSoles, formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { useAdminCohorts } from "@/hooks/useSuperadminData";
import { descargarTabla } from "@/lib/superadmin/excel";
import { monthLabel, monthShort } from "@/lib/superadmin/fechas";
import { mesesConMovimiento } from "@/lib/superadmin/model";
import type { AdminCohort, AdminCohortCell, AdminCohorts, AdminMonth, AdminOverview } from "@/lib/superadmin/types";
import { decimasPct, porcentaje } from "@/lib/superadmin/formato";
import { cn } from "@/lib/utils";
import { Bloque, BotonExcel, Definicion, Pastilla } from "./ui";

// FEAT-37 T5-2 — Ingresos: «Cascada del MRR» y «Cohortes» (tanda-5-diseno §5). Los números llegan calculados de
// ms-subscription (`admin/overview` y `admin/cohorts`): acá solo se ubican y se les da formato. Un dato que falta es «—».

const MONEY = '"S/" #,##0.00';
const PORCENTAJE = "0.0%";

function Tarjeta({ titulo, subtitulo, acciones, children }: { titulo: string; subtitulo?: string; acciones?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="min-w-0 rounded-2xl border border-pc-border bg-pc-card p-4 shadow-[0_1px_2px_rgba(16,32,42,0.04)] sm:p-5">
      <header className="mb-3 flex flex-wrap items-start gap-2">
        <div className="min-w-[min(100%,14rem)] flex-1">
          <h3 className="text-sm font-semibold text-pc-text">{titulo}</h3>
          {subtitulo && <p className="mt-0.5 text-xs text-pc-text-muted">{subtitulo}</p>}
        </div>
        {acciones}
      </header>
      {children}
    </section>
  );
}

const conTip = (titulo: string, definicion: string): ReactNode => (
  <span className="inline-flex items-center gap-1">
    {titulo}
    <Definicion termino={titulo}>{definicion}</Definicion>
  </span>
);

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

/** «S/ 30.00 · 1 cliente»: el monto y, si alguien se movió, cuántos. */
function montoYClientes(monto: number, clientes: number): string {
  return clientes > 0 ? `${formatSolesDecimales(monto)} · ${clientes} ${plural(clientes, "cliente", "clientes")}` : formatSolesDecimales(monto);
}

// ---------------------------------------------------------------------------------------------------------------
// Cascada del MRR
// ---------------------------------------------------------------------------------------------------------------

export const DEF_CASCADA = {
  inicio: "MRR al cierre del mes anterior, según los pagos de plan de cada cliente.",
  nuevos: "Clientes sin MRR al cierre anterior cuyo primer pago de plan es de este mes: su MRR al cierre.",
  volvieron: "Clientes que ya habían pagado antes, sin MRR al cierre anterior y con MRR ahora: su MRR al cierre.",
  subas: "Clientes con MRR en los dos cierres que ahora pagan más (cambio de plan o add-on, visto en el cobro siguiente): la diferencia.",
  bajadas: "Clientes con MRR en los dos cierres que ahora pagan menos: la diferencia.",
  bajas: "Clientes con MRR al cierre anterior y sin MRR ahora: lo que pagaban.",
  sinCobrar:
    "Solo en el mes en curso: MRR de hoy según el plan y los add-ons de cada cliente menos el que dan sus pagos. Son cambios que todavía no se cobraron.",
  cierre: "MRR al cierre del mes (en el mes en curso, hoy). Es inicio + nuevos + volvieron + subas − bajadas de plan − bajas.",
  nrr: "(Inicio + subas − bajadas de plan − bajas) ÷ inicio. No suma nuevos ni los que volvieron. «—»: el mes arrancó sin MRR.",
} as const;

export function CascadaMrr({ overview }: { overview: AdminOverview }) {
  const mesActual = overview.today.slice(0, 7);
  const meses = [...mesesConMovimiento(overview.months)].reverse();
  const provisorio = (m: AdminMonth) => m.month === mesActual;

  const columnas: ColumnaTabla<AdminMonth>[] = [
    {
      id: "mes",
      header: "Mes",
      align: "left",
      cell: (m) => (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          {monthLabel(m.month)}
          {provisorio(m) && <Pastilla tono="warn">provisorio</Pastilla>}
        </span>
      ),
      sortValue: (m) => m.month,
    },
    { id: "inicio", header: conTip("Inicio", DEF_CASCADA.inicio), cell: (m) => formatSolesDecimales(m.openingMrr), sortValue: (m) => m.openingMrr },
    { id: "nuevos", header: conTip("+ Nuevos", DEF_CASCADA.nuevos), cell: (m) => formatSolesDecimales(m.newMrr), sortValue: (m) => m.newMrr },
    {
      id: "volvieron",
      header: conTip("+ Volvieron", DEF_CASCADA.volvieron),
      cell: (m) => formatSolesDecimales(m.returnedMrr),
      sortValue: (m) => m.returnedMrr,
    },
    {
      id: "subas",
      header: conTip("+ Subas", DEF_CASCADA.subas),
      cell: (m) => montoYClientes(m.expansionMrr, m.expansionCount),
      sortValue: (m) => m.expansionMrr,
    },
    {
      id: "bajadas",
      header: conTip("− Bajadas de plan", DEF_CASCADA.bajadas),
      cell: (m) => montoYClientes(m.contractionMrr, m.contractionCount),
      sortValue: (m) => m.contractionMrr,
    },
    { id: "bajas", header: conTip("− Bajas", DEF_CASCADA.bajas), cell: (m) => formatSolesDecimales(m.churnMrr), sortValue: (m) => m.churnMrr },
    {
      id: "sinCobrar",
      header: conTip("Cambios sin cobrar todavía", DEF_CASCADA.sinCobrar),
      cell: (m) => (m.unbilledChange === null ? "—" : formatSolesDecimales(m.unbilledChange)),
      sortValue: (m) => m.unbilledChange,
    },
    {
      id: "cierre",
      header: conTip("= Cierre", DEF_CASCADA.cierre),
      cell: (m) => <span className="font-bold">{formatSolesDecimales(m.closingMrr)}</span>,
      sortValue: (m) => m.closingMrr,
    },
    { id: "nrr", header: conTip("NRR", DEF_CASCADA.nrr), cell: (m) => porcentaje(m.nrr), sortValue: (m) => m.nrr },
  ];

  const exportar = () =>
    descargarTabla({
      titulo: "Superadmin - Cascada del MRR",
      filtros: [["Fecha", overview.today]],
      hoja: "Cascada",
      columnas: [
        { header: "Mes", key: "mes", width: 12 },
        { header: "Provisorio", key: "provisorio", width: 11 },
        { header: "Inicio", key: "inicio", width: 14, numFmt: MONEY },
        { header: "Nuevos", key: "nuevos", width: 14, numFmt: MONEY },
        { header: "Volvieron", key: "volvieron", width: 14, numFmt: MONEY },
        { header: "Subas", key: "subas", width: 14, numFmt: MONEY },
        { header: "Clientes con suba", key: "subasClientes", width: 12 },
        { header: "Bajadas de plan", key: "bajadas", width: 14, numFmt: MONEY },
        { header: "Clientes con bajada", key: "bajadasClientes", width: 12 },
        { header: "Bajas", key: "bajas", width: 14, numFmt: MONEY },
        { header: "Cambios sin cobrar todavía", key: "sinCobrar", width: 16, numFmt: MONEY },
        { header: "Cierre", key: "cierre", width: 14, numFmt: MONEY },
        { header: "NRR", key: "nrr", width: 10, numFmt: PORCENTAJE },
      ],
      filas: meses.map((m) => ({
        mes: m.month,
        provisorio: provisorio(m) ? "Sí" : "",
        inicio: m.openingMrr,
        nuevos: m.newMrr,
        volvieron: m.returnedMrr,
        subas: m.expansionMrr,
        subasClientes: m.expansionCount,
        bajadas: m.contractionMrr,
        bajadasClientes: m.contractionCount,
        bajas: m.churnMrr,
        sinCobrar: m.unbilledChange,
        cierre: m.closingMrr,
        nrr: m.nrr,
      })),
    });

  return (
    <Tarjeta
      titulo="Cascada del MRR"
      subtitulo="De dónde sale el MRR de cada cierre: inicio, nuevos, volvieron, subas, bajadas de plan y bajas, cliente por cliente."
      acciones={<BotonExcel onClick={() => void exportar()} />}
    >
      <AdminTable
        caption="Cascada del MRR por mes"
        rows={meses}
        getRowKey={(m) => m.month}
        columns={columnas}
        emptyMessage="Todavía no hay pagos registrados"
        pageSize={10}
        itemName="meses"
      />
      <div className="mt-3 space-y-1.5 text-[12px] text-pc-text-muted">
        <p>
          El mes en curso es provisorio: compara el cierre del mes anterior con hoy y suma la línea «Cambios sin cobrar
          todavía», para que cierre con el MRR de hoy.
        </p>
        <p className="rounded-lg border border-pc-border-soft bg-pc-bg px-3 py-2">
          La cascada compara cierres de mes, cliente por cliente. Por eso sus bajas pueden no coincidir con las de
          «Movimiento mensual», que cuenta lo que pasó dentro del mes. Son dos lecturas distintas: no se suman ni se restan
          entre sí.
        </p>
      </div>
    </Tarjeta>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Cohortes
// ---------------------------------------------------------------------------------------------------------------

type Rango = "alto" | "medio" | "bajo" | "sinDato";

/** Se compara lo que se ve (un decimal), así 0,8996 («90.0 %») cae en el rango de arriba. */
function rangoDe(fraccion: number | null): Rango {
  const decimas = decimasPct(fraccion);
  if (decimas === null) return "sinDato";
  if (decimas >= 900) return "alto";
  if (decimas >= 600) return "medio";
  return "bajo";
}

const COLOR_RANGO: Record<Rango, string> = {
  alto: "bg-pc-ok-soft text-pc-ok",
  medio: "bg-pc-warn-soft text-pc-warn",
  bajo: "bg-pc-bad-soft text-pc-bad",
  sinDato: "bg-pc-border-soft text-pc-text-muted",
};

const LEYENDA: Array<{ rango: Rango; texto: string }> = [
  { rango: "alto", texto: "90 % o más" },
  { rango: "medio", texto: "60 % a 89.9 %" },
  { rango: "bajo", texto: "menos de 60 %" },
  { rango: "sinDato", texto: "sin MRR inicial" },
];

function Celda({ cohorte, celda, provisoria }: { cohorte: AdminCohort; celda: AdminCohortCell; provisoria: boolean }) {
  const rango = rangoDe(celda.mrrPct);
  const descripcion = `${monthLabel(celda.month)}: ${celda.active} de ${cohorte.size} ${plural(cohorte.size, "cliente", "clientes")} · ${porcentaje(celda.mrrPct)} del MRR inicial${provisoria ? " (a hoy, provisorio)" : ""}`;
  return (
    <td className="p-0.5" title={descripcion} data-rango={rango}>
      <div className={cn("rounded-md px-2 py-1 text-center tabular-nums", COLOR_RANGO[rango], provisoria && "ring-1 ring-inset ring-pc-warn/40")}>
        <div className="text-[12px] font-semibold">{`${celda.active}/${cohorte.size}`}</div>
        <div className="text-[11px]">{porcentaje(celda.mrrPct)}</div>
      </div>
    </td>
  );
}

function TablaCohortes({ data }: { data: AdminCohorts }) {
  const mesActual = data.today.slice(0, 7);
  if (data.cohorts.length === 0) return <p className="text-[13px] text-pc-text-muted">Todavía no hay cohortes: nadie pagó un plan en los últimos meses.</p>;
  const columnas = Math.max(...data.cohorts.flatMap((c) => c.cells.map((x) => x.offset))) + 1;
  const offsets = Array.from({ length: columnas }, (_, i) => i);
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0 text-[12.5px]">
          <caption className="sr-only">Cohortes por mes de alta</caption>
          <thead>
            <tr className="text-[11px] uppercase text-pc-text-muted">
              <th scope="col" className="px-2 py-1 text-left font-semibold">Cohorte</th>
              <th scope="col" className="px-2 py-1 text-right font-semibold">Clientes</th>
              <th scope="col" className="px-2 py-1 text-right font-semibold">MRR inicial</th>
              {offsets.map((o) => (
                <th key={o} scope="col" className="px-1 py-1 text-center font-semibold">{`Mes ${o}`}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.cohorts.map((c) => {
              const porOffset = new Map(c.cells.map((x) => [x.offset, x]));
              return (
                <tr key={c.month}>
                  <th scope="row" className="whitespace-nowrap px-2 py-1 text-left font-semibold text-pc-text">
                    {`${monthShort(c.month)} ${c.month.slice(0, 4)}`}
                  </th>
                  <td className="px-2 py-1 text-right tabular-nums">{formatNumber(c.size)}</td>
                  <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums">{formatSoles(c.initialMrr)}</td>
                  {offsets.map((o) => {
                    const celda = porOffset.get(o);
                    return celda ? (
                      <Celda key={o} cohorte={c} celda={celda} provisoria={celda.month === mesActual} />
                    ) : (
                      <td key={o} aria-hidden />
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-3 space-y-1.5 text-[12px] text-pc-text-muted">
        <ul aria-label="Leyenda de colores" className="flex flex-wrap gap-2">
          {LEYENDA.map((l) => (
            <li key={l.rango} className={cn("rounded-md px-2 py-0.5 font-semibold", COLOR_RANGO[l.rango])}>
              {l.texto}
            </li>
          ))}
        </ul>
        <p>
          Cada fila es el mes del primer pago de plan. n/N: clientes de esa cohorte que siguen pagando al cierre de cada mes,
          de los que entraron. %: el MRR que siguen pagando sobre el MRR con el que entraron (pasa de 100 % si subieron de
          plan). El color va por ese %. Quien vuelve, vuelve a contar.
        </p>
        <p>La última celda de cada fila es el mes en curso, a hoy: es provisoria (borde amarillo).</p>
      </div>
    </>
  );
}

/** Carga y falla sola: si cae, la tarjeta lo dice con «Reintentar» y el resto de Ingresos sigue. */
export function Cohortes() {
  const cohortes = useAdminCohorts();
  return (
    <Tarjeta titulo="Cohortes" subtitulo="Retención por mes de alta: cuántos siguen y cuánto MRR conservan, mes a mes">
      <Bloque query={cohortes} nombre="las cohortes" variante="tabla">
        {(data) => <TablaCohortes data={data} />}
      </Bloque>
    </Tarjeta>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { AdminTable, type ColumnaTabla } from "@/app/administracion/_components/ui";
import { formatNumber, formatSoles, formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { useUnitEconomics } from "@/hooks/useSuperadminData";
import { hoyLima, limaMonth, monthLabel } from "@/lib/superadmin/fechas";
import type {
  UnitEconomics,
  UnitEconomicsChannelRow,
  UnitEconomicsChurn,
  UnitEconomicsCostToServe,
  UnitEconomicsPlanRow,
} from "@/lib/superadmin/types";
import { textoMeses, textoPct, textoRatio, textoSalud } from "@/lib/superadmin/unitEconomics";
import { Bloque, Definicion, Pastilla, SuperKpi } from "./ui";

// FEAT-37 T4-1 — Unit Economics (tanda-4-diseno §6.1): seis indicadores, la economía de un cliente, el costo de servir
// por componente, y las tablas por plan y por canal. Todos los números llegan calculados del servidor; acá solo se
// muestran. Un null es «no hay dato» y se muestra «—», nunca 0.

const SIN_DATO = "—";
const SIN_SUPUESTOS = "Cargá los supuestos en Configuración";
const FORMATO_MES = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Soles: enteros sin decimales, el resto con 2 (igual que el historial). */
const soles = (n: number | null | undefined): string =>
  typeof n !== "number" || !Number.isFinite(n) ? SIN_DATO : Number.isInteger(n) ? formatSoles(n) : formatSolesDecimales(n);

/** Un número del servidor con coma decimal: 3.5 → «3,5». */
const numeroEs = (n: number): string => String(n).replace(".", ",");

// Las fórmulas son las de tanda-4-diseno §6.2 (el servidor las calcula; los «?» las muestran tal cual). Los nombres de
// campo del servidor se dicen como los muestra Ingresos.
const FORMULA = {
  clientes:
    "Mes en curso: los clientes que pagan del resumen de Ingresos. Mes cerrado: «Clientes al cierre» de ese mes. Misma definición que Ingresos.",
  mrr: "Plan + add-ons, sin RUC extra, en todos los meses: es la columna «MRR al cierre» de Ingresos (para el mes en curso se llena con plan + add-ons de hoy). Una sola definición para que el ARPU sea comparable entre meses.",
  arpu: "MRR ÷ clientes que pagan.",
  costoDeServir:
    "infra + (% pasarela × ARPU) + soporte + operación courier × (clientes con add-on courier ÷ clientes) + operación SUNAT × (clientes con add-on SUNAT ÷ clientes). Es la fórmula del jefe. «Con add-on» = add-on vigente, pagado o regalado: hoy en el mes en curso; en un mes cerrado, el de la foto mensual.",
  margen: "ARPU − costo de servir; % = margen ÷ ARPU.",
  ingresoAparte:
    "(convenios con couriers del mes + comisión de Powip sobre Mercado Pago del mes) ÷ clientes que pagan. Los dos montos son los mismos que muestra «Ingresos por integraciones» para el mes.",
  contribucion: "margen + ingreso aparte del plan por cliente.",
  vidaMedia: "1 ÷ churn, en meses con un decimal. Con churn 0: «sin bajas en 3 meses», y LTV, LTV/CAC y vida media muestran «—».",
  ltv: "contribución total × vida media.",
  cac: "inversión en publicidad del mes (suma de canales) ÷ clientes nuevos del mes. Con 0 nuevos: «—».",
  ltvToCac: "LTV ÷ CAC, con un decimal. Semáforo del jefe: ≥ 3 «Saludable», ≥ 1,5 «Aceptable», < 1,5 «En rojo».",
  payback: "CAC ÷ contribución total, en meses con un decimal. Contribución ≤ 0: «no se recupera». Bien si ≤ 12.",
} as const;

/** El churn nombra los meses con los que se calculó. */
function formulaChurn(churn: UnitEconomicsChurn): string {
  const cuenta =
    churn.months.length > 0
      ? `Promedio de los ${churn.months.length} últimos meses cerrados (${churn.months.map((m) => monthLabel(m.month)).join(", ")})`
      : "Promedio de los 3 últimos meses cerrados";
  return `${cuenta} de bajas ÷ clientes al cierre del mes anterior. Un mes con denominador 0 no cuenta.`;
}

function textoSinBajas(n: number): string {
  return `sin bajas en ${n === 1 ? "1 mes" : `${n} meses`}`;
}

function Tarjeta({
  titulo,
  subtitulo,
  acciones,
  children,
}: {
  titulo: string;
  subtitulo?: ReactNode;
  acciones?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={titulo}
      className="min-w-0 rounded-2xl border border-pc-border bg-pc-card p-4 shadow-[0_1px_2px_rgba(16,32,42,0.04)] sm:p-5"
    >
      <header className="mb-3 flex flex-wrap items-start gap-2">
        <div className="min-w-[min(100%,14rem)] flex-1">
          <h3 className="text-sm font-semibold text-pc-text">{titulo}</h3>
          {subtitulo && <div className="mt-0.5 text-xs text-pc-text-muted">{subtitulo}</div>}
        </div>
        {acciones}
      </header>
      {children}
    </section>
  );
}

function Aviso({ tono = "info", children }: { tono?: "info" | "warn"; children: ReactNode }) {
  const color =
    tono === "warn" ? "border-pc-warn/30 bg-pc-warn-soft text-pc-warn" : "border-pc-border-soft bg-pc-bg text-pc-text-muted";
  return <div className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-[12.5px] ${color}`}>{children}</div>;
}

const claseEnlace = "font-semibold text-pc-primary underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary";

/** El enlace a Configuración, en el mes que se está viendo. */
function CargaSupuestos({ mes, className }: { mes: string; className?: string }) {
  return (
    <Link href={`/superadmin/configuracion?mes=${mes}`} className={`${claseEnlace} ${className ?? ""}`}>
      {SIN_SUPUESTOS}
    </Link>
  );
}

function Avisos({ data }: { data: UnitEconomics }) {
  const sinCanal = data.newWithoutChannelUserIds.length;
  const hay =
    data.current ||
    (data.assumptionsInherited && data.assumptionsMonth !== null) ||
    data.assumptionsMonth === null ||
    data.costToServe.addOnsFromToday ||
    !data.extraRevenue.ok ||
    sinCanal > 0;
  if (!hay) return null;
  return (
    <div className="space-y-2">
      {data.current && <Aviso>Mes en curso: nuevos, bajas e inversión son del mes parcial</Aviso>}
      {data.assumptionsInherited && data.assumptionsMonth !== null && (
        <Aviso>{`Usa los supuestos de ${monthLabel(data.assumptionsMonth)}`}</Aviso>
      )}
      {data.assumptionsMonth === null && (
        <Aviso tono="warn">
          <CargaSupuestos mes={data.month} />
        </Aviso>
      )}
      {data.costToServe.addOnsFromToday && <Aviso>Prorrateo con los add-ons de hoy: no hay foto de ese mes</Aviso>}
      {!data.extraRevenue.ok && <Aviso tono="warn">Ingreso aparte del plan: no disponible</Aviso>}
      {sinCanal > 0 && (
        <Aviso tono="warn">
          <span aria-hidden>⚠</span>
          <span>
            {sinCanal === 1
              ? "1 cliente nuevo de este mes no tiene canal"
              : `${formatNumber(sinCanal)} clientes nuevos de este mes no tienen canal`}
          </span>
          <Link
            href="/superadmin/clientes?filtro=sin-canal"
            className="rounded-lg border border-pc-border bg-pc-card px-2.5 py-1 text-[12px] font-semibold text-pc-text outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary"
          >
            Completar
          </Link>
        </Aviso>
      )}
    </div>
  );
}

function Indicadores({ data }: { data: UnitEconomics }) {
  const sinSupuestos = data.assumptionsMonth === null;
  const pedir = <CargaSupuestos mes={data.month} className="text-sm" />;
  const salud = textoSalud(data.health);
  // Sin ratio que mostrar («—») no hay semáforo, aunque la salud llegue: no puede contradecir un número que no se ve.
  // Salvo el rojo: sin ratio solo llega con LTV ≤ 0 (cada cliente pierde plata) y esa señal tiene que verse.
  const ratio = textoRatio(data.ltvToCac, data.ltvToCacInfinite);
  const sinRatio = ratio === SIN_DATO;
  const hayPastilla = !sinSupuestos && data.health !== null && (!sinRatio || data.health === "RED");
  const textoPastilla = sinRatio && data.health === "RED" ? "En rojo (LTV negativo)" : salud.texto;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
      <SuperKpi
        label="CAC"
        value={sinSupuestos ? pedir : soles(data.cac)}
        sub={sinSupuestos ? undefined : "por cliente nuevo"}
        definicion={FORMULA.cac}
      />
      <SuperKpi
        label="LTV"
        value={sinSupuestos ? pedir : soles(data.ltv)}
        sub={sinSupuestos ? undefined : `vida ${textoMeses(data.lifetimeMonths)}`}
        definicion={FORMULA.ltv}
      />
      <SuperKpi
        label="LTV / CAC"
        value={sinSupuestos ? pedir : ratio}
        sub={hayPastilla ? <Pastilla tono={salud.tono}>{textoPastilla}</Pastilla> : undefined}
        definicion={FORMULA.ltvToCac}
      />
      <SuperKpi
        label="Payback"
        value={sinSupuestos ? pedir : data.paybackNever ? "no se recupera" : textoMeses(data.paybackMonths)}
        sub={sinSupuestos ? undefined : "recuperás el CAC"}
        definicion={FORMULA.payback}
      />
      <SuperKpi label="ARPU" value={soles(data.arpu)} sub="ingreso por cliente/mes" definicion={FORMULA.arpu} />
      <SuperKpi
        label="Margen contrib."
        value={sinSupuestos ? pedir : textoPct(data.marginPct)}
        sub={sinSupuestos || data.margin === null ? undefined : `${soles(data.margin)}/cliente`}
        definicion={FORMULA.margen}
      />
    </div>
  );
}

function Linea({
  label,
  valor,
  definicion,
  termino,
  fuerte,
  detalle,
}: {
  label: string;
  valor: string;
  definicion?: string;
  termino?: string;
  fuerte?: boolean;
  /** Una línea chica debajo, para decir de qué se compone el valor. */
  detalle?: string;
}) {
  const fila = (
    <div className={fuerte ? "flex justify-between gap-3 border-t border-pc-border pt-2 font-bold" : "flex justify-between gap-3"}>
      <span className="flex items-center gap-1.5">
        {label}
        {definicion && <Definicion termino={termino ?? label}>{definicion}</Definicion>}
      </span>
      <span className="tabular-nums">{valor}</span>
    </div>
  );
  if (!detalle) return fila;
  return (
    <div>
      {fila}
      <p className="mt-0.5 text-[11.5px] text-pc-text-muted">{detalle}</p>
    </div>
  );
}

function EconomiaPorCliente({ data }: { data: UnitEconomics }) {
  const { costToServe, extraRevenue, churn } = data;
  const costo = costToServe.total === null ? SIN_DATO : `− ${soles(costToServe.total)}`;
  const margen = data.margin === null ? SIN_DATO : `${soles(data.margin)} (${textoPct(data.marginPct)})`;
  const extra = extraRevenue.perClient === null ? SIN_DATO : `+ ${soles(extraRevenue.perClient)}`;
  const churnTexto =
    churn.rate === null
      ? SIN_DATO
      : churn.rate === 0
        ? textoSinBajas(churn.months.length)
        : `${textoPct(churn.rate)} (${churn.months.map((m) => `${monthLabel(m.month)}: ${m.lost} de ${m.base}`).join(" · ")})`;
  return (
    <Tarjeta
      titulo="Economía por cliente (mensual)"
      subtitulo={
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="flex items-center gap-1.5">
            {`${formatNumber(data.payingCustomers)} clientes que pagan`}
            <Definicion termino="Clientes que pagan">{FORMULA.clientes}</Definicion>
          </span>
          <span className="flex items-center gap-1.5">
            {`MRR ${soles(data.mrr)}`}
            <Definicion termino="MRR">{FORMULA.mrr}</Definicion>
          </span>
        </span>
      }
    >
      <div className="space-y-1.5 text-[13px]">
        <Linea label="ARPU" valor={soles(data.arpu)} definicion={FORMULA.arpu} />
        <Linea label="− Costo de servir" termino="Costo de servir" valor={costo} definicion={FORMULA.costoDeServir} />
        <Linea label="= Margen de contribución" termino="Margen" valor={margen} definicion={FORMULA.margen} fuerte />
        <Linea
          label="+ Ingreso aparte del plan"
          termino="Ingreso aparte del plan"
          valor={extra}
          definicion={FORMULA.ingresoAparte}
          detalle={`Convenios con couriers: ${soles(extraRevenue.courierAgreements)} · Comisión Mercado Pago: ${soles(extraRevenue.mercadoPagoCommission)} (totales del mes)`}
        />
        <Linea
          label="= Contribución total"
          termino="Contribución total"
          valor={soles(data.contribution)}
          definicion={FORMULA.contribucion}
          fuerte
        />
      </div>
      <div className="mt-3 space-y-1.5 border-t border-pc-border-soft pt-3 text-[12px] text-pc-text-muted">
        <p className="flex items-center gap-1.5">
          {`Churn mensual: ${churnTexto}`}
          <Definicion termino="Churn">{formulaChurn(churn)}</Definicion>
        </p>
        <p className="flex items-center gap-1.5">
          {`Vida media: ${textoMeses(data.lifetimeMonths)}`}
          <Definicion termino="Vida media">{FORMULA.vidaMedia}</Definicion>
        </p>
        <p className="flex items-center gap-1.5">
          {`LTV: ${soles(data.ltv)}`}
          <Definicion termino="LTV">{FORMULA.ltv}</Definicion>
        </p>
      </div>
    </Tarjeta>
  );
}

interface Componente {
  id: string;
  nombre: string;
  base: string;
  monto: number | null;
}

function componentes(c: UnitEconomicsCostToServe): Componente[] {
  return [
    { id: "infra", nombre: "Infraestructura", base: "fijo", monto: c.infra },
    {
      id: "pasarela",
      nombre: c.gatewayPct === null ? "Pasarela (Flow)" : `Pasarela (Flow ${numeroEs(c.gatewayPct)} %)`,
      base: "% del cobro",
      monto: c.gateway,
    },
    { id: "soporte", nombre: "Soporte", base: "equipo ÷ clientes", monto: c.support },
    {
      id: "courier",
      nombre: "Operación Courier",
      base: `prorrateo (${c.courierCustomers}/${c.customers})`,
      monto: c.courierOps,
    },
    { id: "sunat", nombre: "Operación SUNAT", base: `prorrateo (${c.sunatCustomers}/${c.customers})`, monto: c.sunatOps },
  ];
}

const COLUMNAS_COSTO: ColumnaTabla<Componente>[] = [
  { id: "componente", header: "Componente", align: "left", cell: (c) => c.nombre },
  { id: "base", header: "Base", align: "left", cell: (c) => c.base },
  { id: "monto", header: "S/", cell: (c) => soles(c.monto) },
];

function CostoDeServir({ costo }: { costo: UnitEconomicsCostToServe }) {
  return (
    <Tarjeta
      titulo="Costo de servir, detallado"
      acciones={<span className="text-sm font-semibold tabular-nums text-pc-text">{`${soles(costo.total)} por cliente`}</span>}
    >
      <AdminTable
        caption="Costo de servir por componente"
        rows={componentes(costo)}
        getRowKey={(c) => c.id}
        columns={COLUMNAS_COSTO}
        footer={{ componente: "Total", monto: soles(costo.total) }}
        ordenable={false}
      />
    </Tarjeta>
  );
}

const COLUMNAS_PLAN: ColumnaTabla<UnitEconomicsPlanRow>[] = [
  { id: "plan", header: "Plan", align: "left", cell: (p) => p.plan, sortValue: (p) => p.plan },
  { id: "clientes", header: "Clientes", cell: (p) => formatNumber(p.customers), sortValue: (p) => p.customers },
  { id: "arpu", header: "ARPU", cell: (p) => soles(p.arpu), sortValue: (p) => p.arpu },
  { id: "costo", header: "Costo de servir", cell: (p) => soles(p.costToServe), sortValue: (p) => p.costToServe },
  { id: "margen", header: "Margen", cell: (p) => soles(p.margin), sortValue: (p) => p.margin },
  { id: "margenPct", header: "Margen %", cell: (p) => textoPct(p.marginPct), sortValue: (p) => p.marginPct },
  { id: "ltv", header: "LTV", cell: (p) => soles(p.ltv), sortValue: (p) => p.ltv },
];

function PorPlan({ data }: { data: UnitEconomics }) {
  return (
    <Tarjeta titulo="Economía por plan">
      {data.assumptionsMonth === null ? (
        <CargaSupuestos mes={data.month} />
      ) : data.byPlan === null ? (
        <p className="text-pc-text-muted">Sin foto de ese mes</p>
      ) : (
        <AdminTable
          caption="Economía por plan"
          rows={data.byPlan}
          getRowKey={(p) => p.plan}
          columns={COLUMNAS_PLAN}
          emptyMessage="Nadie paga en este mes"
        />
      )}
    </Tarjeta>
  );
}

interface FilaCanal {
  key: string;
  etiqueta: string;
  fila: UnitEconomicsChannelRow;
  fuerte: boolean;
}

const COLUMNAS_CANAL: ColumnaTabla<FilaCanal>[] = [
  { id: "canal", header: "Canal", align: "left", cell: (f) => f.etiqueta },
  { id: "inversion", header: "Inversión", cell: (f) => soles(f.fila.investment) },
  { id: "nuevos", header: "Nuevos", cell: (f) => formatNumber(f.fila.newCustomers) },
  { id: "cac", header: "CAC", cell: (f) => soles(f.fila.cac) },
  { id: "ratio", header: "LTV ÷ CAC", cell: (f) => textoRatio(f.fila.ltvToCac, f.fila.ltvToCacInfinite) },
];

/**
 * La tabla «CAC por canal»: los canales, «Sin canal» y «Blended» (el total que calcula el servidor). Sin supuestos del mes
 * no hay CAC: pide cargarlos. T6-2b: Adquisición la reusa en «Origen & CAC», por eso va suelta y exportada.
 */
export function TablaCacPorCanal({ data }: { data: UnitEconomics }) {
  if (data.assumptionsMonth === null) return <CargaSupuestos mes={data.month} />;
  const filas: FilaCanal[] = [
    ...data.byChannel.map((fila) => ({ key: fila.channel, etiqueta: fila.label, fila, fuerte: false })),
    { key: "NONE", etiqueta: "Sin canal", fila: data.withoutChannel, fuerte: true },
    { key: "BLENDED", etiqueta: "Blended", fila: data.blended, fuerte: true },
  ];
  return (
    <AdminTable
      caption="CAC por canal"
      rows={filas}
      getRowKey={(f) => f.key}
      columns={COLUMNAS_CANAL}
      rowClassName={(f) => (f.fuerte ? "font-bold" : undefined)}
      ordenable={false}
    />
  );
}

function PorCanal({ data }: { data: UnitEconomics }) {
  return (
    <Tarjeta titulo="CAC por canal">
      <TablaCacPorCanal data={data} />
    </Tarjeta>
  );
}

function Contenido({ data }: { data: UnitEconomics }) {
  return (
    <div className="space-y-5">
      <Avisos data={data} />
      <Indicadores data={data} />
      <div className="grid gap-4 lg:grid-cols-2">
        <EconomiaPorCliente data={data} />
        <CostoDeServir costo={data.costToServe} />
      </div>
      <PorPlan data={data} />
      <PorCanal data={data} />
    </div>
  );
}

const claseControl =
  "rounded-lg border border-pc-border bg-pc-card px-2.5 py-1.5 text-[12.5px] text-pc-text outline-none focus-visible:ring-2 focus-visible:ring-pc-primary";

export function UnitEconomicsView() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname() ?? "/superadmin/unit-economics";

  const mesUrl = params?.get("mes") ?? null;
  const mesPedido = mesUrl && FORMATO_MES.test(mesUrl) ? mesUrl : null;
  const query = useUnitEconomics(mesPedido);
  const data = query.data;

  // Mientras carga un mes nuevo, el selector muestra solo ese mes; con la respuesta, la lista completa.
  const mesVisto = data?.month ?? mesPedido;
  const meses = data
    ? data.availableMonths.includes(data.month)
      ? data.availableMonths
      : [data.month, ...data.availableMonths]
    : mesVisto
      ? [mesVisto]
      : [];
  const mesActual = limaMonth(hoyLima());

  const cambiarMes = (mes: string) => {
    const siguiente = new URLSearchParams(params?.toString() ?? "");
    siguiente.set("mes", mes);
    router.replace(`${pathname}?${siguiente.toString()}`, { scroll: false });
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-base font-bold text-pc-text">Unit Economics</h2>
        {meses.length > 0 && (
          <label className="flex items-center gap-2 text-[12.5px] text-pc-text-muted">
            Mes
            <select
              value={mesVisto ?? ""}
              onChange={(e) => cambiarMes(e.target.value)}
              disabled={!data}
              className={claseControl}
            >
              {meses.map((m) => (
                <option key={m} value={m}>
                  {m === mesActual || (data?.current && m === data.month) ? `${monthLabel(m)} (en curso)` : monthLabel(m)}
                </option>
              ))}
            </select>
          </label>
        )}
        <Link href={`/superadmin/configuracion${mesVisto ? `?mes=${mesVisto}` : ""}`} className={`${claseEnlace} text-[12.5px]`}>
          Editar supuestos →
        </Link>
      </header>
      <Bloque query={query} nombre="unit economics" variante="kpis">
        {(contenido) => <Contenido data={contenido} />}
      </Bloque>
    </div>
  );
}

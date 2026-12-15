"use client";

import Link from "next/link";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { AdminTable, type ColumnaTabla } from "@/app/administracion/_components/ui";
import { Pagination } from "@/components/ui/pagination";
import { formatNumber, formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { useAvisosDeHoy, useFacturas } from "@/hooks/useSuperadminData";
import { ACLARACION_EN_FRASE, ACLARACION_NUMERO, conceptoFactura, faltaContacto, TEXTO_APAGADAS, textoEnvio, textoModo } from "@/lib/superadmin/cobranza";
import { descargarTabla } from "@/lib/superadmin/excel";
import { diaCorto } from "@/lib/superadmin/fechas";
import { gatewayLabel } from "@/lib/superadmin/model";
import { hrefPerfil } from "@/lib/superadmin/perfil";
import type { AvisoCobro, AvisosDeHoy, FacturaSaas } from "@/lib/superadmin/types";
import { getTodasLasFacturas } from "@/services/superadminCobranza";
import { Nota } from "./acciones/ui";
import { AccionesAviso, EstadoDelAviso } from "./avisosUi";
import { BotonExcel, Definicion, FranjaFuente, SuperKpi } from "./ui";

// FEAT-37 T5-5 — Ingresos: «Facturas SaaS» (Por cobrar, Vencido (facturas) y las vencidas de la red) y «Cobranza de hoy»
// (los recordatorios que arma el job cada día, en cualquier modo: con los correos apagados la lista sirve para avisar a
// mano por WhatsApp y marcar). Todo llega calculado de ms-subscription. Cada tarjeta carga y falla sola, aparte del bloque
// de suscripciones: el «En mora» de siempre no cambia (D5-30).

const MONEY = '"S/" #,##0.00';
const VENCIDAS_POR_PAGINA = 10;

const DEF_EN_MORA =
  "El «En mora» de siempre: clientes con el plan vencido, calculado con las suscripciones de hoy. No sale de las facturas y no cambia con ellas.";
const DEF_POR_COBRAR =
  "Suma de las facturas SaaS pendientes de toda la red, vencidas incluidas. Las pendientes nacen 7 días antes del fin de un plan manual. No es lo mismo que «En mora».";
const DEF_VENCIDO_FACTURAS =
  "Facturas SaaS pendientes con el vencimiento ya pasado (día de Lima). Puede no coincidir con «En mora»: las facturas arrancan el día que se prendieron y una suscripción que expira anula la suya.";

/** Cómo nombrar y a qué ficha llevar a un cliente. `ficha` es la clave de la fila de Clientes. */
export type ClienteDe = (userId: string | null, companyId?: string | null) => { nombre: string; ficha: string | null };

function Tarjeta({
  titulo,
  subtitulo,
  definicion,
  acciones,
  children,
}: {
  titulo: string;
  subtitulo?: ReactNode;
  definicion?: string;
  acciones?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={titulo} className="min-w-0 rounded-2xl border border-pc-border bg-pc-card p-4 shadow-[0_1px_2px_rgba(16,32,42,0.04)] sm:p-5">
      <header className="mb-3 flex flex-wrap items-start gap-2">
        <div className="min-w-[min(100%,14rem)] flex-1">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-pc-text">
            {titulo}
            {definicion && <Definicion termino={titulo}>{definicion}</Definicion>}
          </h3>
          {subtitulo && <div className="mt-0.5 text-xs text-pc-text-muted">{subtitulo}</div>}
        </div>
        {acciones}
      </header>
      {children}
    </section>
  );
}

const CLASE_ENLACE =
  "font-semibold text-pc-text underline-offset-2 outline-none hover:text-pc-primary hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary";

function Cliente({ nombre, ficha }: { nombre: string; ficha: string | null }) {
  if (!ficha) return <span className="font-semibold">{nombre}</span>;
  return (
    <Link href={hrefPerfil(ficha)} className={CLASE_ENLACE}>
      {nombre}
    </Link>
  );
}

const diasDeAtraso = (f: FacturaSaas) => (f.daysOverdue === null ? "—" : f.daysOverdue === 1 ? "1 día" : `${f.daysOverdue} días`);

// ---------------------------------------------------------------------------------------------------------------
// Facturas SaaS
// ---------------------------------------------------------------------------------------------------------------

/**
 * «Por cobrar» y «Vencido (facturas)» junto al «En mora» de siempre (que no se reemplaza: D5-30), y la lista de las
 * facturas vencidas de la red, paginada por el backend. `enMora` es el del overview (undefined mientras carga o si falla).
 */
export function FacturasRed({ enMora, clienteDe }: { enMora?: { customers: number; amount: number }; clienteDe: ClienteDe }) {
  const [pagina, setPagina] = useState(1);
  const consulta = useFacturas({ status: "OVERDUE", page: pagina, pageSize: VENCIDAS_POR_PAGINA });
  const [exportando, setExportando] = useState(false);
  const data = consulta.data;

  const exportar = async () => {
    setExportando(true);
    try {
      const todas = await getTodasLasFacturas("OVERDUE");
      await descargarTabla({
        titulo: "Superadmin - Facturas vencidas",
        filtros: [
          ["Fecha", data?.today ?? ""],
          ["Estado", "Vencidas"],
          ["N.°", ACLARACION_NUMERO],
        ],
        hoja: "Vencidas",
        columnas: [
          { header: "Cliente", key: "cliente", width: 32 },
          { header: "N.° interno", key: "numero", width: 14 },
          { header: "Concepto", key: "concepto", width: 12 },
          { header: "Pasarela", key: "pasarela", width: 10 },
          { header: "Período desde", key: "desde", width: 13 },
          { header: "Período hasta", key: "hasta", width: 13 },
          { header: "Emisión", key: "emision", width: 12 },
          { header: "Venció", key: "vencio", width: 12 },
          { header: "Días de atraso", key: "dias", width: 13 },
          { header: "Total", key: "total", width: 12, numFmt: MONEY },
          { header: "Base", key: "base", width: 12, numFmt: MONEY },
          { header: "IGV", key: "igv", width: 12, numFmt: MONEY },
        ],
        filas: todas.map((f) => ({
          cliente: clienteDe(f.userId, f.companyId).nombre,
          numero: f.number,
          concepto: conceptoFactura(f.kind),
          pasarela: gatewayLabel(f.gateway),
          desde: f.periodStart ?? "",
          hasta: f.periodEnd ?? "",
          emision: f.issuedOn ?? "",
          vencio: f.dueOn ?? "",
          dias: f.daysOverdue ?? "",
          total: f.total,
          base: f.taxableBase,
          igv: f.igv,
        })),
      });
    } catch {
      toast.error("No se pudo armar el Excel de las facturas vencidas");
    } finally {
      setExportando(false);
    }
  };

  const columnas: ColumnaTabla<FacturaSaas>[] = [
    {
      id: "cliente",
      header: "Cliente",
      align: "left",
      cell: (f) => {
        const c = clienteDe(f.userId, f.companyId);
        return <Cliente nombre={c.nombre} ficha={c.ficha} />;
      },
    },
    {
      id: "numero",
      header: "N.°",
      align: "left",
      cell: (f) => (
        <span className="tabular-nums" title={ACLARACION_NUMERO}>
          {f.number}
        </span>
      ),
    },
    { id: "vencio", header: "Venció", cell: (f) => diaCorto(f.dueOn, true) },
    { id: "dias", header: "Días de atraso", cell: diasDeAtraso },
    { id: "total", header: "Total", cell: (f) => formatSolesDecimales(f.total) },
  ];

  const totalPaginas = data ? Math.max(1, Math.ceil(data.meta.total / (data.meta.page_size || VENCIDAS_POR_PAGINA))) : 1;

  return (
    <section aria-label="Facturas SaaS" className="space-y-3">
      {consulta.isError ? (
        <FranjaFuente nombre="las facturas SaaS" error={consulta.error} onReintentar={() => void consulta.refetch()} reintentando={consulta.isFetching} />
      ) : data && !data.enabled ? (
        <p className="text-[12.5px] text-pc-text-soft">{TEXTO_APAGADAS}</p>
      ) : null}
      {(!data || data.enabled) && !consulta.isError && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <SuperKpi
              label="En mora (hoy)"
              value={enMora ? formatSolesDecimales(enMora.amount) : "—"}
              sub={enMora ? `${formatNumber(enMora.customers)} ${enMora.customers === 1 ? "cliente" : "clientes"}` : undefined}
              definicion={DEF_EN_MORA}
            />
            <SuperKpi
              label="Por cobrar"
              loading={!data}
              value={data ? formatSolesDecimales(data.totals.receivable) : ""}
              sub={data ? `${formatNumber(data.totals.receivableCount)} ${data.totals.receivableCount === 1 ? "factura pendiente" : "facturas pendientes"}` : undefined}
              definicion={DEF_POR_COBRAR}
            />
            <SuperKpi
              label="Vencido (facturas)"
              loading={!data}
              value={data ? formatSolesDecimales(data.totals.overdue) : ""}
              sub={data ? `${formatNumber(data.totals.overdueCount)} ${data.totals.overdueCount === 1 ? "factura vencida" : "facturas vencidas"}` : undefined}
              definicion={DEF_VENCIDO_FACTURAS}
            />
          </div>
          <Tarjeta
            titulo="Facturas vencidas de la red"
            subtitulo={`Pendientes con el vencimiento ya pasado. N.° PW-…: ${ACLARACION_EN_FRASE}.`}
            acciones={
              <BotonExcel
                onClick={() => void exportar()}
                disabled={!data || exportando || data.meta.total === 0}
                title={exportando ? "Armando el Excel…" : undefined}
              />
            }
          >
            {!data ? (
              <p className="text-pc-text-muted">Cargando facturas…</p>
            ) : (
              <>
                <AdminTable
                  caption="Facturas vencidas de la red"
                  rows={data.data}
                  getRowKey={(f) => f.id}
                  columns={columnas}
                  ordenable={false}
                  emptyMessage="No hay facturas vencidas"
                />
                {totalPaginas > 1 && (
                  <Pagination
                    currentPage={pagina}
                    totalPages={totalPaginas}
                    totalItems={data.meta.total}
                    itemsPerPage={data.meta.page_size || VENCIDAS_POR_PAGINA}
                    onPageChange={setPagina}
                    itemName="facturas"
                  />
                )}
              </>
            )}
          </Tarjeta>
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Cobranza de hoy
// ---------------------------------------------------------------------------------------------------------------

const PARTES_CONTEO: { clave: keyof AvisosDeHoy["counts"]; singular: string; plural: string }[] = [
  { clave: "pending", singular: "pendiente", plural: "pendientes" },
  { clave: "failed", singular: "con falla", plural: "con falla" },
  { clave: "marked", singular: "avisado a mano", plural: "avisados a mano" },
  { clave: "sent", singular: "enviado", plural: "enviados" },
  { clave: "skipped", singular: "que no corresponde", plural: "que no corresponden" },
];

function textoConteos(counts: AvisosDeHoy["counts"]): string {
  const total = counts.total ?? 0;
  const partes = PARTES_CONTEO.filter((p) => (counts[p.clave] ?? 0) > 0).map((p) => {
    const n = counts[p.clave] ?? 0;
    return `${n} ${n === 1 ? p.singular : p.plural}`;
  });
  return `${total} ${total === 1 ? "aviso" : "avisos"}${partes.length > 0 ? `: ${partes.join(", ")}` : ""}`;
}

/** El nombre del aviso: la empresa y, si es otro, el dueño. */
function nombreAviso(a: AvisoCobro, clienteDe: ClienteDe): string {
  return a.companyName ?? a.clientName ?? clienteDe(a.userId, a.companyId).nombre;
}

/**
 * «Cobranza de hoy» (D5-27): la lista del día del job de recordatorios, con el estado de cada aviso, «Abrir WhatsApp» (solo
 * con teléfono) y «Marcar avisado». Dice cómo salen los correos hoy y si falta el contacto de pago en ms-auth.
 */
export function CobranzaDeHoy({ clienteDe }: { clienteDe: ClienteDe }) {
  const consulta = useAvisosDeHoy();
  const data = consulta.data;

  const columnas: ColumnaTabla<AvisoCobro>[] = [
    {
      id: "cliente",
      header: "Cliente",
      align: "left",
      cell: (a) => {
        const destino = clienteDe(a.userId, a.companyId);
        const nombre = nombreAviso(a, clienteDe);
        return (
          <span className="inline-flex min-w-0 flex-col items-start">
            <Cliente nombre={nombre} ficha={destino.ficha} />
            {a.clientName && a.clientName !== nombre && <span className="text-[11.5px] text-pc-text-muted">{a.clientName}</span>}
          </span>
        );
      },
      sortValue: (a) => nombreAviso(a, clienteDe),
    },
    { id: "plan", header: "Plan", align: "left", cell: (a) => a.plan ?? "—", sortValue: (a) => a.plan },
    { id: "pasarela", header: "Pasarela", align: "left", cell: (a) => gatewayLabel(a.gateway), sortValue: (a) => a.gateway },
    {
      id: "vence",
      header: "Vence / venció",
      align: "left",
      cell: (a) => (
        <span className="inline-flex flex-col items-start">
          <span className="tabular-nums">{diaCorto(a.cycleEnd, true)}</span>
          {a.endText && <span className="text-[11.5px] text-pc-text-muted">{a.endText}</span>}
        </span>
      ),
      sortValue: (a) => a.cycleEnd,
    },
    { id: "monto", header: "Monto", cell: (a) => (a.amount === null ? "—" : formatSolesDecimales(a.amount)), sortValue: (a) => a.amount },
    {
      id: "aviso",
      header: "Aviso",
      align: "left",
      cell: (a) => (
        <span className="inline-flex flex-col items-start">
          <span>{a.kindText ?? a.kind}</span>
          <span className="text-[11.5px] text-pc-text-muted">{textoEnvio(a.delivery)}</span>
        </span>
      ),
      sortValue: (a) => a.kindText ?? a.kind,
    },
    { id: "estado", header: "Estado", align: "left", cell: (a) => <EstadoDelAviso aviso={a} />, sortValue: (a) => a.status },
    { id: "acciones", header: "", align: "right", cell: (a) => <AccionesAviso aviso={a} nombre={nombreAviso(a, clienteDe)} /> },
  ];

  const modo = data ? textoModo(data) : null;

  return (
    <Tarjeta
      titulo="Cobranza de hoy"
      definicion="Los avisos de cobro que tocan hoy: los manuales 7 y 3 días antes del fin, el día del fin y el día después; los de Flow después de un cobro rechazado. La lista se arma todos los días a las 10:00 de Lima, aunque los correos estén apagados."
      subtitulo={data ? `${diaCorto(data.today, true)} · ${textoConteos(data.counts)}` : undefined}
    >
      {consulta.isError ? (
        <FranjaFuente nombre="la cobranza de hoy" error={consulta.error} onReintentar={() => void consulta.refetch()} reintentando={consulta.isFetching} />
      ) : !data ? (
        <p className="text-pc-text-muted">Cargando avisos…</p>
      ) : (
        <div className="space-y-2">
          {modo && <Nota tono={modo.manual ? "warn" : "neutro"}>{modo.texto}</Nota>}
          {faltaContacto(data) && <Nota tono="warn">Falta configurar el contacto de pago en ms-auth: los correos no salen hasta que esté.</Nota>}
          {data.sources.companies === "ERROR" && (
            <FranjaFuente
              nombre="las empresas"
              detalle="sin ellas no sale ningún correo y faltan nombres"
              onReintentar={() => void consulta.refetch()}
              reintentando={consulta.isFetching}
            />
          )}
          {data.sources.users === "ERROR" && (
            <FranjaFuente
              nombre="las cuentas"
              detalle="faltan nombres y teléfonos, y sin teléfono no hay WhatsApp"
              onReintentar={() => void consulta.refetch()}
              reintentando={consulta.isFetching}
            />
          )}
          <AdminTable
            caption="Cobranza de hoy"
            rows={data.data}
            getRowKey={(a) => a.id}
            columns={columnas}
            emptyMessage="Hoy no toca ningún aviso"
            pageSize={10}
            itemName="avisos"
          />
        </div>
      )}
    </Tarjeta>
  );
}

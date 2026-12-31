"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { getEnviosAdministracion, getPedidosEnvios } from "@/api/Administracion";
import { hasAdminAccess } from "@/config/permissions.config";
import { useAdminPeriod } from "@/contexts/AdminPeriodContext";
import { useAuth } from "@/contexts/AuthContext";
import type {
  DimensionEnvios,
  GrupoEnvios,
  MontoPedidosEnvios,
  PedidoEnvios,
  TarjetaEnvios,
} from "@/interfaces/IAdministracion";
import { cn } from "@/lib/utils";
import {
  AdminTable,
  Aviso,
  type ColumnaTabla,
  formatNumber,
  formatSolesDecimales,
  KpiCard,
  PanelCard,
  PanelError,
  PanelSkeleton,
  SIN_DATO,
} from "../_components/ui";
import { TablaTicketEnvios } from "./TablaTicketEnvios";

/**
 * FEAT-39 T4d (spec §6.10) — Administración › Envíos: lo que cobras de envío al cliente menos lo que te cobra el courier,
 * por pedido entregado o rechazado del periodo. Las tarjetas filtran la lista; la tabla se agrupa por canal, courier o
 * zona y cada fila también filtra la lista. Lo calcula ms-ventas con la misma regla de costo que Costos y el Panel.
 */

const POR_PAGINA = 25;
type Agrupacion = Exclude<DimensionEnvios, "region">;

const AGRUPACIONES: { id: Agrupacion; label: string; titulo: string }[] = [
  { id: "canal", label: "Canal", titulo: "Por canal de venta" },
  { id: "courier", label: "Courier", titulo: "Por courier" },
  { id: "zona", label: "Zona", titulo: "Por zona" },
];

const TITULO_TARJETA: Record<TarjetaEnvios, string> = {
  rechazados: "Rechazados",
  gratis: "Envío gratis",
  mas: "Cobraste más que el courier",
  menos: "Cobraste menos que el courier",
  agencia: "Cliente paga en agencia",
  sin_costo: "Sin costo",
  estimados: "Costo estimado",
};

const conSigno = (monto: number | null) =>
  monto === null ? SIN_DATO : `${monto > 0 ? "+" : ""}${formatSolesDecimales(monto)}`;
const tonoResultado = (monto: number | null) =>
  monto === null || monto === 0 ? "text-pc-text" : monto > 0 ? "text-pc-ok" : "text-pc-bad";
const pedidosTexto = (n: number) => `${formatNumber(n)} ${n === 1 ? "pedido" : "pedidos"}`;

export default function EnviosPage() {
  const { fromDate, toDate } = useAdminPeriod();
  const { auth } = useAuth();
  const [agrupar, setAgrupar] = useState<Agrupacion>("canal");
  const [tarjeta, setTarjeta] = useState<TarjetaEnvios | null>(null);
  const [grupo, setGrupo] = useState<{ agrupar: Agrupacion; clave: string; etiqueta: string } | null>(null);
  const [pagina, setPagina] = useState(1);

  // Otro periodo: los filtros de la lista ya no corresponden.
  useEffect(() => {
    setTarjeta(null);
    setGrupo(null);
    setPagina(1);
  }, [fromDate, toDate]);

  const resumenQuery = useQuery({
    queryKey: ["administracion", "envios", fromDate, toDate],
    queryFn: ({ signal }) => getEnviosAdministracion(fromDate, toDate, null, signal),
  });
  const filtro = useMemo(
    () => ({
      tarjeta: tarjeta ?? undefined,
      agrupar: grupo?.agrupar,
      clave: grupo?.clave,
      pagina,
      porPagina: POR_PAGINA,
    }),
    [tarjeta, grupo, pagina],
  );
  const pedidosQuery = useQuery({
    queryKey: ["administracion", "envios", "pedidos", fromDate, toDate, filtro],
    queryFn: ({ signal }) => getPedidosEnvios(fromDate, toDate, filtro, signal),
  });

  if (resumenQuery.isPending) return <PanelSkeleton label="Cargando envíos" />;
  if (resumenQuery.isError) return <PanelError error={resumenQuery.error} onRetry={() => resumenQuery.refetch()} />;
  const { resumen, grupos, ticket } = resumenQuery.data;

  const elegirTarjeta = (t: TarjetaEnvios) => {
    setTarjeta((actual) => (actual === t ? null : t));
    setPagina(1);
  };
  const elegirGrupo = (g: GrupoEnvios) => {
    setGrupo((actual) => (actual?.clave === g.clave && actual.agrupar === agrupar ? null : { agrupar, clave: g.clave, etiqueta: g.etiqueta }));
    setPagina(1);
  };
  const tarjetaProps = (t: TarjetaEnvios, m: MontoPedidosEnvios, sub: string) => ({
    value: conSigno(m.monto),
    sub: `${pedidosTexto(m.pedidos)} · ${sub}`,
    onDrill: m.pedidos > 0 ? () => elegirTarjeta(t) : undefined,
    drillLabel: tarjeta === t ? "Quitar filtro" : "Ver pedidos",
    className: tarjeta === t ? "border-pc-primary ring-1 ring-pc-primary" : undefined,
  });
  const enAgencia = resumen.clienteEnAgencia?.pedidos ? resumen.clienteEnAgencia : null;
  const sinPedidos = resumen.pedidos === 0 && resumen.sinCosto === 0;
  const agrupacion = AGRUPACIONES.find((a) => a.id === agrupar)!;

  return (
    <div className="space-y-4">
      <p className="text-xs text-pc-text-muted">
        Lo que cobras de envío al cliente menos lo que te cobra el courier, por pedido entregado o rechazado del periodo.
        {resumen.estimado.pedidos > 0 && (
          <>
            {" "}
            <button type="button" className="font-semibold text-pc-warn underline-offset-2 hover:underline" onClick={() => elegirTarjeta("estimados")}>
              {pedidosTexto(resumen.estimado.pedidos)} con costo estimado (falta liquidar)
            </button>
          </>
        )}
      </p>

      {sinPedidos ? (
        <Aviso titulo="Sin envíos en el periodo">No hay pedidos entregados ni rechazados con envío en estas fechas.</Aviso>
      ) : (
        <>
          {resumen.sinCosto > 0 && (
            <Aviso tono="warn" titulo={`${pedidosTexto(resumen.sinCosto)} sin costo de envío`}>
              No suman en los montos (cobraste {formatSolesDecimales(resumen.sinCostoCobrado)} en ellos). Carga la tarifa del courier
              en Couriers &amp; Tarifas o escribe el costo en la guía.{" "}
              <button type="button" className="font-semibold underline-offset-2 hover:underline" onClick={() => elegirTarjeta("sin_costo")}>
                Ver esos pedidos
              </button>
            </Aviso>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <KpiCard
              label="Resultado de envíos"
              destacado
              value={<span className={tonoResultado(resumen.resultado)}>{conSigno(resumen.resultado)}</span>}
              sub={`Cobraste ${formatSolesDecimales(resumen.cobrado)} · pagaste ${formatSolesDecimales(resumen.pagado)}`}
            />
            <KpiCard label="Envío gratis que asumiste" {...tarjetaProps("gratis", resumen.gratis, "resta a tu rentabilidad")} />
            <KpiCard label="Cobraste más que el courier" {...tarjetaProps("mas", resumen.cobrasteMas, "ese excedente es ganancia")} />
            <KpiCard label="Cobraste menos que el courier" {...tarjetaProps("menos", resumen.cobrasteMenos, "la diferencia la pones tú")} />
            <KpiCard label="Rechazados: flete perdido" {...tarjetaProps("rechazados", resumen.rechazados, "ida + retorno, sin cobro")} />
            {enAgencia && (
              <KpiCard
                label="Cliente paga en agencia"
                {...tarjetaProps("agencia", enAgencia, `el cliente pagó ${formatSolesDecimales(enAgencia.fleteCliente)} al courier, no es costo tuyo`)}
              />
            )}
          </div>
          <p className="text-[11px] text-pc-text-muted">Toca una tarjeta para ver esos pedidos.</p>

          <PanelCard
            titulo={agrupacion.titulo}
            acciones={
              <div role="group" aria-label="Agrupar por" className="flex gap-1">
                {AGRUPACIONES.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    aria-pressed={agrupar === a.id}
                    onClick={() => setAgrupar(a.id)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs",
                      agrupar === a.id
                        ? "border-pc-primary bg-pc-primary font-semibold text-pc-on-fill"
                        : "border-pc-border bg-pc-card text-pc-text-muted hover:text-pc-primary",
                    )}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            }
          >
            <AdminTable
              caption={`Envíos ${agrupacion.titulo.toLowerCase()}`}
              columns={columnasGrupo(agrupar, grupo?.agrupar === agrupar ? grupo.clave : null, elegirGrupo, hasAdminAccess(auth?.user?.role))}
              rows={grupos[agrupar]}
              getRowKey={(g) => g.clave}
              emptyMessage="Sin pedidos en el periodo"
            />
          </PanelCard>

          <PanelCard titulo="Ticket promedio por zona" subtitulo="Cobras: solo entregados (gratis en 0) · pagas: también los rechazados">
            <TablaTicketEnvios filas={ticket} />
          </PanelCard>
        </>
      )}

      <PanelCard
        titulo={tituloLista(tarjeta, grupo?.etiqueta ?? null)}
        acciones={
          (tarjeta || grupo) && (
            <button
              type="button"
              className="text-xs font-semibold text-pc-primary hover:underline"
              onClick={() => {
                setTarjeta(null);
                setGrupo(null);
                setPagina(1);
              }}
            >
              Quitar filtros
            </button>
          )
        }
      >
        {pedidosQuery.isPending ? (
          <PanelSkeleton variant="tabla" label="Cargando pedidos" />
        ) : pedidosQuery.isError ? (
          <PanelError error={pedidosQuery.error} onRetry={() => pedidosQuery.refetch()} />
        ) : (
          <>
            <AdminTable
              caption="Pedidos de envíos"
              columns={enAgencia ? COLUMNAS_PEDIDOS_AGENCIA : COLUMNAS_PEDIDOS}
              rows={pedidosQuery.data.pedidos}
              getRowKey={(p) => p.id}
              ordenable={false}
              emptyMessage="Sin pedidos para este filtro"
            />
            <Paginador pagina={pagina} total={pedidosQuery.data.total} porPagina={POR_PAGINA} onPagina={setPagina} />
          </>
        )}
      </PanelCard>
    </div>
  );
}

function tituloLista(tarjeta: TarjetaEnvios | null, grupo: string | null): string {
  const partes = [tarjeta ? TITULO_TARJETA[tarjeta] : null, grupo].filter(Boolean);
  return partes.length ? `Pedidos · ${partes.join(" · ")}` : "Pedidos entregados y rechazados";
}

function columnasGrupo(
  agrupar: Agrupacion,
  elegido: string | null,
  elegir: (g: GrupoEnvios) => void,
  puedeAjustar: boolean,
): ColumnaTabla<GrupoEnvios>[] {
  const columnas: ColumnaTabla<GrupoEnvios>[] = [
    {
      id: "etiqueta",
      header: AGRUPACIONES.find((a) => a.id === agrupar)!.label,
      align: "left",
      sortValue: (g) => g.etiqueta,
      cell: (g) => (
        <button
          type="button"
          aria-pressed={elegido === g.clave}
          title="Ver los pedidos de este grupo"
          onClick={() => elegir(g)}
          className={cn("text-left font-semibold hover:text-pc-primary hover:underline", elegido === g.clave && "text-pc-primary")}
        >
          {g.etiqueta}
        </button>
      ),
    },
    { id: "pedidos", header: "Pedidos", sortValue: (g) => g.pedidos, cell: (g) => formatNumber(g.pedidos) },
    { id: "gratis", header: "Con envío gratis", sortValue: (g) => g.conGratis, cell: (g) => formatNumber(g.conGratis) },
    { id: "cobrado", header: "Cobrado al cliente", sortValue: (g) => g.cobrado, cell: (g) => formatSolesDecimales(g.cobrado) },
    { id: "pagado", header: "Pagado al courier", sortValue: (g) => g.pagado, cell: (g) => formatSolesDecimales(g.pagado) },
    { id: "cobroProm", header: "Cobro prom.", sortValue: (g) => g.cobroPromedio, cell: (g) => formatSolesDecimales(g.cobroPromedio) },
    { id: "costoProm", header: "Costo prom.", sortValue: (g) => g.costoPromedio, cell: (g) => formatSolesDecimales(g.costoPromedio) },
    {
      id: "resultado",
      header: "Resultado",
      sortValue: (g) => g.resultado,
      cell: (g) => <span className={cn("font-semibold", tonoResultado(g.resultado))}>{conSigno(g.resultado)}</span>,
    },
    { id: "porPedido", header: "Por pedido", sortValue: (g) => g.porPedido, cell: (g) => conSigno(g.porPedido) },
    {
      id: "sinCosto",
      header: "Sin costo",
      sortValue: (g) => g.sinCosto,
      cell: (g) => (g.sinCosto > 0 ? <span className="text-pc-warn">{formatNumber(g.sinCosto)}</span> : "0"),
    },
  ];
  if (agrupar === "canal" && puedeAjustar)
    columnas.push({
      id: "ajustar",
      header: "",
      cell: (g) =>
        g.tiendaId ? (
          <Link
            href="/configuracion/tiendas"
            title="Configuración › Tiendas › pestaña Envíos"
            className="whitespace-nowrap text-xs font-semibold text-pc-primary hover:underline"
          >
            Ajustar tarifa del canal
          </Link>
        ) : null,
    });
  return columnas;
}

const COLUMNAS_PEDIDOS: ColumnaTabla<PedidoEnvios>[] = [
  {
    id: "pedido",
    header: "Pedido",
    align: "left",
    cell: (p) => (
      <div className="min-w-0">
        <p className="font-semibold">{p.numero}</p>
        {p.cliente && <p className="text-[11px] text-pc-text-muted">{p.cliente}</p>}
        <p className="text-[11px] text-pc-text-muted">{p.dia}</p>
      </div>
    ),
  },
  {
    id: "canal",
    header: "Canal",
    align: "left",
    cell: (p) => (
      <div className="min-w-0">
        <p>{p.canal}</p>
        {p.regla && <p className="text-[11px] text-pc-text-muted">{p.regla}</p>}
      </div>
    ),
  },
  {
    id: "courier",
    header: "Courier · destino",
    align: "left",
    cell: (p) => (
      <div className="min-w-0">
        <p>{p.courier}</p>
        {p.destino && <p className="text-[11px] text-pc-text-muted">{p.destino}</p>}
      </div>
    ),
  },
  {
    id: "cobrado",
    header: "Cobrado al cliente",
    cell: (p) => (p.rechazado ? "Rechazado" : p.enAgencia ? "Paga en agencia" : p.gratis ? "Gratis" : formatSolesDecimales(p.cobrado)),
  },
  {
    id: "pagado",
    header: "Pagado al courier",
    cell: (p) =>
      p.pagado === null ? (
        <span className="text-pc-warn">Sin costo</span>
      ) : (
        <div>
          <p>{formatSolesDecimales(p.pagado)}</p>
          <p className={cn("text-[11px]", p.estimado ? "text-pc-warn" : "text-pc-text-muted")}>{p.estimado ? "estimado" : "real"}</p>
        </div>
      ),
  },
  {
    id: "resultado",
    header: "Resultado",
    cell: (p) => <span className={cn("font-semibold", tonoResultado(p.resultado))}>{conSigno(p.resultado)}</span>,
  },
];

/** FEAT-43 T2: «Pagó el cliente» solo aparece si hubo envíos pagados en agencia; es informativo, no entra en el resultado. */
const COLUMNAS_PEDIDOS_AGENCIA: ColumnaTabla<PedidoEnvios>[] = COLUMNAS_PEDIDOS.flatMap((columna) =>
  columna.id === "resultado"
    ? [
        {
          id: "pagoCliente",
          header: "Pagó el cliente",
          cell: (p: PedidoEnvios) => (p.enAgencia && p.pagoCliente != null ? formatSolesDecimales(p.pagoCliente) : SIN_DATO),
        },
        columna,
      ]
    : [columna],
);

function Paginador({ pagina, total, porPagina, onPagina }: { pagina: number; total: number; porPagina: number; onPagina: (p: number) => void }) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  if (total <= porPagina) return null;
  const desde = (pagina - 1) * porPagina + 1;
  const hasta = Math.min(total, pagina * porPagina);
  return (
    <nav aria-label="Páginas de pedidos" className="mt-3 flex items-center justify-between gap-2 text-xs text-pc-text-muted">
      <span>
        Mostrando {formatNumber(desde)} - {formatNumber(hasta)} de {formatNumber(total)} pedidos
      </span>
      <span className="flex gap-1">
        <button type="button" disabled={pagina <= 1} onClick={() => onPagina(pagina - 1)} className="rounded border border-pc-border px-2 py-1 disabled:opacity-40">
          Anterior
        </button>
        <button type="button" disabled={pagina >= paginas} onClick={() => onPagina(pagina + 1)} className="rounded border border-pc-border px-2 py-1 disabled:opacity-40">
          Siguiente
        </button>
      </span>
    </nav>
  );
}

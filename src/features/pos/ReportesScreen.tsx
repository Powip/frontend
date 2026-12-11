"use client";

import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Barra, Kpi, Seccion, SubTabs } from "@/features/equipo/EquipoUi";
import { type PosAcceso, type PosRango, type PosVenta, posApi } from "@/services/posService";
import { HistorialCajas } from "./HistorialCajas";
import {
  exportarCsv,
  exportarExcel,
  FiltroRango,
  inputCls,
  POS_KEYS,
  PosFrame,
  Tabla,
  useRango,
} from "./PosUi";
import { COMPROBANTES, fechaHora, metodoLabel, soles, soloFecha, soloHora } from "./posCalc";
import { TicketDialog } from "./vender/VentaModales";

export const metodosDe = (v: PosVenta) =>
  v.esCredito && !v.pagos.length
    ? "Crédito"
    : [...new Set(v.pagos.map((p) => metodoLabel(p.metodo)))].join(" + ") || "—";

export function EstadoVenta({ v }: { v: PosVenta }) {
  if (v.estado === "ANULADA") return <Badge variant="error">Anulada</Badge>;
  if (v.esCredito) return <Badge variant="warning">Crédito</Badge>;
  return <Badge variant="success">Emitida</Badge>;
}

/** Selector de punto de venta de los reportes. */
export function FiltroPuntoVenta({
  valor,
  onValor,
}: {
  valor: string;
  onValor: (id: string) => void;
}) {
  const puntos = useQuery({
    queryKey: POS_KEYS.puntosVenta,
    queryFn: posApi.puntosVenta,
    staleTime: 60_000,
  });
  return (
    <select
      aria-label="Punto de venta"
      value={valor}
      onChange={(e) => onValor(e.target.value)}
      className={`${inputCls} w-auto`}
    >
      <option value="">Todos los puntos de venta</option>
      {(puntos.data ?? []).map((p) => (
        <option key={p.id} value={p.id}>
          {p.nombre}
        </option>
      ))}
    </select>
  );
}

/** Tabla de ventas con detalle al hacer clic (ticket, reenvío y anulación). */
export function TablaVentas({ rango, nombre }: { rango: PosRango; nombre: string }) {
  const ventas = useQuery({
    queryKey: POS_KEYS.ventas(rango),
    queryFn: () => posApi.ventas(rango),
  });
  const [detalle, setDetalle] = useState<PosVenta | null>(null);
  const filas = ventas.data ?? [];
  const paraExportar = () =>
    filas.map((v) => ({
      Orden: v.numero,
      Comprobante: `${COMPROBANTES[v.comprobanteTipo]} ${v.comprobanteSerie}-${v.comprobanteNumero}`,
      Fecha: soloFecha(v.creadaEn),
      Hora: soloHora(v.creadaEn),
      "Punto de venta": v.puntoVentaNombre ?? "",
      Vendedor: v.vendedorNombre,
      Cliente: v.cliente?.nombre ?? "Mostrador",
      Total: v.total,
      Método: metodosDe(v),
      Estado: v.estado === "ANULADA" ? "Anulada" : v.esCredito ? "Crédito" : "Emitida",
    }));
  return (
    <Seccion
      titulo="Detalle de ventas"
      extra={
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => exportarExcel(paraExportar(), nombre)}>
            <Download className="h-4 w-4" /> Excel
          </Button>
          <Button size="sm" variant="outline" onClick={() => exportarCsv(paraExportar(), nombre)}>
            <Download className="h-4 w-4" /> CSV
          </Button>
        </div>
      }
    >
      {ventas.isLoading ? (
        <p className="py-4 text-sm text-muted-foreground">Cargando…</p>
      ) : (
        <Tabla
          minimo={860}
          filas={filas}
          clave={(v) => v.id}
          onFila={setDetalle}
          vacio="Sin ventas en este rango."
          columnas={[
            { titulo: "Orden", celda: (v) => <b data-testid="pos-fila-venta">{v.numero}</b> },
            { titulo: "Fecha", celda: (v) => soloFecha(v.creadaEn) },
            { titulo: "Hora", celda: (v) => soloHora(v.creadaEn) },
            { titulo: "Punto de venta", celda: (v) => v.puntoVentaNombre ?? "—" },
            { titulo: "Vendedor", celda: (v) => v.vendedorNombre },
            { titulo: "Total", celda: (v) => soles(v.total), derecha: true },
            { titulo: "Método", celda: metodosDe },
            { titulo: "Estado", celda: (v) => <EstadoVenta v={v} /> },
          ]}
        />
      )}
      <TicketDialog venta={detalle} onClose={() => setDetalle(null)} />
    </Seccion>
  );
}

function MisVentas() {
  const f = useRango("hoy");
  const rango = useMemo(() => ({ ...f.rango, mias: "1" as const }), [f.rango]);
  const reporte = useQuery({
    queryKey: POS_KEYS.reporte(rango),
    queryFn: () => posApi.reporte(rango),
  });
  const k = reporte.data?.kpis;
  const top = reporte.data?.topProductos[0];
  return (
    <div className="space-y-4">
      <FiltroRango f={f} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Total vendido" valor={k ? soles(k.total) : "…"} tono="brand" />
        <Kpi
          label="N.º de ventas"
          valor={k ? String(k.ventas) : "…"}
          detalle={k?.anuladas ? `${k.anuladas} anulada(s)` : undefined}
        />
        <Kpi label="Ticket promedio" valor={k ? soles(k.ticketPromedio) : "…"} />
        <Kpi
          label="Producto más vendido"
          valor={top?.nombre ?? "—"}
          detalle={top ? `${top.cantidad} und.` : undefined}
        />
      </div>
      <TablaVentas rango={rango} nombre="mis-ventas-pos" />
    </div>
  );
}

function Resumen() {
  const f = useRango("hoy");
  const [pv, setPv] = useState("");
  const rango = useMemo(() => ({ ...f.rango, ...(pv ? { puntoVentaId: pv } : {}) }), [f.rango, pv]);
  const reporte = useQuery({
    queryKey: POS_KEYS.reporte(rango),
    queryFn: () => posApi.reporte(rango),
  });
  const r = reporte.data;
  const k = r?.kpis;
  const maxPv = Math.max(1, ...(r?.porPuntoVenta ?? []).map((p) => p.total));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <FiltroRango f={f} />
        <FiltroPuntoVenta valor={pv} onValor={setPv} />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Total vendido"
          valor={k ? soles(k.total) : "…"}
          tono="brand"
          detalle={k ? `IGV ${soles(k.igv)}` : undefined}
        />
        <Kpi
          label="N.º de ventas"
          valor={k ? String(k.ventas) : "…"}
          detalle={k?.anuladas ? `${k.anuladas} anulada(s)` : undefined}
        />
        <Kpi label="Ticket promedio" valor={k ? soles(k.ticketPromedio) : "…"} />
        <Kpi
          label="Al crédito"
          valor={k ? soles(k.credito) : "…"}
          tono={k?.credito ? "warn" : "default"}
        />
        <Kpi label="Descuentos" valor={k ? soles(k.descuentos) : "…"} />
        <Kpi
          label="Devoluciones"
          valor={k ? String(k.devoluciones) : "…"}
          detalle={k ? soles(k.montoDevuelto) : undefined}
        />
        <Kpi label="Propinas" valor={k ? soles(k.propinas) : "…"} />
        <Kpi
          label="Ventas sin stock"
          valor={k ? String(k.sinStock) : "…"}
          tono={k?.sinStock ? "warn" : "default"}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Seccion titulo="Por vendedor">
          <Tabla
            minimo={320}
            filas={r?.porCajero ?? []}
            clave={(c) => c.id}
            columnas={[
              { titulo: "Vendedor", celda: (c) => c.nombre },
              { titulo: "Ventas", celda: (c) => c.ventas, derecha: true },
              { titulo: "Total", celda: (c) => soles(c.total), derecha: true },
            ]}
          />
        </Seccion>
        <Seccion titulo="Por punto de venta">
          <Tabla
            minimo={320}
            filas={r?.porPuntoVenta ?? []}
            clave={(p) => p.id}
            columnas={[
              { titulo: "Punto de venta", celda: (p) => p.nombre },
              { titulo: "Ventas", celda: (p) => p.ventas, derecha: true },
              { titulo: "Total", celda: (p) => soles(p.total), derecha: true },
              {
                titulo: "Peso",
                celda: (p) => <Barra pct={(p.total / maxPv) * 100} className="w-24" />,
              },
            ]}
          />
        </Seccion>
        <Seccion titulo="Por método de pago">
          <Tabla
            minimo={320}
            filas={r?.porMetodo ?? []}
            clave={(m) => m.metodo}
            columnas={[
              { titulo: "Método", celda: (m) => metodoLabel(m.metodo) },
              { titulo: "Operaciones", celda: (m) => m.n, derecha: true },
              { titulo: "Monto", celda: (m) => soles(m.monto), derecha: true },
            ]}
          />
        </Seccion>
        <Seccion titulo="Por comprobante">
          <Tabla
            minimo={320}
            filas={r?.porComprobante ?? []}
            clave={(c) => c.tipo}
            columnas={[
              {
                titulo: "Comprobante",
                celda: (c) => COMPROBANTES[c.tipo as keyof typeof COMPROBANTES] ?? c.tipo,
              },
              { titulo: "Ventas", celda: (c) => c.ventas, derecha: true },
              { titulo: "Total", celda: (c) => soles(c.total), derecha: true },
            ]}
          />
        </Seccion>
      </div>
      <TablaVentas rango={rango} nombre="resumen-ventas-pos" />
    </div>
  );
}

function Reportes({ acceso }: { acceso: PosAcceso }) {
  const [tab, setTab] = useState<"mias" | "resumen">(acceso.esAdmin ? "resumen" : "mias");
  if (!acceso.esAdmin) return <MisVentas />;
  return (
    <>
      <SubTabs
        value={tab}
        onChange={setTab}
        items={[
          { id: "resumen", label: "Resumen de ventas" },
          { id: "mias", label: "Mis ventas" },
        ]}
      />
      {tab === "resumen" ? <Resumen /> : <MisVentas />}
    </>
  );
}

export function ReportesScreen() {
  return (
    <PosFrame
      titulo="Reportes del POS"
      descripcion="Ventas de mostrador por rango, vendedor y punto de venta. Haz clic en una fila para ver el detalle."
    >
      {(acceso) => <Reportes acceso={acceso} />}
    </PosFrame>
  );
}

export function CajasScreen() {
  const actual = useQuery({ queryKey: POS_KEYS.cajaActual, queryFn: posApi.cajaActual });
  const caja = actual.data?.caja;
  return (
    <PosFrame
      titulo="Cajas y arqueo"
      descripcion="Aperturas, cierres y diferencias de cada sesión de caja. Haz clic en una fila para ver su arqueo."
    >
      <p
        data-testid="pos-estado-caja"
        className="rounded-lg border bg-card p-3 text-sm text-foreground"
      >
        {caja ? (
          <>
            Tienes una caja <b>abierta</b> en {actual.data?.puntoVenta?.nombre} desde{" "}
            {fechaHora(caja.abiertaEn)}. Se cierra desde «Vender».
          </>
        ) : (
          "No tienes una caja abierta. Ábrela desde «Vender»."
        )}
      </p>
      <HistorialCajas />
    </PosFrame>
  );
}

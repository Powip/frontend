"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Barra, Kpi, Seccion, Vacio } from "@/features/equipo/EquipoUi";
import { posApi } from "@/services/posService";
import { FiltroRango, POS_KEYS, PosFrame, useRango } from "./PosUi";
import { metodoLabel, r2, rangoAnterior, soles, variacionPct } from "./posCalc";
import { FiltroPuntoVenta } from "./ReportesScreen";
import { useCatalogo } from "./vender/carrito";

interface Fila {
  nombre: string;
  total: number;
  detalle?: string;
}

function Barras({ titulo, filas }: { titulo: string; filas: Fila[] }) {
  const max = Math.max(1, ...filas.map((f) => f.total));
  return (
    <Seccion titulo={titulo}>
      {filas.length === 0 ? (
        <Vacio texto="Sin ventas en este rango." />
      ) : (
        <ul className="space-y-3">
          {filas.map((f) => (
            <li key={f.nombre} className="space-y-1 text-sm">
              <div className="flex justify-between gap-2">
                <span className="min-w-0 truncate text-foreground">{f.nombre}</span>
                <span className="shrink-0 font-semibold text-foreground">
                  {soles(f.total)}
                  {f.detalle && (
                    <span className="ml-1 font-normal text-muted-foreground">· {f.detalle}</span>
                  )}
                </span>
              </div>
              <Barra pct={(f.total / max) * 100} />
            </li>
          ))}
        </ul>
      )}
    </Seccion>
  );
}

const agrupar = (pares: Array<[string, number]>): Fila[] => {
  const mapa = new Map<string, number>();
  for (const [k, v] of pares) mapa.set(k, r2((mapa.get(k) ?? 0) + v));
  return [...mapa].map(([nombre, total]) => ({ nombre, total })).sort((a, b) => b.total - a.total);
};

function Dashboard() {
  const f = useRango("7d");
  const [pv, setPv] = useState("");
  const rango = useMemo(() => ({ ...f.rango, ...(pv ? { puntoVentaId: pv } : {}) }), [f.rango, pv]);
  const reporte = useQuery({
    queryKey: POS_KEYS.reporte(rango),
    queryFn: () => posApi.reporte(rango),
  });
  const ventas = useQuery({
    queryKey: POS_KEYS.ventas(rango),
    queryFn: () => posApi.ventas(rango),
  });
  const antes = useMemo(() => {
    const a = rangoAnterior(f.rango);
    return a && { ...a, ...(pv ? { puntoVentaId: pv } : {}) };
  }, [f.rango, pv]);
  const anterior = useQuery({
    queryKey: POS_KEYS.reporte(antes ?? {}),
    queryFn: () => posApi.reporte(antes ?? {}),
    enabled: !!antes,
  });
  const catalogo = useCatalogo(null, true);
  const r = reporte.data;
  const k = r?.kpis;
  const variacion = k && anterior.data ? variacionPct(k.total, anterior.data.kpis.total) : null;

  // La categoría sale del catálogo de Powip: el reporte del servidor no la guarda por venta.
  const { categorias, propinas } = useMemo(() => {
    const categoriaDe = new Map(
      catalogo.filas.map((i) => [i.variantId, i.category || "Sin categoría"]),
    );
    const emitidas = (ventas.data ?? []).filter((v) => v.estado !== "ANULADA");
    return {
      categorias: agrupar(
        emitidas.flatMap((v) =>
          v.items.map((i): [string, number] => [
            i.tipo === "DESPACHO"
              ? "Combustible"
              : (i.variantId && categoriaDe.get(i.variantId)) || "Sin categoría",
            i.tipo === "REGALO" ? 0 : i.precio * i.cantidad,
          ]),
        ),
      ).filter((c) => c.total > 0),
      propinas: agrupar(
        emitidas
          .filter((v) => v.propinaMonto > 0)
          .map((v): [string, number] => [v.vendedorNombre, v.propinaMonto]),
      ),
    };
  }, [ventas.data, catalogo.filas]);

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
          detalle={
            variacion !== null && (
              <span
                data-testid="pos-dashboard-variacion"
                className={
                  variacion < 0
                    ? "text-red-700 dark:text-red-300"
                    : "text-green-700 dark:text-green-300"
                }
              >
                {variacion < 0 ? "▼" : "▲"} {Math.abs(variacion)}% vs periodo anterior
              </span>
            )
          }
        />
        <Kpi label="N.º de ventas" valor={k ? String(k.ventas) : "…"} />
        <Kpi label="Ticket promedio" valor={k ? soles(k.ticketPromedio) : "…"} />
        <Kpi
          label="Categoría líder"
          valor={categorias[0]?.nombre ?? "—"}
          detalle={categorias[0] ? soles(categorias[0].total) : undefined}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Barras
          titulo="Ventas por tienda (punto de venta)"
          filas={(r?.porPuntoVenta ?? []).map((p) => ({
            nombre: p.nombre,
            total: p.total,
            detalle: `${p.ventas} venta(s)`,
          }))}
        />
        <Barras titulo="Ventas por categoría" filas={categorias} />
        <Barras
          titulo="Ventas por colaborador"
          filas={(r?.porCajero ?? []).map((c) => ({
            nombre: c.nombre,
            total: c.total,
            detalle: `${c.ventas} venta(s)`,
          }))}
        />
        <Barras
          titulo="Productos más vendidos"
          filas={(r?.topProductos ?? [])
            .slice(0, 8)
            .map((p) => ({ nombre: p.nombre, total: p.total, detalle: `${p.cantidad} und.` }))}
        />
        <Barras
          titulo="Ventas por método de pago"
          filas={(r?.porMetodo ?? []).map((m) => ({
            nombre: metodoLabel(m.metodo),
            total: m.monto,
            detalle: `${m.n} op.`,
          }))}
        />
        <Barras
          titulo="Ventas por día"
          filas={(r?.porDia ?? []).map((d) => ({
            nombre: d.dia,
            total: d.total,
            detalle: `${d.ventas} venta(s)`,
          }))}
        />
        <Barras
          titulo="Ventas por hora"
          filas={(r?.porHora ?? []).map((h) => ({
            nombre: `${String(h.hora).padStart(2, "0")}:00`,
            total: h.total,
            detalle: `${h.ventas} venta(s)`,
          }))}
        />
        <Barras
          titulo={`Propinas por colaborador${k ? ` · ${soles(k.propinas)}` : ""}`}
          filas={propinas}
        />
      </div>
    </div>
  );
}

export function DashboardScreen() {
  return (
    <PosFrame
      titulo="Dashboard del POS"
      descripcion="Cómo vende cada tienda, categoría y colaborador en el mostrador."
      soloAdmin
    >
      <Dashboard />
    </PosFrame>
  );
}

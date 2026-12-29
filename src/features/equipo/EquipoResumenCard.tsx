"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { ReactNode } from "react";
import { PanelCard } from "@/components/panel-control/PanelCard";
import { cn } from "@/lib/utils";
import { getDashboardEquipo } from "@/services/equipoCompService";
import { soles } from "./comp/compFormat";
import { useCompRol, useEquipoAcceso } from "./EquipoUi";
import { formatPeriodo } from "./equipoFormat";

const AREA_LABEL: Record<string, string> = {
  ventas: "Ventas",
  marketing: "Marketing",
  operaciones: "Operaciones",
  courier: "Courier",
};

const pct = (v: number | null | undefined) => (v == null ? "—" : `${v.toFixed(1)}%`);

/**
 * Bloque «Equipo» de Mi negocio hoy (mockup v7 › Dashboard). Solo lo ve quien aprueba comisiones (dueño o
 * aprobador marcado en Reglas generales) y solo si el módulo Equipo está abierto para la empresa.
 */
export function EquipoResumenCard() {
  const acceso = useEquipoAcceso();
  const rol = useCompRol(!!acceso.data);
  const puede = !!acceso.data && (rol.data?.esAdmin || rol.data?.esAprobador);
  const q = useQuery({
    queryKey: ["equipo", "comp", "dashboard"],
    queryFn: getDashboardEquipo,
    enabled: !!puede,
    retry: false,
    staleTime: 60_000,
  });
  const d = q.data;
  if (!puede || !d?.visible) return null;

  const semaforo =
    d.costoEquipo.semaforo === "verde"
      ? "text-pc-ok"
      : d.costoEquipo.semaforo === "ambar"
        ? "text-pc-warn"
        : d.costoEquipo.semaforo === "rojo"
          ? "text-pc-bad"
          : "text-pc-text";

  return (
    <PanelCard
      titulo="Equipo"
      subtitulo={`${formatPeriodo(d.periodo)} al día ${d.dia} · mismo motor y misma provisión que Administración`}
      acciones={
        <Link
          href="/equipo/cuotas"
          className="rounded text-xs font-semibold text-pc-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary"
        >
          Ver →
        </Link>
      }
    >
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <Tile
          label="Comisiones del mes"
          valor={<span className="text-pc-warn">{soles(d.comisiones.aHoy)}</span>}
          detalle={`${d.comisiones.pctVentas == null ? "—" : `${d.comisiones.pctVentas.toFixed(1)}%`} de las ventas · al cierre ${soles(d.comisiones.proyectado)}`}
        />
        <Tile
          label="Costo del equipo por pedido entregado"
          valor={
            <span className={semaforo}>
              {d.costoEquipo.porPedido == null ? "—" : soles(d.costoEquipo.porPedido)}
            </span>
          }
          detalle="igual que el semáforo de Resultados"
        />
        <Tile
          label="Pendientes"
          valor={String(d.pendientes.n)}
          detalle={
            d.pendientes.n
              ? `liquidaciones de ${formatPeriodo(d.pendientes.periodo).toLowerCase()} por aprobar${d.pendientes.plazo ? ` · plazo día ${d.pendientes.plazo}` : ""}`
              : `${formatPeriodo(d.pendientes.periodo)} aprobado`
          }
        />
      </div>
      <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-4">
        <Caja titulo="En riesgo" sub="No llegan a ningún tramo al ritmo actual">
          {d.enRiesgo.length ? (
            d.enRiesgo.map((x) => (
              <Linea key={x.userId} t={x.userName} v={pct(x.proyCumpl)} tono="text-pc-bad" />
            ))
          ) : (
            <Nadie texto="Nadie" />
          )}
          {d.cerca.length > 0 && (
            <>
              <p className="mt-2 text-[11px] text-pc-text-muted">Cerca del siguiente tramo</p>
              {d.cerca.map((x) => (
                <Linea
                  key={x.userId}
                  t={x.userName}
                  v={`${pct(x.proyCumpl)}${x.siguiente ? ` → ${x.siguiente.min}%` : ""}`}
                />
              ))}
            </>
          )}
        </Caja>
        <Caja titulo="Condiciones por activarse">
          {d.condiciones.length ? (
            d.condiciones.map((x, i) => (
              <Linea
                // biome-ignore lint/suspicious/noArrayIndexKey: una persona puede tener varias condiciones
                key={`${x.userId}-${i}`}
                t={x.userName}
                v={x.texto}
                tono="text-pc-warn"
              />
            ))
          ) : (
            <Nadie texto="Ninguna" />
          )}
        </Caja>
        <Caja titulo="Compromisos de feedback">
          {d.compromisos.length ? (
            d.compromisos.map((x) => (
              <Linea
                key={x.id}
                t={`${x.userName.split(" ")[0]}: ${x.compromiso ?? ""}`}
                v={x.vencido ? "vencido" : (x.vence?.slice(0, 10) ?? "")}
                tono={x.vencido ? "text-pc-bad" : "text-pc-text-muted"}
              />
            ))
          ) : (
            <Nadie texto="Sin compromisos pendientes" />
          )}
        </Caja>
        <Caja titulo="Top del mes (solo %)">
          {d.top.length ? (
            d.top.map((x) => (
              <Linea
                key={`${x.area}-${x.userId}`}
                t={`${AREA_LABEL[x.area] ?? x.area} · ${x.userName.split(" ")[0]}`}
                v={<b>{pct(x.cumpl)}</b>}
              />
            ))
          ) : (
            <Nadie texto="Aún sin datos" />
          )}
        </Caja>
      </div>
    </PanelCard>
  );
}

function Tile({ label, valor, detalle }: { label: string; valor: ReactNode; detalle: string }) {
  return (
    <div className="rounded-lg border border-pc-border bg-pc-surface-muted px-3 py-2.5">
      <p className="text-[11px] text-pc-text-muted">{label}</p>
      <p className="text-xl font-semibold text-pc-text">{valor}</p>
      <p className="text-[11px] text-pc-text-muted">{detalle}</p>
    </div>
  );
}

function Caja({ titulo, sub, children }: { titulo: string; sub?: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-pc-border px-3 py-2.5">
      <p className="text-xs font-semibold text-pc-text">{titulo}</p>
      {sub && <p className="mb-1 text-[11px] text-pc-text-muted">{sub}</p>}
      <div className="mt-1 flex flex-col gap-1">{children}</div>
    </div>
  );
}

function Linea({ t, v, tono }: { t: ReactNode; v: ReactNode; tono?: string }) {
  return (
    <div className="flex items-start justify-between gap-2 text-xs text-pc-text">
      <span className="min-w-0">{t}</span>
      <span className={cn("shrink-0 whitespace-nowrap", tono)}>{v}</span>
    </div>
  );
}

function Nadie({ texto }: { texto: string }) {
  return <p className="text-xs text-pc-text-muted">{texto}</p>;
}

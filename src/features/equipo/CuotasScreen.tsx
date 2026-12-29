"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowDown, ArrowUp, Check, Download, Loader2 } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { exportarPlanilla } from "@/services/equipoCompService";
import type {
  ComisionFila,
  EquipoArea,
  EquipoResumen,
  MiembroResumen,
} from "@/services/equipoService";
import { aprobarComisiones, getEquipoResumen } from "@/services/equipoService";
import { CompLiquidacion } from "./comp/CompLiquidacion";
import { CompSeguimiento } from "./comp/CompSeguimiento";
import {
  Avatar,
  Barra,
  EQUIPO_KEYS,
  EquipoFrame,
  EstadoBadge,
  errorTexto,
  Kpi,
  Pastilla,
  PeriodoSelect,
  Posicion,
  periodoActual,
  Seccion,
  Sparkline,
  SubTabs,
  useNombres,
  Vacio,
} from "./EquipoUi";
import {
  AREA_LABEL,
  comparaHoyAyer,
  descargarCsv,
  formatMetrica,
  formatPct,
  formatPeriodo,
  formatSoles,
  METRICA_CORTA,
  resumenACsv,
} from "./equipoFormat";

type Tab = "resumen" | "area" | "comisiones" | "seguimiento";
type FiltroArea = "todos" | EquipoArea;

export function CuotasScreen() {
  return (
    <EquipoFrame
      titulo="Cuotas y comisiones"
      descripcion="Metas del mes, ritmo de cada colaborador y comisiones por aprobar."
      soloAdmin
      permiteAprobador
    >
      {({ esAdmin }) => <Cuotas esAdmin={esAdmin} />}
    </EquipoFrame>
  );
}

/** El aprobador ve solo Comisiones y Seguimiento del año (el resumen de cuotas es del administrador). */
function Cuotas({ esAdmin }: { esAdmin: boolean }) {
  const [periodo, setPeriodo] = useState(periodoActual);
  const [tabElegida, setTab] = useState<Tab>(esAdmin ? "resumen" : "comisiones");
  const tab: Tab =
    !esAdmin && (tabElegida === "resumen" || tabElegida === "area") ? "comisiones" : tabElegida;
  const resumen = useQuery({
    queryKey: EQUIPO_KEYS.resumen(periodo),
    queryFn: () => getEquipoResumen(periodo),
    enabled: esAdmin,
  });
  const planilla = useMutation({
    mutationFn: () => exportarPlanilla(periodo),
    onError: (e) => toast.error(errorTexto(e, "No se pudo exportar la planilla.")),
  });
  const nombre = useNombres();

  const exportar = () => {
    if (!resumen.data) return;
    const miembros = resumen.data.miembros.map((m) => ({
      ...m,
      nombre: nombre(m.userId, m.nombre),
    }));
    descargarCsv(`equipo-${periodo}.csv`, resumenACsv(miembros, periodo));
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SubTabs
          value={tab}
          onChange={setTab}
          items={[
            ...(esAdmin
              ? [
                  { id: "resumen" as const, label: "Resumen del equipo" },
                  { id: "area" as const, label: "Por área" },
                ]
              : []),
            { id: "comisiones", label: "Comisiones" },
            { id: "seguimiento", label: "Seguimiento del año" },
          ]}
        />
        {tab !== "seguimiento" && (
          <div className="flex flex-wrap items-center gap-2">
            <PeriodoSelect value={periodo} onChange={setPeriodo} />
            {esAdmin && (tab === "resumen" || tab === "area") && (
              <Button variant="outline" size="sm" onClick={exportar} disabled={!resumen.data}>
                <Download /> Exportar resumen
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => planilla.mutate()}
              disabled={planilla.isPending}
            >
              {planilla.isPending ? <Loader2 className="animate-spin" /> : <Download />} Exportar
              planilla
            </Button>
          </div>
        )}
      </div>
      {resumen.isLoading && (tab === "resumen" || tab === "area") && (
        <Skeleton className="h-64 w-full rounded-xl" />
      )}
      {resumen.isError && (tab === "resumen" || tab === "area") && (
        <Vacio texto={errorTexto(resumen.error, "No se pudo cargar el resumen del equipo.")} />
      )}
      {resumen.data && tab === "resumen" && <ResumenTab data={resumen.data} nombre={nombre} />}
      {resumen.data && tab === "area" && <PorAreaTab data={resumen.data} nombre={nombre} />}
      {tab === "comisiones" && (
        // Comisiones v2: si nadie tiene esquema nuevo, se mantiene la tabla anterior.
        <CompLiquidacion
          periodo={periodo}
          sinEsquema={resumen.data && <ComisionesTab data={resumen.data} nombre={nombre} />}
        />
      )}
      {tab === "seguimiento" && <CompSeguimiento />}
    </>
  );
}

type Nombre = (userId: string, porDefecto: string) => string;

function ResumenTab({ data, nombre }: { data: EquipoResumen; nombre: Nombre }) {
  const [area, setArea] = useState<FiltroArea>("todos");
  const [asc, setAsc] = useState(false);
  const enRiesgo = data.miembros.filter((m) => m.estado === "en_riesgo");
  const completadas = data.miembros.filter((m) => m.estado === "completada");
  const lista = useMemo(() => {
    const base = area === "todos" ? data.miembros : data.miembros.filter((m) => m.area === area);
    return [...base].sort((a, b) => ((a.avance ?? -1) - (b.avance ?? -1)) * (asc ? 1 : -1));
  }, [data.miembros, area, asc]);

  return (
    <div className="space-y-4">
      {enRiesgo.length > 0 && (
        <div className="flex gap-3 rounded-xl border border-yellow-300 bg-yellow-50 p-4 text-yellow-900 dark:border-yellow-700 dark:bg-yellow-950/40 dark:text-yellow-100">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex-1">
            <p className="text-sm font-bold">
              {enRiesgo.length === 1
                ? "1 colaborador no va a llegar"
                : `${enRiesgo.length} colaboradores no van a llegar`}{" "}
              a su meta de {formatPeriodo(data.periodo)}
            </p>
            <p className="mt-0.5 text-xs">
              {enRiesgo.map((m) => nombre(m.userId, m.nombre)).join(" · ")} — no llegan al ritmo
              actual.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button asChild size="sm" variant="outline">
                <Link href="/equipo/notas">Enviar nota al equipo</Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href="/equipo/configuracion">Ajustar metas</Link>
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi
          label="Con meta"
          valor={`${data.kpis.conMeta} / ${data.kpis.miembros}`}
          detalle="Activos este período"
        />
        <Kpi
          label="Completadas"
          valor={data.kpis.completadas}
          tono="ok"
          detalle={
            completadas.length
              ? completadas.map((m) => nombre(m.userId, m.nombre).split(" ")[0]).join(" · ")
              : "Aún ninguna"
          }
        />
        <Kpi
          label="Prom. equipo"
          valor={formatPct(data.kpis.promedio)}
          tono="brand"
          detalle="Avance promedio con meta"
        />
        <Kpi
          label="En riesgo"
          valor={data.kpis.enRiesgo}
          tono="bad"
          detalle="No llegan al ritmo actual"
        />
        <Kpi
          label="Comisiones"
          valor={formatSoles(data.kpis.comisiones)}
          tono="warn"
          detalle={`${data.comisionesPendientes.length} por aprobar`}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Seccion
          titulo="Progreso · proyección · tendencia"
          extra={
            <div className="flex flex-wrap gap-1.5">
              {(["todos", "ventas", "call", "operaciones"] as const).map((a) => (
                <Pastilla key={a} activa={area === a} onClick={() => setArea(a)}>
                  {a === "todos" ? "Todos" : a === "operaciones" ? "Ops" : AREA_LABEL[a]}
                </Pastilla>
              ))}
              <Pastilla activa={false} onClick={() => setAsc((v) => !v)}>
                % mes{" "}
                {asc ? (
                  <ArrowUp className="inline h-3 w-3" />
                ) : (
                  <ArrowDown className="inline h-3 w-3" />
                )}
              </Pastilla>
            </div>
          }
        >
          {lista.length === 0 ? (
            <Vacio texto="No hay colaboradores con actividad o configuración en este período." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="py-2 font-semibold">Colaborador</th>
                    <th className="py-2 font-semibold">Progreso mes</th>
                    <th className="py-2 font-semibold">Hoy / vs ayer</th>
                    <th className="py-2 font-semibold">Esta semana</th>
                    <th className="py-2 font-semibold">Proyección</th>
                    <th className="py-2 font-semibold">7 días</th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((m) => (
                    <FilaMiembro key={m.userId} m={m} nombre={nombre(m.userId, m.nombre)} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Seccion>

        <div className="space-y-4">
          <Seccion
            titulo="Alertas inteligentes"
            extra={
              data.alertas.some((a) => a.tipo === "riesgo") ? (
                <Badge variant="error">
                  {data.alertas.filter((a) => a.tipo === "riesgo").length} urgentes
                </Badge>
              ) : null
            }
          >
            {data.alertas.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin alertas en este período.</p>
            ) : (
              <ul className="divide-y">
                {data.alertas.map((a) => (
                  <li key={a.texto} className="flex gap-2 py-2 text-xs">
                    <span
                      className={cn(
                        "mt-1 h-2 w-2 shrink-0 rounded-full",
                        a.tipo === "riesgo"
                          ? "bg-red-500"
                          : a.tipo === "exito"
                            ? "bg-green-600"
                            : "bg-primary",
                      )}
                    />
                    <span className="font-medium text-foreground">{a.texto}</span>
                  </li>
                ))}
              </ul>
            )}
          </Seccion>
          <ComisionesPendientes data={data} nombre={nombre} />
        </div>
      </div>
    </div>
  );
}

function FilaMiembro({ m, nombre }: { m: MiembroResumen; nombre: string }) {
  const clave = m.metricaPrincipal;
  const meta = m.metas[clave];
  const vs = comparaHoyAyer(m);
  const semana = m.semana[clave];
  const semanaPasada = m.semanaPasada[clave];
  return (
    <tr className="border-b last:border-0">
      <td className="py-2.5 pr-3">
        <div className="flex items-center gap-2">
          <Avatar nombre={nombre} />
          <div className="min-w-0">
            <p className="truncate font-semibold text-foreground">{nombre}</p>
            <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
              {AREA_LABEL[m.area]}
              {m.sinActividadHoy && (
                <Badge variant="error" className="px-1.5 py-0 text-[10px]">
                  Sin actividad hoy
                </Badge>
              )}
            </p>
          </div>
        </div>
      </td>
      <td className="w-[200px] py-2.5 pr-3">
        <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-muted-foreground">
            {formatMetrica(clave, m.mes[clave])}
            {meta ? ` / ${formatMetrica(clave, meta)}` : ""}{" "}
            {clave === "facturacion" ? "" : METRICA_CORTA[clave]}
          </span>
          {m.avance === null ? (
            <EstadoBadge estado="sin_meta" />
          ) : (
            <span className="font-bold">{formatPct(m.avance)}</span>
          )}
        </div>
        <Barra pct={m.avance} estado={m.estado} />
      </td>
      <td className="py-2.5 pr-3">
        <p className="font-bold text-foreground">{formatMetrica(clave, m.hoy[clave])}</p>
        <p
          className={cn(
            "text-[11px]",
            vs.tono === "sube"
              ? "text-green-700 dark:text-green-300"
              : vs.tono === "baja"
                ? "text-red-600 dark:text-red-300"
                : "text-muted-foreground",
          )}
        >
          {vs.texto} vs ayer ({formatMetrica(clave, m.ayer[clave])})
        </p>
      </td>
      <td className="py-2.5 pr-3">
        <p className="font-semibold text-foreground">{formatMetrica(clave, semana)}</p>
        <p className="text-[11px] text-muted-foreground">
          sem. pasada {formatMetrica(clave, semanaPasada)}
        </p>
      </td>
      <td className="py-2.5 pr-3">
        {m.proyeccion === null ? (
          <span className="text-xs text-muted-foreground">—</span>
        ) : (
          <div className="space-y-1">
            <p className="text-xs font-bold">Proyecta {formatPct(m.proyeccion)}</p>
            <EstadoBadge estado={m.estado} />
          </div>
        )}
      </td>
      <td className="py-2.5">
        <Sparkline valores={m.serie7} />
      </td>
    </tr>
  );
}

function useAprobar(periodo: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userIds?: string[]) => aprobarComisiones({ periodo, userIds }),
    onSuccess: (r) => {
      toast.success(
        r.aprobadas === 1 ? "Comisión aprobada" : `${r.aprobadas} comisiones aprobadas`,
      );
      qc.invalidateQueries({ queryKey: ["equipo"] });
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo aprobar.")),
  });
}

function ComisionesPendientes({ data, nombre }: { data: EquipoResumen; nombre: Nombre }) {
  const aprobar = useAprobar(data.periodo);
  const total = data.comisionesPendientes.reduce((s, c) => s + c.monto, 0);
  return (
    <Seccion
      titulo="Comisiones pendientes"
      extra={<span className="font-montserrat text-sm font-bold">{formatSoles(total)}</span>}
    >
      {data.comisionesPendientes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay comisiones por aprobar.</p>
      ) : (
        <>
          <ul className="divide-y">
            {data.comisionesPendientes.map((c) => (
              <li key={c.userId} className="flex items-center gap-2 py-2">
                <Avatar nombre={nombre(c.userId, c.nombre)} size={24} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold">{nombre(c.userId, c.nombre)}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {AREA_LABEL[c.area]} · {formatPct(c.avance)} meta
                  </p>
                </div>
                <span className="text-sm font-bold">{formatSoles(c.monto)}</span>
                <Button
                  size="icon-sm"
                  variant="outline"
                  aria-label={`Aprobar comisión de ${nombre(c.userId, c.nombre)}`}
                  disabled={aprobar.isPending}
                  onClick={() => aprobar.mutate([c.userId])}
                >
                  <Check />
                </Button>
              </li>
            ))}
          </ul>
          <Button
            className="mt-3 w-full"
            disabled={aprobar.isPending}
            onClick={() => aprobar.mutate(undefined)}
          >
            {aprobar.isPending && <Loader2 className="animate-spin" />} Aprobar todas
          </Button>
        </>
      )}
    </Seccion>
  );
}

function PorAreaTab({ data, nombre }: { data: EquipoResumen; nombre: Nombre }) {
  const h = data.hoyEquipo;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        {(["ventas", "call", "operaciones"] as const).map((area) => {
          const lista = [...(data.porArea[area] ?? [])].sort(
            (a, b) => (b.avance ?? -1) - (a.avance ?? -1),
          );
          return (
            <Seccion
              key={area}
              titulo={`Ranking ${AREA_LABEL[area]}`}
              extra={<Badge variant="tag">{lista.length} personas</Badge>}
            >
              {lista.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nadie en esta área.</p>
              ) : (
                <ul className="space-y-2.5">
                  {lista.map((m, i) => (
                    <li key={m.userId} className="flex items-center gap-2">
                      <Posicion n={i + 1} />
                      <Avatar nombre={nombre(m.userId, m.nombre)} size={24} />
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex justify-between text-xs">
                          <span className="truncate font-semibold">
                            {nombre(m.userId, m.nombre)}
                          </span>
                          <span className="font-bold text-muted-foreground">
                            {formatPct(m.avance)}
                          </span>
                        </div>
                        <Barra pct={m.avance} estado={m.estado} className="h-1.5" />
                      </div>
                      <Sparkline valores={m.serie7} className="h-4" />
                    </li>
                  ))}
                </ul>
              )}
            </Seccion>
          );
        })}
      </div>
      <Seccion titulo="Hoy — actividad del equipo">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <MiniDato label="Total pedidos hoy" valor={String(h.pedidos)} />
          <MiniDato label="Facturación hoy" valor={formatSoles(h.facturacion)} />
          <MiniDato
            label="Sin actividad"
            valor={`${h.sinActividad.length} personas`}
            detalle={h.sinActividad.length ? h.sinActividad.join(" · ") : "Todos registraron algo"}
            alerta={h.sinActividad.length > 0}
          />
          <MiniDato label="Confirmaciones" valor={String(h.confirmaciones)} detalle="Call hoy" />
          <MiniDato
            label="Despachos"
            valor={String(h.despachos)}
            detalle="Pedidos que salieron hoy (equipo)"
          />
        </div>
      </Seccion>
    </div>
  );
}

function MiniDato({
  label,
  valor,
  detalle,
  alerta,
}: {
  label: string;
  valor: string;
  detalle?: string;
  alerta?: boolean;
}) {
  return (
    <div className="rounded-lg bg-muted/60 p-3">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p
        className={cn(
          "mt-1 font-montserrat text-lg font-bold",
          alerta ? "text-red-600 dark:text-red-300" : "text-primary",
        )}
      >
        {valor}
      </p>
      {detalle && <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{detalle}</p>}
    </div>
  );
}

function ComisionesTab({ data, nombre }: { data: EquipoResumen; nombre: Nombre }) {
  const aprobar = useAprobar(data.periodo);
  const total = data.comisiones.reduce((s, c) => s + c.monto, 0);
  const pendientes = new Set(data.comisionesPendientes.map((c) => c.userId));
  return (
    <Seccion
      titulo={`Comisiones — ${formatPeriodo(data.periodo)}`}
      extra={
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground">
            Total: <strong className="text-foreground">{formatSoles(total)}</strong>
          </span>
          <Button
            size="sm"
            disabled={!pendientes.size || aprobar.isPending}
            onClick={() => aprobar.mutate(undefined)}
          >
            Aprobar todas
          </Button>
        </div>
      }
    >
      {data.comisiones.length === 0 ? (
        <Vacio texto="Nadie tiene comisión activa en este período. Actívala en Config. colaboradores." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="py-2 font-semibold">Colaborador</th>
                <th className="py-2 font-semibold">Área</th>
                <th className="py-2 font-semibold">Comisión</th>
                <th className="py-2 font-semibold">% meta</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {data.comisiones.map((c: ComisionFila) => (
                <tr key={c.userId} className="border-b last:border-0">
                  <td className="py-2.5">
                    <div className="flex items-center gap-2">
                      <Avatar nombre={nombre(c.userId, c.nombre)} size={24} />
                      <div>
                        <p className="font-semibold">{nombre(c.userId, c.nombre)}</p>
                        <p className="text-[11px] text-muted-foreground">{c.detalle}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5">
                    <Badge variant="tag">{AREA_LABEL[c.area]}</Badge>
                  </td>
                  <td className="py-2.5 font-bold">{formatSoles(c.monto)}</td>
                  <td className="py-2.5">{formatPct(c.avance)}</td>
                  <td className="py-2.5 text-right">
                    {pendientes.has(c.userId) ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={aprobar.isPending}
                        onClick={() => aprobar.mutate([c.userId])}
                      >
                        <Check /> Aprobar
                      </Button>
                    ) : (
                      <Badge variant="success">{c.monto > 0 ? "Aprobada" : "Sin monto"}</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Seccion>
  );
}

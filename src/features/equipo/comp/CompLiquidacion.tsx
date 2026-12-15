"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Loader2, Trash2 } from "lucide-react";
import { Fragment, type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  type AjusteTipo,
  type AreaV2,
  type Asistencia,
  agregarAjuste,
  aprobarLiquidaciones,
  cambiarEstadoLiquidacion,
  type FilaLiquidacion,
  getLiquidacion,
  guardarAsistencia,
  type LiquidacionMes,
  quitarAjuste,
} from "@/services/equipoCompService";
import { errorTexto, Kpi, Seccion, SubTabs, Vacio } from "../EquipoUi";
import { formatPeriodo } from "../equipoFormat";
import { COMP_KEYS, useCompOpciones } from "./CompColaboradores";
import { Cumpl, Desglose, Monto, Nota, selectClase, TablaKpis } from "./CompUi";
import { AJUSTE_TIPOS, AREAS, ESTADO_LIQ, soles } from "./compFormat";

const cerrada = (f: FilaLiquidacion) => f.estado === "aprobada" || f.estado === "pagada";

const siguiente = (periodo: string) => {
  const [y, m] = periodo.split("-").map(Number);
  const d = new Date(Date.UTC(y, m, 1));
  return formatPeriodo(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
};

/** Cuotas y comisiones › Comisiones: liquidación del mes con asistencia, reglas, ajustes y aprobación. */
export function CompLiquidacion({
  periodo,
  sinEsquema,
}: {
  periodo: string;
  sinEsquema?: ReactNode;
}) {
  const qc = useQueryClient();
  const op = useCompOpciones();
  const q = useQuery({
    queryKey: COMP_KEYS.liquidacion(periodo),
    queryFn: () => getLiquidacion(periodo),
  });
  const [area, setArea] = useState<"todas" | AreaV2>("todas");
  const [abierta, setAbierta] = useState<string | null>(null);
  const refrescar = () => qc.invalidateQueries({ queryKey: ["equipo", "comp"] });

  const aprobar = useMutation({
    mutationFn: (ids: string[]) => aprobarLiquidaciones(periodo, ids),
    onSuccess: (r) => {
      toast.success(
        r.aprobadas === 1 ? "Liquidación aprobada" : `${r.aprobadas} liquidaciones aprobadas`,
      );
      refrescar();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo aprobar.")),
  });
  const estado = useMutation({
    mutationFn: (v: { userId: string; estado: "estimada" | "pagada" }) =>
      cambiarEstadoLiquidacion(periodo, v.userId, v.estado),
    onSuccess: (_, v) => {
      toast.success(v.estado === "pagada" ? "Marcada como pagada" : "Liquidación reabierta");
      refrescar();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo cambiar el estado.")),
  });

  if (q.isLoading || op.isLoading) return <Skeleton className="h-96 w-full rounded-xl" />;
  if (q.isError || !q.data || !op.data)
    return <Vacio texto={errorTexto(q.error ?? op.error, "No se pudo leer la liquidación.")} />;

  const d: LiquidacionMes = q.data;
  const t = d.totales;
  if (!d.filas.length)
    return sinEsquema ? (
      sinEsquema
    ) : (
      <Vacio texto="Aún no hay colaboradores con esquema de comisión. Configúralos en Configuración › Comisiones." />
    );

  const conteo = (a: AreaV2) => d.filas.filter((f) => f.area === a).length;
  const filas = area === "todas" ? d.filas : d.filas.filter((f) => f.area === area);
  const pendientes = filas.filter((f) => !cerrada(f)).map((f) => f.userId);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi
          label="Comisiones"
          valor={soles(t.comisiones)}
          detalle="después de reglas"
          tono="brand"
        />
        <Kpi
          label="Por aprobar"
          valor={soles(t.porAprobar)}
          detalle={`${d.filas.length - t.aprobadas} colaboradores`}
          tono="warn"
        />
        <Kpi
          label="Reglas activadas"
          valor={soles(t.reglasActivadas)}
          detalle={
            t.reglasActivadas > 0
              ? `${soles(t.reglasActivadas)} no se pagan`
              : "nadie perdió comisión"
          }
          tono={t.reglasActivadas > 0 ? "bad" : "ok"}
        />
        <Kpi label="Básicos" valor={soles(t.basicos)} detalle="sueldos fijos" />
        <Kpi
          label="Total planilla"
          valor={soles(t.planilla)}
          detalle={`${t.aprobadas} de ${d.filas.length} aprobadas`}
        />
      </div>

      {d.alertas.length > 0 && (
        <Seccion titulo="Antes de aprobar · revisión de datos">
          <div className="space-y-2">
            {d.alertas.map((a) => (
              <Nota key={a.titulo} tono={a.tono}>
                <b>{a.titulo}</b> {a.detalle}
              </Nota>
            ))}
          </div>
        </Seccion>
      )}

      <Seccion
        titulo={`Liquidación de ${formatPeriodo(periodo)}`}
        extra={
          <Button
            type="button"
            size="sm"
            disabled={!pendientes.length || aprobar.isPending}
            onClick={() => aprobar.mutate(pendientes)}
          >
            {aprobar.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Aprobar {area === "todas" ? "todas" : "el área"} ({pendientes.length})
          </Button>
        }
      >
        <div className="mb-3">
          <SubTabs
            value={area}
            onChange={setArea}
            items={[
              { id: "todas", label: `Todas (${d.filas.length})` },
              ...AREAS.filter((a) => conteo(a) > 0).map((a) => ({
                id: a,
                label: `${op.data.areas[a].label} (${conteo(a)})`,
              })),
            ]}
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-sm [&_td]:px-1.5 [&_th]:px-1.5">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="w-6 py-2" />
                <th className="py-2 font-medium">Colaborador</th>
                <th className="py-2 font-medium">Cumpl.</th>
                <th className="py-2 font-medium">
                  Asistencia del mes
                  <span className="block text-[10px] font-normal">
                    Días · Vac/DM · F. inj · F. just · Tard.
                  </span>
                </th>
                <th className="py-2 text-right font-medium">Básico</th>
                <th className="py-2 text-right font-medium">Comisión</th>
                <th className="py-2 font-medium">Reglas</th>
                <th className="py-2 text-right font-medium">Ajustes</th>
                <th className="py-2 text-right font-medium">Total</th>
                <th className="py-2 font-medium">Estado</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => {
                const r = f.resultado;
                const abre = abierta === f.userId;
                return (
                  <Fragment key={f.userId}>
                    <tr className={cn("border-b align-middle", abre && "bg-muted/40")}>
                      <td className="py-2">
                        <button
                          type="button"
                          aria-label={abre ? "Ocultar detalle" : "Ver detalle"}
                          aria-expanded={abre}
                          onClick={() => setAbierta(abre ? null : f.userId)}
                          className="text-muted-foreground hover:text-foreground"
                        >
                          {abre ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </button>
                      </td>
                      <td className="py-2">
                        <b className="block">{f.userName}</b>
                        <span className="text-xs text-muted-foreground">
                          {op.data.areas[f.area]?.label ?? f.area}
                          {f.cargo ? ` · ${f.cargo}` : ""}
                        </span>
                        <span className="block max-w-[200px] text-[11px] text-muted-foreground">
                          {f.comoGana}
                        </span>
                      </td>
                      <td className="py-2">
                        <Cumpl p={r.cumpl} />
                        {f.sinDato.length > 0 && (
                          <span
                            className="block text-[10.5px] text-muted-foreground"
                            title={f.sinDato.join(", ")}
                          >
                            {f.sinDato.length} KPI sin dato
                          </span>
                        )}
                      </td>
                      <td className="py-2">
                        <CeldasAsistencia periodo={periodo} fila={f} onGuardado={refrescar} />
                      </td>
                      <td className="whitespace-nowrap py-2 text-right">
                        {f.config.basico.on ? soles(r.basico) : "—"}
                      </td>
                      <td className="whitespace-nowrap py-2 text-right">{soles(r.bruto)}</td>
                      <td className="py-2">
                        {r.rulesHit.length ? (
                          <div className="flex max-w-[200px] flex-wrap gap-1">
                            {r.rulesHit.map((x) => (
                              <Badge
                                key={x.i}
                                variant="error"
                                className="text-[10.5px]"
                                title={x.txt}
                              >
                                −{soles(x.lost)}
                              </Badge>
                            ))}
                          </div>
                        ) : f.config.rules.length ? (
                          <span className="text-xs font-semibold text-green-700 dark:text-green-300">
                            Cumple
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td
                        className={cn(
                          "whitespace-nowrap py-2 text-right",
                          r.ajTot < 0 && "text-red-700 dark:text-red-300",
                        )}
                      >
                        {r.ajTot ? `${r.ajTot < 0 ? "−" : "+"}${soles(Math.abs(r.ajTot))}` : "—"}
                      </td>
                      <td className="whitespace-nowrap py-2 text-right font-montserrat font-bold">
                        {soles(r.total)}
                      </td>
                      <td className="py-2">
                        <EstadoCelda
                          fila={f}
                          ocupado={aprobar.isPending || estado.isPending}
                          onAprobar={() => aprobar.mutate([f.userId])}
                          onEstado={(e) => estado.mutate({ userId: f.userId, estado: e })}
                        />
                      </td>
                    </tr>
                    {abre && (
                      <tr className="border-b bg-muted/20">
                        <td colSpan={10} className="p-4">
                          <Detalle periodo={periodo} fila={f} liq={d} onCambio={refrescar} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </Seccion>
    </div>
  );
}

function EstadoCelda({
  fila,
  ocupado,
  onAprobar,
  onEstado,
}: {
  fila: FilaLiquidacion;
  ocupado: boolean;
  onAprobar: () => void;
  onEstado: (e: "estimada" | "pagada") => void;
}) {
  const e = ESTADO_LIQ[fila.estado];
  const soloBasico = fila.resultado.comision === 0 && fila.config.basico.on && !cerrada(fila);
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="flex flex-wrap items-center gap-1">
        <Badge variant={e.variant}>{e.label}</Badge>
        {soloBasico && (
          <Badge variant="secondary" className="text-[10px]">
            Solo básico
          </Badge>
        )}
      </span>
      {fila.estado === "observada" && fila.observacion && (
        <span
          className="max-w-[180px] text-[11px] text-red-700 dark:text-red-300"
          title={fila.observacion}
        >
          «{fila.observacion.length > 60 ? `${fila.observacion.slice(0, 60)}…` : fila.observacion}»
        </span>
      )}
      {!cerrada(fila) && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 px-2 text-xs"
          disabled={ocupado}
          onClick={onAprobar}
        >
          Aprobar
        </Button>
      )}
      {fila.estado === "aprobada" && (
        <span className="flex gap-1">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            disabled={ocupado}
            onClick={() => onEstado("estimada")}
          >
            Reabrir
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            disabled={ocupado}
            onClick={() => onEstado("pagada")}
          >
            Pagada
          </Button>
        </span>
      )}
      {fila.aprobadoPor && cerrada(fila) && (
        <span className="text-[10.5px] text-muted-foreground">por {fila.aprobadoPor}</span>
      )}
    </div>
  );
}

const CAMPOS: Array<{ k: keyof Asistencia; l: string }> = [
  { k: "dias", l: "Días trabajados" },
  { k: "aus", l: "Vacaciones o descanso médico" },
  { k: "inj", l: "Faltas injustificadas" },
  { k: "jus", l: "Faltas justificadas" },
  { k: "tard", l: "Tardanzas" },
];

/** Cinco casillas de asistencia; se guardan al salir de la casilla. */
function CeldasAsistencia({
  periodo,
  fila,
  onGuardado,
}: {
  periodo: string;
  fila: FilaLiquidacion;
  onGuardado: () => void;
}) {
  const [a, setA] = useState<Asistencia>(fila.asistencia);
  useEffect(() => setA(fila.asistencia), [fila.asistencia]);
  const guardar = useMutation({
    mutationFn: (x: Asistencia) => guardarAsistencia(periodo, fila.userId, x),
    onSuccess: onGuardado,
    onError: (e) => {
      toast.error(errorTexto(e, "No se pudo guardar la asistencia."));
      setA(fila.asistencia);
    },
  });
  const bloqueada = cerrada(fila);
  const salir = () => {
    if (JSON.stringify(a) !== JSON.stringify(fila.asistencia)) guardar.mutate(a);
  };
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center gap-1">
        {CAMPOS.map((c) => (
          <input
            key={c.k}
            type="number"
            min={0}
            aria-label={`${c.l} de ${fila.userName}`}
            title={c.l}
            disabled={bloqueada || guardar.isPending}
            value={a[c.k] as number}
            onChange={(e) =>
              setA({ ...a, [c.k]: e.target.value === "" ? 0 : Number(e.target.value) })
            }
            onBlur={salir}
            className={cn(
              "h-8 w-9 rounded-md border border-input bg-background px-1 text-center text-xs focus:border-primary focus:outline-none disabled:opacity-60",
              c.k === "inj" && a.inj > 0 && "border-red-300 text-red-700",
            )}
          />
        ))}
      </div>
      {!fila.asistenciaConfirmada && !bloqueada && (
        <span
          className="text-[10px] text-yellow-700 dark:text-yellow-300"
          title="Sin asistencia registrada: se asume el mes completo"
        >
          sin registrar
        </span>
      )}
    </div>
  );
}

function Detalle({
  periodo,
  fila,
  liq,
  onCambio,
}: {
  periodo: string;
  fila: FilaLiquidacion;
  liq: LiquidacionMes;
  onCambio: () => void;
}) {
  const op = useCompOpciones();
  const [motivo, setMotivo] = useState("");
  const [monto, setMonto] = useState(0);
  const [tipo, setTipo] = useState<AjusteTipo>("manual");
  const bloqueada = cerrada(fila);
  const agregar = useMutation({
    mutationFn: () =>
      agregarAjuste(periodo, fila.userId, {
        motivo: motivo.trim(),
        // Adelantos y devoluciones siempre restan, aunque se escriban en positivo.
        monto: tipo === "adelanto" || tipo === "devolucion" ? -Math.abs(monto) : monto,
        tipo,
      }),
    onSuccess: () => {
      toast.success("Ajuste agregado");
      setMotivo("");
      setMonto(0);
      onCambio();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo agregar el ajuste.")),
  });
  const quitar = useMutation({
    mutationFn: (i: number) => quitarAjuste(periodo, fila.userId, i),
    onSuccess: () => {
      toast.success("Ajuste quitado");
      onCambio();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo quitar el ajuste.")),
  });
  const descuenta = tipo === "adelanto" || tipo === "devolucion";

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div>
        <b className="mb-2 block text-sm">KPIs del mes</b>
        {op.data && <TablaKpis fila={fila} op={op.data} />}
      </div>
      <div>
        <b className="mb-2 block text-sm">Cómo se llegó al total</b>
        <Desglose fila={fila} reglas={liq.reglas} periodoSiguiente={siguiente(periodo)} />
      </div>
      <div className="space-y-3">
        <b className="block text-sm">Ajustes</b>
        {fila.ajustes.length === 0 && <p className="text-xs text-muted-foreground">Sin ajustes.</p>}
        {fila.ajustes.map((a, i) => (
          <div
            key={`${a.en ?? ""}-${a.l}-${a.v}`}
            className="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-xs"
          >
            <span>
              <b className={cn(a.v < 0 && "text-red-700 dark:text-red-300")}>
                {a.v < 0 ? "−" : "+"}
                {soles(Math.abs(a.v))}
              </b>{" "}
              {a.l}
              {a.por && (
                <span className="block text-[10.5px] text-muted-foreground">por {a.por}</span>
              )}
            </span>
            {!bloqueada && (
              <button
                type="button"
                aria-label="Quitar ajuste"
                disabled={quitar.isPending}
                onClick={() => quitar.mutate(i)}
                className="text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ))}
        {bloqueada ? (
          <Nota>
            La liquidación está {fila.estado}. Reábrela para cambiar ajustes o asistencia.
          </Nota>
        ) : (
          <div className="space-y-2 rounded-lg border p-3">
            <Input
              aria-label="Motivo del ajuste"
              placeholder="Motivo (queda registrado)"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Tipo de ajuste"
                value={tipo}
                onChange={(e) => setTipo(e.target.value as AjusteTipo)}
                className={cn(selectClase, "text-xs")}
              >
                {AJUSTE_TIPOS.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))}
              </select>
              <Monto ariaLabel="Monto del ajuste" value={monto} onChange={setMonto} />
            </div>
            <p className="text-[11px] text-muted-foreground">
              {descuenta
                ? "Escribe el monto en positivo: se resta del total."
                : "Monto positivo suma, negativo resta."}
            </p>
            <Button
              type="button"
              size="sm"
              disabled={motivo.trim().length < 3 || !monto || agregar.isPending}
              onClick={() => agregar.mutate()}
            >
              {agregar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Agregar ajuste
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Download, Loader2, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  type AjusteTipo,
  type AreaV2,
  type Asistencia,
  agregarAjuste,
  aprobarLiquidaciones,
  exportarPlanilla,
  type FilaLiquidacion,
  getLiquidacion,
  guardarAsistencia,
  guardarManuales,
  type ImportacionAsistencia,
  importarAsistencia,
  type LiquidacionMes,
  pagarLiquidacion,
  quitarAjuste,
  type ReglasEmpresa,
  responderObservacion,
  revertirLiquidacion,
} from "@/services/equipoCompService";
import { errorTexto, Kpi, Seccion, SubTabs, Vacio } from "../EquipoUi";
import { formatPeriodo } from "../equipoFormat";
import { COMP_KEYS, useCompOpciones } from "./CompColaboradores";
import { CompRetornos } from "./CompRetornos";
import { Cumpl, Desglose, Monto, Nota, selectClase, TablaKpis } from "./CompUi";
import { AJUSTE_TIPOS, AREAS, dinero, ESTADO_LIQ, soles } from "./compFormat";

const cerrada = (f: FilaLiquidacion) => f.estado === "aprobada" || f.estado === "pagada";
const sinComponentes = (f: FilaLiquidacion) => !Object.values(f.config.comp).some(Boolean);
const primerNombre = (n: string) => n.split(" ")[0] ?? n;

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
  const [confirmarLote, setConfirmarLote] = useState(false);
  const [importar, setImportar] = useState(false);
  const [responder, setResponder] = useState<FilaLiquidacion | null>(null);
  const refrescar = () => qc.invalidateQueries({ queryKey: ["equipo", "comp"] });

  const aprobar = useMutation({
    mutationFn: (sel: { userIds?: string[]; area?: AreaV2; todas?: boolean }) =>
      aprobarLiquidaciones(periodo, sel),
    onSuccess: (r) => {
      toast.success(
        r.aprobadas === 1
          ? "Aprobada · enviada a Administración y Planilla"
          : `${r.aprobadas} liquidaciones aprobadas`,
      );
      setConfirmarLote(false);
      refrescar();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo aprobar.")),
  });
  const responderM = useMutation({
    mutationFn: (v: { userId: string; texto: string }) =>
      responderObservacion(periodo, v.userId, v.texto),
    onSuccess: () => {
      toast.success("Respuesta enviada · vuelve a Por aprobar");
      setResponder(null);
      refrescar();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo enviar la respuesta.")),
  });
  const exportar = useMutation({
    mutationFn: () => exportarPlanilla(periodo),
    onError: (e) => toast.error(errorTexto(e, "No se pudo exportar la planilla.")),
  });

  if (q.isLoading || op.isLoading) return <Skeleton className="h-96 w-full rounded-xl" />;
  if (q.isError || !q.data || !op.data)
    return <Vacio texto={errorTexto(q.error ?? op.error, "No se pudo leer la liquidación.")} />;

  const d: LiquidacionMes = q.data;
  const t = d.totales;
  const abierto = !!d.abierto;
  const esAdmin = !!d.rol?.esAdmin;
  const puedeAprobar = esAdmin || !!d.rol?.esAprobador;
  if (!d.filas.length)
    return sinEsquema ? (
      sinEsquema
    ) : (
      <Vacio texto="Aún no hay colaboradores con esquema de comisión. Configúralos en Configuración › Colaboradores." />
    );

  const conteo = (a: AreaV2) => d.filas.filter((f) => f.area === a).length;
  const filas = area === "todas" ? d.filas : d.filas.filter((f) => f.area === area);
  const pendientes = filas.filter((f) => !cerrada(f));
  const totalPendiente = pendientes.reduce(
    (s, f) => s + (f.resultado.totalSoles ?? f.resultado.total),
    0,
  );
  const porAprobarN = d.filas.filter((f) => !cerrada(f)).length;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi
          label="Comisiones"
          valor={soles(t.comisiones)}
          detalle={abierto ? "estimadas a la fecha" : "después de reglas"}
          tono="brand"
        />
        {abierto ? (
          <Kpi
            label="Al ritmo actual"
            valor={t.proyeccionComisiones == null ? "—" : soles(t.proyeccionComisiones)}
            detalle="comisiones proyectadas al cierre"
            tono="warn"
          />
        ) : (
          <Kpi
            label="Por aprobar"
            valor={soles(t.porAprobar)}
            detalle={`${porAprobarN} colaboradores${t.observadas ? ` · ${t.observadas} observadas` : ""}`}
            tono="warn"
          />
        )}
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
        <Kpi label="Básicos" valor={soles(t.basicos)} detalle="sueldos fijos (en S/)" />
        <Kpi
          label="Total planilla"
          valor={soles(t.planilla)}
          detalle={
            abierto ? "todo el equipo (en S/)" : `${t.aprobadas} de ${d.filas.length} aprobadas`
          }
        />
      </div>

      {puedeAprobar && <CompRetornos periodo={periodo} />}

      {abierto ? (
        <Seccion titulo={`${formatPeriodo(periodo)} en curso`}>
          <p className="text-sm text-muted-foreground">
            La liquidación se calcula sola cada vez que cambia un pedido. Pasará a «Por aprobar» el
            1 del mes siguiente.
          </p>
        </Seccion>
      ) : (
        d.alertas.length > 0 && (
          <Seccion
            titulo="Antes de aprobar · revisión de datos"
            extra={
              <span className="text-xs text-muted-foreground">
                {d.reglas.plazoAprob > 0
                  ? `Plazo para aprobar: día ${d.reglas.plazoAprob} · luego se aprueba sola (excepto observadas)`
                  : "Sin aprobación automática"}
              </span>
            }
          >
            <div className="space-y-2">
              {d.alertas.map((a) => (
                <Nota key={`${a.titulo}-${a.detalle}`} tono={a.tono}>
                  <b>{a.titulo}</b> {a.detalle}
                </Nota>
              ))}
            </div>
          </Seccion>
        )
      )}

      <Seccion
        titulo={
          abierto
            ? `${formatPeriodo(periodo)} · en curso (estimada)`
            : `Liquidación de ${formatPeriodo(periodo)}`
        }
        extra={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={exportar.isPending}
              onClick={() => exportar.mutate()}
            >
              {exportar.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Exportar planilla
            </Button>
            {!abierto && puedeAprobar && (
              <>
                <Button type="button" size="sm" variant="outline" onClick={() => setImportar(true)}>
                  <Upload className="h-4 w-4" /> Importar asistencia
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={!pendientes.length || aprobar.isPending}
                  onClick={() => setConfirmarLote(true)}
                >
                  Aprobar {area === "todas" ? "todas" : "el área"} ({pendientes.length})
                </Button>
              </>
            )}
          </div>
        }
      >
        {!abierto && (
          <p className="mb-3 text-xs text-muted-foreground">
            1) Registra la asistencia (o impórtala) · 2) Revisa reglas y datos · 3) Aprueba. Al
            aprobar se congela y se envía a Administración (Costos, Resultados, Caja) y a Planilla.{" "}
            {esAdmin && (
              <Link href="/equipo/administracion" className="text-primary hover:underline">
                Ver qué se envía →
              </Link>
            )}
          </p>
        )}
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
                <th className="py-2 text-right font-medium">Comisión bruta</th>
                <th className="py-2 font-medium">Reglas</th>
                <th className="py-2 text-right font-medium">Ajustes</th>
                <th className="py-2 text-right font-medium">Total</th>
                <th className="py-2 font-medium">Estado</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => {
                const r = f.resultado;
                const m = f.config.moneda;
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
                          {m === "USD" ? " · USD" : ""}
                        </span>
                        {sinComponentes(f) ? (
                          <Badge variant="secondary" className="mt-0.5 block w-fit text-[10px]">
                            Solo básico
                          </Badge>
                        ) : (
                          <span className="block max-w-[200px] text-[11px] text-muted-foreground">
                            {f.comoGana}
                          </span>
                        )}
                      </td>
                      <td className="py-2">
                        <Cumpl p={r.cumpl} />
                        {abierto && f.proyeccion?.cumpl != null && (
                          <span className="block text-[10.5px] text-muted-foreground">
                            al ritmo: {f.proyeccion.cumpl.toFixed(1)}%
                          </span>
                        )}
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
                        <CeldasAsistencia
                          periodo={periodo}
                          fila={f}
                          editable={puedeAprobar}
                          onGuardado={refrescar}
                        />
                      </td>
                      <td className="whitespace-nowrap py-2 text-right">
                        {f.config.basico.on ? dinero(r.basico, m) : "—"}
                      </td>
                      <td className="whitespace-nowrap py-2 text-right">
                        {r.bruto ? dinero(r.bruto, m) : "—"}
                      </td>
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
                                {x.txt.split("→")[0]?.trim()} · −{dinero(x.lost, m)}
                              </Badge>
                            ))}
                          </div>
                        ) : f.config.rules.length ? (
                          <Badge variant="success" className="text-[10.5px]">
                            Cumple
                          </Badge>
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
                        {r.ajTot
                          ? `${r.ajTot < 0 ? "−" : "+"}${dinero(Math.abs(r.ajTot), m)}`
                          : "—"}
                      </td>
                      <td className="whitespace-nowrap py-2 text-right font-montserrat font-bold">
                        {dinero(r.total, m)}
                      </td>
                      <td className="py-2">
                        <EstadoCelda
                          fila={f}
                          abierto={abierto}
                          puedeAprobar={puedeAprobar}
                          ocupado={aprobar.isPending}
                          onAprobar={() => aprobar.mutate({ userIds: [f.userId] })}
                        />
                      </td>
                    </tr>
                    {f.estado === "observada" && f.observacion && (
                      <tr className="border-b">
                        <td colSpan={10} className="px-1.5 py-2">
                          <Nota tono="red" className="flex items-center justify-between gap-3">
                            <span>
                              💬 {primerNombre(f.userName)} observó su liquidación: «{f.observacion}
                              ».
                            </span>
                            {puedeAprobar && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setResponder(f)}
                              >
                                Responder
                              </Button>
                            )}
                          </Nota>
                        </td>
                      </tr>
                    )}
                    {abre && (
                      <tr className="border-b bg-muted/20">
                        <td colSpan={10} className="p-4">
                          <Detalle
                            periodo={periodo}
                            fila={f}
                            liq={d}
                            abierto={abierto}
                            puedeAprobar={puedeAprobar}
                            esAdmin={esAdmin}
                            onCambio={refrescar}
                          />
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

      <Dialog open={confirmarLote} onOpenChange={setConfirmarLote}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Aprobar {pendientes.length} liquidaciones</DialogTitle>
            <DialogDescription>
              Total {soles(totalPendiente)}. Se congelan y se envían a Administración (Costos,
              Resultados, Caja) y a Planilla. Las observadas también se aprueban.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setConfirmarLote(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={aprobar.isPending}
              onClick={() => aprobar.mutate(area === "todas" ? { todas: true } : { area })}
            >
              {aprobar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Aprobar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {importar && (
        <ImportarAsistencia
          periodo={periodo}
          filas={d.filas}
          onCerrar={() => setImportar(false)}
          onAplicado={refrescar}
        />
      )}

      {responder && (
        <TextoDialog
          titulo={`Responder a ${primerNombre(responder.userName)}`}
          cita={responder.observacion ?? ""}
          placeholder="Tu respuesta"
          boton="Enviar y volver a Por aprobar"
          ocupado={responderM.isPending}
          onCerrar={() => setResponder(null)}
          onConfirmar={(texto) => responderM.mutate({ userId: responder.userId, texto })}
        />
      )}
    </div>
  );
}

function EstadoCelda({
  fila,
  abierto,
  puedeAprobar,
  ocupado,
  onAprobar,
}: {
  fila: FilaLiquidacion;
  abierto: boolean;
  puedeAprobar: boolean;
  ocupado: boolean;
  onAprobar: () => void;
}) {
  if (abierto) return <Badge variant="secondary">Estimada</Badge>;
  const e = ESTADO_LIQ[fila.estado];
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="flex flex-wrap items-center gap-1">
        <Badge variant={e.variant}>{e.label}</Badge>
        {fila.autoAprobada && cerrada(fila) && (
          <Badge
            variant="secondary"
            className="text-[10px]"
            title="Se aprobó sola al vencer el plazo"
          >
            automática
          </Badge>
        )}
      </span>
      {!cerrada(fila) && puedeAprobar && (
        <Button
          type="button"
          size="sm"
          variant={sinComponentes(fila) ? "outline" : "default"}
          className="h-7 px-2 text-xs"
          disabled={ocupado}
          onClick={onAprobar}
        >
          {sinComponentes(fila) ? "Aprobar básico" : "Aprobar"}
        </Button>
      )}
      {fila.aprobadoPor && cerrada(fila) && (
        <span className="text-[10.5px] text-muted-foreground">por {fila.aprobadoPor}</span>
      )}
      {fila.revertido && !cerrada(fila) && (
        <span
          className="max-w-[170px] text-[10.5px] text-muted-foreground"
          title={fila.revertido.motivo}
        >
          Revertida{fila.revertido.por ? ` por ${fila.revertido.por}` : ""}
        </span>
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
  editable,
  onGuardado,
}: {
  periodo: string;
  fila: FilaLiquidacion;
  editable: boolean;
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
  const bloqueada = cerrada(fila) || !editable;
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
      {!fila.asistenciaConfirmada && !cerrada(fila) && (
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

/** Diálogo con un texto obligatorio (motivo, respuesta). */
function TextoDialog({
  titulo,
  descripcion,
  cita,
  placeholder,
  boton,
  ocupado,
  onCerrar,
  onConfirmar,
}: {
  titulo: string;
  descripcion?: string;
  cita?: string;
  placeholder: string;
  boton: string;
  ocupado: boolean;
  onCerrar: () => void;
  onConfirmar: (texto: string) => void;
}) {
  const [texto, setTexto] = useState("");
  return (
    <Dialog open onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          {descripcion && <DialogDescription>{descripcion}</DialogDescription>}
        </DialogHeader>
        {cita && <Nota tono="red">«{cita}»</Nota>}
        <textarea
          aria-label={placeholder}
          placeholder={placeholder}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          className="h-24 w-full rounded-md border border-input bg-background p-2 text-sm focus:border-primary focus:outline-none"
        />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={texto.trim().length < 3 || ocupado}
            onClick={() => onConfirmar(texto.trim())}
          >
            {ocupado && <Loader2 className="h-4 w-4 animate-spin" />} {boton}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Importar asistencia desde un Excel/CSV pegado: vista previa y luego aplicar. */
function ImportarAsistencia({
  periodo,
  filas,
  onCerrar,
  onAplicado,
}: {
  periodo: string;
  filas: FilaLiquidacion[];
  onCerrar: () => void;
  onAplicado: () => void;
}) {
  const [texto, setTexto] = useState(() =>
    [
      "colaborador,dias,vac_dm,tipo_ausencia,faltas_inj,faltas_just,tardanzas",
      ...filas.map(
        (f) =>
          `${f.userName},${f.asistencia.dias},${f.asistencia.aus},${f.asistencia.ausTipo || "Vacaciones"},${f.asistencia.inj},${f.asistencia.jus},${f.asistencia.tard}`,
      ),
    ].join("\n"),
  );
  const [prev, setPrev] = useState<ImportacionAsistencia | null>(null);
  const m = useMutation({
    mutationFn: (aplicar: boolean) => importarAsistencia(periodo, texto, aplicar),
    onSuccess: (r) => {
      if (r.aplicado) {
        toast.success(`Asistencia importada (${r.filas.length})`);
        onAplicado();
        onCerrar();
      } else setPrev(r);
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo leer la asistencia.")),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Importar asistencia de {formatPeriodo(periodo)}</DialogTitle>
          <DialogDescription>
            Pega aquí el contenido del Excel/CSV (mismas columnas) o edítalo. Se empareja por
            nombre.
          </DialogDescription>
        </DialogHeader>
        <textarea
          aria-label="Asistencia en CSV"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setPrev(null);
          }}
          className="h-48 w-full rounded-md border border-input bg-background p-2 font-mono text-xs focus:border-primary focus:outline-none"
        />
        {prev && (
          <Nota tono={prev.sinEmparejar.length || prev.bloqueadas.length ? "amber" : "green"}>
            {prev.filas.length} filas emparejadas
            {prev.sinEmparejar.length > 0 && ` · sin emparejar: ${prev.sinEmparejar.join(", ")}`}
            {prev.bloqueadas.length > 0 &&
              ` · ${prev.bloqueadas.length} ya aprobadas no se cambiarán`}
          </Nota>
        )}
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={m.isPending}
            onClick={() => m.mutate(false)}
          >
            Vista previa
          </Button>
          <Button type="button" disabled={m.isPending} onClick={() => m.mutate(true)}>
            {m.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Aplicar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** KPIs propios manuales y conceptos por cantidad/monto manual que usa la persona. */
function camposManuales(f: FilaLiquidacion, g: ReglasEmpresa) {
  const kpis = (g.kpisPropios ?? []).filter(
    (k) => k.fuente === "manual" && f.config.kpis?.[k.key]?.on,
  );
  const conc = (g.conceptos ?? []).filter(
    (x) =>
      x.metr === "manual" && (x.tipo === "unidad" || x.tipo === "pct") && f.config.conc?.[x.id]?.on,
  );
  return { kpis, conc };
}

function ValoresManuales({
  periodo,
  fila,
  reglas,
  bloqueada,
  onCambio,
}: {
  periodo: string;
  fila: FilaLiquidacion;
  reglas: ReglasEmpresa;
  bloqueada: boolean;
  onCambio: () => void;
}) {
  const { kpis, conc } = camposManuales(fila, reglas);
  const inicial = () => ({
    man: { ...(fila.real.man ?? fila.manual?.man ?? {}) },
    manQ: { ...(fila.real.manQ ?? fila.manual?.manQ ?? {}) },
  });
  const [v, setV] = useState(inicial);
  // biome-ignore lint/correctness/useExhaustiveDependencies: se reinicia cuando llegan datos nuevos de la fila
  useEffect(() => setV(inicial()), [fila.real]);
  const guardar = useMutation({
    mutationFn: () => guardarManuales(periodo, fila.userId, v),
    onSuccess: () => {
      toast.success("Valores manuales guardados");
      onCambio();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudieron guardar los valores.")),
  });
  if (!kpis.length && !conc.length) return null;
  const num = (s: string) => (s === "" ? null : Number(s));
  return (
    <div className="mt-3 rounded-lg border bg-background p-3">
      <b className="text-xs">Valores manuales del mes</b>
      <div className="mt-2 flex flex-wrap gap-3">
        {kpis.map((k) => (
          <div key={k.key} className="text-xs">
            {k.nombre}
            <Input
              aria-label={k.nombre}
              type="number"
              className="mt-1 h-8 w-28"
              disabled={bloqueada}
              value={v.man[k.key] ?? ""}
              onChange={(e) => setV({ ...v, man: { ...v.man, [k.key]: num(e.target.value) } })}
            />
          </div>
        ))}
        {conc.map((x) => (
          <div key={x.id} className="text-xs">
            {x.nombre} ({x.tipo === "pct" ? "monto S/" : "cantidad"})
            <Input
              aria-label={x.nombre}
              type="number"
              className="mt-1 h-8 w-28"
              disabled={bloqueada}
              value={v.manQ[x.id] ?? ""}
              onChange={(e) => setV({ ...v, manQ: { ...v.manQ, [x.id]: num(e.target.value) } })}
            />
          </div>
        ))}
      </div>
      {!bloqueada && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="mt-2"
          disabled={guardar.isPending}
          onClick={() => guardar.mutate()}
        >
          {guardar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Guardar valores
        </Button>
      )}
    </div>
  );
}

function Detalle({
  periodo,
  fila,
  liq,
  abierto,
  puedeAprobar,
  esAdmin,
  onCambio,
}: {
  periodo: string;
  fila: FilaLiquidacion;
  liq: LiquidacionMes;
  abierto: boolean;
  puedeAprobar: boolean;
  esAdmin: boolean;
  onCambio: () => void;
}) {
  const op = useCompOpciones();
  const [motivo, setMotivo] = useState("");
  const [monto, setMonto] = useState(0);
  const [tipo, setTipo] = useState<AjusteTipo>("manual");
  const [destino, setDestino] = useState<"comision" | "basico">("comision");
  const [revertir, setRevertir] = useState(false);
  const m = fila.config.moneda;
  const bloqueada = cerrada(fila) || !puedeAprobar;
  const descuenta = tipo === "adelanto" || tipo === "devolucion" || tipo === "descuento";
  const agregar = useMutation({
    mutationFn: () =>
      agregarAjuste(periodo, fila.userId, {
        motivo: motivo.trim(),
        // Adelantos, devoluciones y descuentos siempre restan, aunque se escriban en positivo.
        monto: descuenta ? -Math.abs(monto) : monto,
        tipo,
        destino,
      }),
    onSuccess: () => {
      toast.success("Ajuste registrado");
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
  const revertirM = useMutation({
    mutationFn: (t: string) => revertirLiquidacion(periodo, fila.userId, t),
    onSuccess: () => {
      toast.success("Aprobación revertida");
      setRevertir(false);
      onCambio();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo revertir.")),
  });
  const pagar = useMutation({
    mutationFn: () => pagarLiquidacion(periodo, fila.userId),
    onSuccess: () => {
      toast.success("Marcada como pagada");
      onCambio();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo marcar como pagada.")),
  });

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div>
        <b className="mb-2 block text-sm">KPIs del mes</b>
        {op.data && <TablaKpis fila={fila} op={op.data} />}
        {fila.respuesta && (
          <Nota tono="green" className="mt-2">
            Respuesta a la observación: «{fila.respuesta}»
            {fila.respondidoPor ? ` — ${fila.respondidoPor}` : ""}
          </Nota>
        )}
        {fila.revertido && (
          <Nota className="mt-2">
            Aprobación revertida{fila.revertido.por ? ` por ${fila.revertido.por}` : ""}: «
            {fila.revertido.motivo}»
          </Nota>
        )}
      </div>
      <div>
        <b className="mb-2 block text-sm">Cómo se llegó al total</b>
        <Desglose fila={fila} reglas={liq.reglas} periodoSiguiente={siguiente(periodo)} />
        <ValoresManuales
          periodo={periodo}
          fila={fila}
          reglas={liq.reglas}
          bloqueada={bloqueada}
          onCambio={onCambio}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          {esAdmin && (
            <Button asChild size="sm" variant="outline">
              <Link href={`/equipo/configuracion?u=${encodeURIComponent(fila.userId)}`}>
                Editar configuración
              </Link>
            </Button>
          )}
          {esAdmin && fila.estado === "aprobada" && (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pagar.isPending}
                onClick={() => pagar.mutate()}
              >
                Marcar pagada
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="border-red-200 text-red-700 hover:text-red-800"
                onClick={() => setRevertir(true)}
              >
                Revertir aprobación
              </Button>
            </>
          )}
        </div>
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
                {a.v < 0 ? "−" : a.v > 0 ? "+" : ""}
                {dinero(Math.abs(a.v), m)}
              </b>{" "}
              {a.l}
              {a.destino === "basico" && (
                <span className="text-muted-foreground"> · afecta el básico</span>
              )}
              {a.por && (
                <span className="block text-[10.5px] text-muted-foreground">por {a.por}</span>
              )}
            </span>
            {!bloqueada && !abierto && (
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
        {abierto ? (
          <Nota>Los ajustes se registran al cerrar el mes.</Nota>
        ) : cerrada(fila) ? (
          <Nota>
            La liquidación está {fila.estado}.
            {esAdmin && fila.estado === "aprobada"
              ? " Revierte la aprobación para cambiar ajustes o asistencia."
              : ""}
          </Nota>
        ) : !puedeAprobar ? null : (
          <div className="space-y-2 rounded-lg border p-3">
            <Input
              aria-label="Motivo del ajuste"
              placeholder="Motivo (obligatorio, queda registrado)"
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
              <select
                aria-label="Afecta"
                value={destino}
                onChange={(e) => setDestino(e.target.value as "comision" | "basico")}
                className={cn(selectClase, "text-xs")}
              >
                <option value="comision">Afecta la comisión</option>
                <option value="basico">Afecta el básico</option>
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
              {agregar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Guardar ajuste
            </Button>
          </div>
        )}
      </div>
      {revertir && (
        <TextoDialog
          titulo={`Revertir aprobación de ${fila.userName}`}
          descripcion="Se anulan sus asientos en Administración y su cuenta por pagar en Caja. Vuelve a «Por aprobar»."
          placeholder="Motivo (obligatorio)"
          boton="Revertir"
          ocupado={revertirM.isPending}
          onCerrar={() => setRevertir(false)}
          onConfirmar={(t) => revertirM.mutate(t)}
        />
      )}
    </div>
  );
}

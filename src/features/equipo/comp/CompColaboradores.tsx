"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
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
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  type AreaV2,
  aplicarCondicionesArea,
  type CompConfig,
  type CompOpciones,
  getCompColaboradores,
  getCompOpciones,
  getCompReglas,
  guardarCompColaborador,
  type Operador,
  quitarCompColaborador,
  type Regla,
  simularComp,
} from "@/services/equipoCompService";
import { Avatar, errorTexto, PeriodoSelect, Seccion, usePersonasEmpresa, Vacio } from "../EquipoUi";
import { formatPeriodo } from "../equipoFormat";
import {
  AlcanceSelect,
  Cumpl,
  Desglose,
  Escalera,
  Monto,
  Nota,
  NumInput,
  Paso,
  selectClase,
  TramosEditor,
  tonoCumpl,
} from "./CompUi";
import {
  AREAS,
  configDefecto,
  efectoConMonto,
  OPS_LABEL,
  PLANTILLAS,
  PRESETS,
  soles,
  TOPES,
  valorKpi,
} from "./compFormat";

export const COMP_KEYS = {
  opciones: ["equipo", "comp", "opciones"] as const,
  reglas: ["equipo", "comp", "reglas"] as const,
  colaboradores: ["equipo", "comp", "colaboradores"] as const,
  liquidacion: (periodo: string) => ["equipo", "comp", "liquidacion", periodo] as const,
  mi: (periodo: string, userId?: string) =>
    ["equipo", "comp", "mi", periodo, userId ?? "yo"] as const,
};

export function useCompOpciones() {
  return useQuery({
    queryKey: COMP_KEYS.opciones,
    queryFn: getCompOpciones,
    staleTime: 5 * 60_000,
  });
}

function useDebounced<T>(valor: T, ms: number) {
  const [v, setV] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setV(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return v;
}

interface Item {
  userId: string;
  userName: string;
  config: CompConfig;
  nuevo?: boolean;
}

/** Configuración de colaboradores (mockup Comisiones v2): cómo gana cada persona, con simulación al lado. */
export function CompColaboradores() {
  const qc = useQueryClient();
  const op = useCompOpciones();
  const cols = useQuery({ queryKey: COMP_KEYS.colaboradores, queryFn: getCompColaboradores });
  const [nuevos, setNuevos] = useState<Item[]>([]);
  const [filtro, setFiltro] = useState<"todas" | AreaV2>("todas");
  const [sel, setSel] = useState<string | null>(null);
  const [nuevoAbierto, setNuevoAbierto] = useState(false);

  const items: Item[] = useMemo(
    () => [
      ...(cols.data ?? []).map((c) => ({
        userId: c.userId,
        userName: c.userName,
        config: c.config,
      })),
      ...nuevos.filter((n) => !(cols.data ?? []).some((c) => c.userId === n.userId)),
    ],
    [cols.data, nuevos],
  );
  const visibles = items.filter((i) => filtro === "todas" || i.config.area === filtro);
  const actual = items.find((i) => i.userId === sel) ?? visibles[0] ?? null;

  if (op.isLoading || cols.isLoading) return <Skeleton className="h-96 w-full rounded-xl" />;
  if (op.isError || !op.data)
    return <Vacio texto={errorTexto(op.error, "No se pudieron leer las opciones.")} />;
  if (cols.isError)
    return <Vacio texto={errorTexto(cols.error, "No se pudo leer la configuración.")} />;
  const o = op.data;

  return (
    <div className="space-y-4">
      <Seccion>
        <div
          className="inline-flex flex-wrap gap-1 rounded-lg bg-muted p-[3px]"
          role="tablist"
          aria-label="Área"
        >
          {(["todas", ...AREAS] as const).map((a) => (
            <button
              key={a}
              type="button"
              role="tab"
              aria-selected={filtro === a}
              onClick={() => setFiltro(a)}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium",
                filtro === a
                  ? "bg-background text-primary shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {a === "todas" ? "Todas" : o.areas[a].label}{" "}
              {a !== "todas" && (
                <span className="text-xs text-muted-foreground">
                  {items.filter((i) => i.config.area === a).length}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {visibles.map((i) => (
            <button
              key={i.userId}
              type="button"
              aria-pressed={actual?.userId === i.userId}
              onClick={() => setSel(i.userId)}
              className={cn(
                "flex items-center gap-2 rounded-lg border px-3 py-1.5 text-left",
                actual?.userId === i.userId
                  ? "border-primary bg-primary/5"
                  : "border-border hover:border-primary/50",
              )}
            >
              <Avatar nombre={i.userName} />
              <span className="leading-tight">
                <b className="block text-sm">{i.userName.split(/[\s@]/)[0]}</b>
                <small className="text-[11px] text-muted-foreground">
                  {o.areas[i.config.area].label}
                  {i.config.cargo ? ` · ${i.config.cargo}` : ""}
                  {i.nuevo ? " · sin guardar" : ""}
                </small>
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setNuevoAbierto(true)}
            className="flex items-center gap-1 rounded-lg border border-dashed border-primary px-3 py-1.5 text-sm font-semibold text-primary"
          >
            <Plus className="h-4 w-4" /> Colaborador
          </button>
        </div>
      </Seccion>

      {actual ? (
        <Editor
          key={actual.userId}
          item={actual}
          op={o}
          onGuardado={() => {
            setNuevos((n) => n.filter((x) => x.userId !== actual.userId));
            qc.invalidateQueries({ queryKey: ["equipo", "comp"] });
          }}
          onQuitado={() => {
            setNuevos((n) => n.filter((x) => x.userId !== actual.userId));
            setSel(null);
            qc.invalidateQueries({ queryKey: ["equipo", "comp"] });
          }}
        />
      ) : (
        <Vacio texto="Aún no configuraste a nadie. Usa «+ Colaborador» para elegir cómo gana cada persona." />
      )}

      <NuevoColaborador
        open={nuevoAbierto}
        onOpenChange={setNuevoAbierto}
        op={o}
        ocupados={items.map((i) => i.userId)}
        onCrear={(item) => {
          setNuevos((n) => [...n.filter((x) => x.userId !== item.userId), item]);
          setFiltro("todas");
          setSel(item.userId);
        }}
      />
    </div>
  );
}

function Editor({
  item,
  op,
  onGuardado,
  onQuitado,
}: {
  item: Item;
  op: CompOpciones;
  onGuardado: () => void;
  onQuitado: () => void;
}) {
  const [c, setC] = useState<CompConfig>(item.config);
  const [verTodos, setVerTodos] = useState(false);
  const [plantillas, setPlantillas] = useState(false);
  const [confirmarQuitar, setConfirmarQuitar] = useState(false);
  const [periodo, setPeriodo] = useState(op.periodoActual);
  const reglas = useQuery({ queryKey: COMP_KEYS.reglas, queryFn: getCompReglas });
  const upd = (fn: (x: CompConfig) => CompConfig) => setC((prev) => fn(structuredClone(prev)));
  const sucio = JSON.stringify(c) !== JSON.stringify(item.config) || !!item.nuevo;
  const A = op.areas[c.area];

  const debounced = useDebounced(c, 400);
  const sim = useQuery({
    queryKey: ["equipo", "comp", "sim", item.userId, periodo, JSON.stringify(debounced)],
    queryFn: () => simularComp(item.userId, debounced, periodo),
    placeholderData: keepPreviousData,
  });
  const fila = sim.data?.fila;
  const r = fila?.resultado;

  const guardar = useMutation({
    mutationFn: () => guardarCompColaborador(item.userId, item.userName, c),
    onSuccess: () => {
      toast.success(`Configuración de ${item.userName} guardada`);
      onGuardado();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo guardar.")),
  });
  const quitar = useMutation({
    mutationFn: () => quitarCompColaborador(item.userId),
    onSuccess: () => {
      toast.success("Colaborador quitado de Comisiones");
      onQuitado();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo quitar.")),
  });
  const aplicarArea = useMutation({
    mutationFn: () => aplicarCondicionesArea(c.area, c.rules),
    onSuccess: (res) =>
      toast.success(`Condiciones copiadas a ${res.actualizados} colaboradores de ${A.label}`),
    onError: (e) => toast.error(errorTexto(e, "No se pudo aplicar al área.")),
  });

  const cambiarArea = (area: AreaV2) =>
    upd((x) => {
      const bases = op.areas[area].bases;
      const base = bases[bases.length - 1];
      x.area = area;
      if (!bases.includes(x.unidad.base)) x.unidad.base = base;
      if (!bases.includes(x.vol.base)) x.vol.base = base;
      return x;
    });

  const kpiKeys = Object.keys(op.kpis).filter(
    (k) => verTodos || op.kpis[k].areas.includes(c.area) || c.kpis[k]?.on,
  );
  const fmExtra = r && r.fm < 1;
  let n = 0;
  const siguientePaso = () => {
    n += 1;
    return n;
  };
  const primerNombre = item.userName.split(/[\s@]/)[0];

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <Seccion>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Avatar nombre={item.userName} size={40} />
            <div>
              <p className="font-montserrat text-lg font-bold">{item.userName}</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <select
                  aria-label="Área"
                  value={c.area}
                  onChange={(e) => cambiarArea(e.target.value as AreaV2)}
                  className={cn(selectClase, "h-7 text-xs")}
                >
                  {AREAS.map((a) => (
                    <option key={a} value={a}>
                      Área: {op.areas[a].label}
                    </option>
                  ))}
                </select>
                <Input
                  aria-label="Cargo"
                  placeholder="Cargo"
                  value={c.cargo}
                  onChange={(e) => {
                    const v = e.target.value;
                    upd((x) => ({ ...x, cargo: v }));
                  }}
                  className="h-7 w-40 text-xs"
                />
                <Badge variant="success">{comoGanaTexto(c, op)}</Badge>
              </div>
            </div>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={() => setPlantillas(true)}>
            Usar plantilla de {A.label}
          </Button>
        </div>

        {c.area === "courier" && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Courier de los pedidos:</span>
            <select
              aria-label="Courier"
              value={c.courier ?? ""}
              onChange={(e) => {
                const v = e.target.value || null;
                upd((x) => ({ ...x, courier: v }));
              }}
              className={selectClase}
            >
              <option value="">Elige el courier…</option>
              {[...new Set([...(c.courier ? [c.courier] : []), ...op.couriers])].map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="mt-3">
          <Paso n={siguientePaso()} titulo="Pago base">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">Sueldo básico</p>
                <p className="text-xs text-muted-foreground">
                  Apágalo para quien solo gana por comisión (vendedoras a comisión, courier
                  tercero).
                </p>
              </div>
              <div className="flex items-center gap-3">
                {c.basico.on && (
                  <Monto
                    ariaLabel="Sueldo básico"
                    value={c.basico.monto}
                    onChange={(v) => upd((x) => ({ ...x, basico: { ...x.basico, monto: v } }))}
                  />
                )}
                <Switch
                  aria-label="Sueldo básico"
                  checked={c.basico.on}
                  onCheckedChange={(on) => upd((x) => ({ ...x, basico: { ...x.basico, on } }))}
                />
              </div>
            </div>
          </Paso>

          <Paso
            n={siguientePaso()}
            titulo="¿Cómo gana su comisión?"
            extra={
              <span className="text-xs font-normal text-muted-foreground">
                — puedes combinar varias
              </span>
            }
          >
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {(
                [
                  ["kpi", "Bono por KPIs", "% de cumplimiento con escala de tramos."],
                  [
                    "unidad",
                    `Pago por ${A.unidad}`,
                    c.area === "ventas"
                      ? "S/ por pedido + por producto adicional + upsell."
                      : `S/ por cada ${A.unidad}.`,
                  ],
                  ["vol", "Bono por volumen", `Monto fijo al llegar a X ${A.unidad}s en el mes.`],
                  [
                    "pct",
                    "% sobre facturación",
                    "Un % de lo vendido: propio, de toda la tienda o de algunas tiendas.",
                  ],
                ] as const
              ).map(([k, t, d]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={c.comp[k]}
                  onClick={() => upd((x) => ({ ...x, comp: { ...x.comp, [k]: !x.comp[k] } }))}
                  className={cn(
                    "rounded-lg border p-3 text-left transition-colors",
                    c.comp[k]
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-primary/50",
                  )}
                >
                  <span
                    className={cn(
                      "mb-1 inline-flex h-4 w-4 items-center justify-center rounded border text-[10px]",
                      c.comp[k]
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-input",
                    )}
                  >
                    {c.comp[k] ? "✓" : ""}
                  </span>
                  <b className="block text-sm">{t}</b>
                  <small className="text-xs text-muted-foreground">{d}</small>
                </button>
              ))}
            </div>
            {!Object.values(c.comp).some(Boolean) && (
              <Nota className="mt-3">
                Sin componentes: solo cobra su básico. Igual puede tener metas para ver su avance.
              </Nota>
            )}
          </Paso>

          {c.comp.kpi && (
            <>
              <Paso n={siguientePaso()} titulo={`KPIs y meta del mes · ${A.label}`}>
                <div className="mb-3 flex flex-wrap items-center gap-4">
                  <div className="inline-flex rounded-lg border bg-muted p-[3px]">
                    {(["simple", "ponderado"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={c.calc === m}
                        onClick={() => upd((x) => ({ ...x, calc: m }))}
                        className={cn(
                          "rounded-md px-3 py-1 text-xs font-semibold",
                          c.calc === m
                            ? "bg-background text-primary shadow-sm"
                            : "text-muted-foreground",
                        )}
                      >
                        {m === "simple" ? "Promedio simple" : "Ponderado por peso"}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    Tope por KPI
                    <select
                      value={c.tope}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        upd((x) => ({ ...x, tope: v }));
                      }}
                      className={cn(selectClase, "h-8 text-xs")}
                    >
                      {TOPES.map((t) => (
                        <option key={t} value={t}>
                          {t ? `${t}%` : "Sin tope"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={verTodos}
                      onChange={(e) => setVerTodos(e.target.checked)}
                    />
                    Ver KPIs de otras áreas
                  </label>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-muted-foreground">
                        <th className="w-10 py-1" />
                        <th className="py-1 font-medium">KPI</th>
                        <th className="py-1 font-medium">Se mide sobre</th>
                        <th className="py-1 font-medium">Meta</th>
                        <th className="py-1 font-medium">Sentido</th>
                        {c.calc === "ponderado" && <th className="py-1 font-medium">Peso</th>}
                        <th className="py-1 font-medium">
                          Real {fila ? formatPeriodo(periodo).split(" ")[0] : ""}
                        </th>
                        <th className="py-1 font-medium">Cumpl.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {kpiKeys.map((k) => {
                        const def = op.kpis[k];
                        const kc = c.kpis[k];
                        const row = r?.kpiRows.find((x) => x.k === k);
                        const real = fila?.real.kpi[k];
                        const setK = (patch: Partial<typeof kc>) =>
                          upd((x) => ({
                            ...x,
                            kpis: { ...x.kpis, [k]: { ...x.kpis[k], ...patch } },
                          }));
                        return (
                          <tr key={k} className={cn("border-t align-top", !kc.on && "opacity-55")}>
                            <td className="py-2">
                              <Switch
                                aria-label={def.label}
                                checked={kc.on}
                                onCheckedChange={(on) => setK({ on })}
                              />
                            </td>
                            <td className="py-2 pr-2">
                              <span className="font-medium">{def.label}</span>{" "}
                              {!def.areas.includes(c.area) && (
                                <Badge variant="secondary" className="text-[10px]">
                                  {op.areas[def.areas[0]].label}
                                </Badge>
                              )}
                              <span className="block text-[11px] text-muted-foreground">
                                {def.fuente}
                              </span>
                            </td>
                            <td className="py-2 pr-2">
                              {def.scope ? (
                                <AlcanceSelect
                                  op={op}
                                  scope={kc.scope}
                                  tiendas={kc.tiendas}
                                  onChange={(scope, tiendas) => setK({ scope, tiendas })}
                                />
                              ) : (
                                <span className="text-xs text-muted-foreground">Lo suyo</span>
                              )}
                            </td>
                            <td className="py-2 pr-2">
                              {def.unidad === "S/" ? (
                                <Monto
                                  ariaLabel={`Meta ${def.label}`}
                                  value={kc.meta}
                                  onChange={(v) => setK({ meta: v })}
                                />
                              ) : (
                                <span className="flex items-center gap-1">
                                  <NumInput
                                    ariaLabel={`Meta ${def.label}`}
                                    step={0.1}
                                    value={kc.meta}
                                    onChange={(v) => setK({ meta: v })}
                                  />
                                  <span className="text-[11px] text-muted-foreground">
                                    {def.unidad === "%" ? "%" : def.unidad}
                                  </span>
                                </span>
                              )}
                              {kc.on &&
                                row?.metaEf !== null &&
                                row?.meta &&
                                row?.metaEf !== undefined &&
                                Math.abs(row.metaEf - row.meta) > 0.01 && (
                                  <span className="block text-[10.5px] text-yellow-700">
                                    Ajustada: {valorKpi(Math.round(row.metaEf), def.unidad)}
                                  </span>
                                )}
                            </td>
                            <td className="py-2 pr-2 text-xs">
                              <span
                                className={def.dir === "up" ? "text-green-700" : "text-red-700"}
                              >
                                {def.dir === "up" ? "↑ más" : "↓ menos"}
                              </span>
                            </td>
                            {c.calc === "ponderado" && (
                              <td className="py-2 pr-2">
                                <NumInput
                                  ariaLabel={`Peso ${def.label}`}
                                  value={kc.peso}
                                  onChange={(v) => setK({ peso: v })}
                                  className="w-14"
                                />
                              </td>
                            )}
                            <td className="py-2 pr-2 text-xs">
                              {fila ? valorKpi(real, def.unidad) : "…"}
                            </td>
                            <td className="py-2">
                              {kc.on ? (
                                <Cumpl p={row?.p ?? null} />
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      <tr className="border-t">
                        <td
                          colSpan={c.calc === "ponderado" ? 7 : 6}
                          className="py-2 text-right font-semibold"
                        >
                          Cumplimiento total
                        </td>
                        <td className={cn("py-2 text-base font-bold", tonoCumpl(r?.cumpl).texto)}>
                          {r?.cumpl === null || r?.cumpl === undefined
                            ? "—"
                            : `${r.cumpl.toFixed(2)}%`}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                {fmExtra && fila && reglas.data && (
                  <Nota className="mt-3">
                    Metas de cantidad ajustadas ×{r.fm.toFixed(2)}: trabajó {fila.asistencia.dias}{" "}
                    de {reglas.data.lab} días
                    {fila.asistencia.aus
                      ? ` y ${fila.asistencia.aus} días de ${fila.asistencia.ausTipo.toLowerCase()}`
                      : ""}
                    . Los % no se ajustan. (Reglas generales → Prorrateo)
                  </Nota>
                )}
                {c.area === "marketing" && (
                  <Nota tono="blue" className="mt-3">
                    «Se mide sobre» define qué suma: <b>lo suyo</b>, <b>toda la tienda</b> (todos
                    los vendedores) o <b>solo algunas tiendas</b>. La pauta de Meta solo se reparte
                    por tienda si la empresa tiene una sola.
                  </Nota>
                )}
                {!!fila?.sinDato.length && (
                  <Nota tono="amber" className="mt-3">
                    Powip aún no guarda {fila.sinDato.join(", ")}: esos KPIs salen «sin dato» y no
                    entran al promedio.
                  </Nota>
                )}
              </Paso>
              <Paso n={siguientePaso()} titulo="Escala del bono por KPIs">
                <TramosEditor
                  tramos={c.tramos}
                  unidad="%"
                  etiqueta="Si cumple desde"
                  onChange={(tramos) => upd((x) => ({ ...x, tramos }))}
                />
                <Nota tono="blue" className="mt-2">
                  Se paga el tramo más alto alcanzado; no se suman. Debajo del más bajo: S/ 0.
                </Nota>
              </Paso>
            </>
          )}

          {c.comp.unidad && (
            <Paso n={siguientePaso()} titulo={`Pago por ${A.unidad}`}>
              <div className="grid gap-4 sm:grid-cols-3">
                <Campo label={`Por cada ${A.unidad}`}>
                  <Monto
                    step={0.5}
                    value={c.unidad.monto}
                    onChange={(v) => upd((x) => ({ ...x, unidad: { ...x.unidad, monto: v } }))}
                  />
                </Campo>
                {c.area === "ventas" ? (
                  <>
                    <Campo
                      label="Por producto adicional"
                      ayuda="Cada unidad después de la 1ra del pedido."
                    >
                      <Monto
                        step={0.5}
                        value={c.unidad.adic}
                        onChange={(v) => upd((x) => ({ ...x, unidad: { ...x.unidad, adic: v } }))}
                      />
                    </Campo>
                    <Campo label="Por upsell">
                      <div className="flex gap-2">
                        <select
                          aria-label="Tipo de upsell"
                          value={c.unidad.upTipo}
                          onChange={(e) => {
                            const v = e.target.value as "pct" | "monto";
                            upd((x) => ({ ...x, unidad: { ...x.unidad, upTipo: v } }));
                          }}
                          className={selectClase}
                        >
                          <option value="pct">% del upsell</option>
                          <option value="monto">S/ por upsell</option>
                        </select>
                        <NumInput
                          ariaLabel="Valor upsell"
                          step={0.5}
                          value={c.unidad.upVal}
                          onChange={(v) =>
                            upd((x) => ({ ...x, unidad: { ...x.unidad, upVal: v } }))
                          }
                        />
                      </div>
                    </Campo>
                  </>
                ) : (
                  <Campo label="Mínimo para cobrar" ayuda="0 = cobra desde la primera.">
                    <NumInput
                      value={c.unidad.minN}
                      onChange={(v) => upd((x) => ({ ...x, unidad: { ...x.unidad, minN: v } }))}
                    />
                  </Campo>
                )}
              </div>
              {c.area === "courier" && (
                <div className="mt-3 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">Tarifa por zona</p>
                      <p className="text-xs text-muted-foreground">
                        Pagar distinto según la zona de venta del pedido (Lima, Callao, provincia).
                      </p>
                    </div>
                    <Switch
                      aria-label="Tarifa por zona"
                      checked={c.unidad.porZona}
                      onCheckedChange={(on) =>
                        upd((x) => ({ ...x, unidad: { ...x.unidad, porZona: on } }))
                      }
                    />
                  </div>
                  {c.unidad.porZona && (
                    <div className="max-w-lg space-y-2">
                      {c.unidad.zonas.map((z, i) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: filas editables en orden
                        <div key={i} className="flex items-center gap-2">
                          <Input
                            aria-label="Zona"
                            value={z.z}
                            onChange={(e) => {
                              const v = e.target.value;
                              upd((x) => {
                                x.unidad.zonas[i].z = v;
                                return x;
                              });
                            }}
                            className="h-9 w-44"
                          />
                          <Monto
                            step={0.5}
                            value={z.monto}
                            onChange={(v) =>
                              upd((x) => {
                                x.unidad.zonas[i].monto = v;
                                return x;
                              })
                            }
                          />
                          <span className="text-xs text-muted-foreground">
                            {fila?.real.zonas?.[z.z] ?? 0} entregas
                          </span>
                          <button
                            type="button"
                            aria-label="Quitar zona"
                            onClick={() =>
                              upd((x) => {
                                x.unidad.zonas.splice(i, 1);
                                return x;
                              })
                            }
                            className="text-muted-foreground hover:text-destructive"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          upd((x) => {
                            x.unidad.zonas.push({ z: "", monto: x.unidad.monto });
                            return x;
                          })
                        }
                      >
                        <Plus className="h-3.5 w-3.5" /> Agregar zona
                      </Button>
                      {fila?.real.zonas && Object.keys(fila.real.zonas).length > 0 && (
                        <p className="text-[11px] text-muted-foreground">
                          Zonas de sus pedidos: {Object.keys(fila.real.zonas).join(", ")}
                        </p>
                      )}
                    </div>
                  )}
                  <p className="text-[11.5px] text-muted-foreground">
                    {reglas.data?.liquidado
                      ? "Solo se pagan entregas con la cobranza ya liquidada (Reglas generales)."
                      : "Se pagan todas las entregas, aunque no haya liquidado."}
                  </p>
                </div>
              )}
              {A.bases.length > 1 ? (
                <Campo label="¿Qué cuenta?" className="mt-3">
                  <div className="inline-flex flex-wrap rounded-lg border bg-muted p-[3px]">
                    {A.bases.map((b) => (
                      <button
                        key={b}
                        type="button"
                        aria-pressed={c.unidad.base === b}
                        onClick={() => upd((x) => ({ ...x, unidad: { ...x.unidad, base: b } }))}
                        className={cn(
                          "rounded-md px-3 py-1 text-xs font-semibold",
                          c.unidad.base === b
                            ? "bg-background text-primary shadow-sm"
                            : "text-muted-foreground",
                        )}
                      >
                        {op.bases[b]}
                        {b === "entregado" ? " (recomendado COD)" : ""}
                      </button>
                    ))}
                  </div>
                </Campo>
              ) : (
                <p className="mt-3 text-[11.5px] text-muted-foreground">
                  Cuenta: <b>{op.bases[c.unidad.base]}</b>
                </p>
              )}
            </Paso>
          )}

          {c.comp.vol && (
            <Paso n={siguientePaso()} titulo="Bono por volumen">
              <TramosEditor
                tramos={c.vol.tramos}
                unidad={`${A.unidad}s`}
                etiqueta="Si llega a"
                onChange={(tramos) => upd((x) => ({ ...x, vol: { ...x.vol, tramos } }))}
              />
              {fmExtra && r.vTramos.length > 0 && (
                <Nota className="mt-2">
                  Este mes los tramos se ajustan ×{r.fm.toFixed(2)}:{" "}
                  {r.vTramos.map((t) => `${t.orig} → ${t.min}`).join(" · ")}.
                </Nota>
              )}
              <Nota tono="blue" className="mt-2">
                Ej.: courier con ≥250 entregas cobra S/ 100; con ≥300, S/ 200. Se combina con
                reglas: «si la cobranza no está al 100%, pierde este bono».
              </Nota>
            </Paso>
          )}

          {c.comp.pct && (
            <Paso n={siguientePaso()} titulo="% sobre facturación">
              <div className="flex flex-wrap items-start gap-6">
                <Campo label="Porcentaje">
                  <span className="flex items-center gap-1">
                    <NumInput
                      step={0.1}
                      value={c.pct.pct}
                      onChange={(v) => upd((x) => ({ ...x, pct: { ...x.pct, pct: v } }))}
                    />
                    <span className="text-xs text-muted-foreground">%</span>
                  </span>
                </Campo>
                <Campo label="Sobre la facturación de">
                  <AlcanceSelect
                    op={op}
                    scope={c.pct.scope}
                    tiendas={c.pct.tiendas}
                    onChange={(scope, tiendas) =>
                      upd((x) => ({ ...x, pct: { ...x.pct, scope, tiendas } }))
                    }
                  />
                </Campo>
                <Campo label="Base del mes">
                  <b className="text-base">{r ? soles(r.pctBase) : "…"}</b>
                  <span className="block text-[11px] text-muted-foreground">
                    = {r ? soles(r.before.pct) : "…"} de comisión
                  </span>
                </Campo>
              </div>
            </Paso>
          )}

          <Paso n={siguientePaso()} titulo="Condiciones y reglas del negocio">
            <p className="text-xs text-muted-foreground">
              Cada negocio pone las suyas. Se revisan al cierre, antes de aprobar.
            </p>
            <div className="my-3 flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.n}
                  type="button"
                  onClick={() => upd((x) => ({ ...x, rules: [...x.rules, { ...p.r }] }))}
                  className="rounded-full border border-dashed px-2.5 py-1 text-xs text-muted-foreground hover:border-primary hover:text-primary"
                >
                  + {p.n}
                </button>
              ))}
              <button
                type="button"
                onClick={() =>
                  upd((x) => ({
                    ...x,
                    rules: [...x.rules, { cond: "cumpl", op: "<", val: 70, ef: "desc_pct", m: 10 }],
                  }))
                }
                className="rounded-full border border-dashed px-2.5 py-1 text-xs text-muted-foreground hover:border-primary hover:text-primary"
              >
                + Regla personalizada
              </button>
            </div>
            <div className="space-y-2">
              {c.rules.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  Sin condiciones: cobra todo lo que genere.
                </p>
              )}
              {c.rules.map((ru, i) => {
                const hit = r?.rulesHit.find((x) => x.i === i);
                const setR = (patch: Partial<Regla>) =>
                  upd((x) => {
                    x.rules[i] = { ...x.rules[i], ...patch };
                    return x;
                  });
                return (
                  <div
                    // biome-ignore lint/suspicious/noArrayIndexKey: reglas en orden; el cálculo las identifica por índice
                    key={i}
                    className={cn(
                      "flex flex-wrap items-center gap-2 rounded-lg border p-2 text-sm",
                      hit && "border-red-300 bg-red-50/60 dark:border-red-900 dark:bg-red-950/30",
                    )}
                  >
                    <span className="text-xs font-semibold text-muted-foreground">Si</span>
                    <select
                      aria-label="Condición"
                      value={ru.cond}
                      onChange={(e) => setR({ cond: e.target.value })}
                      className={cn(selectClase, "h-8 text-xs")}
                    >
                      {Object.entries(op.condiciones).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Operador"
                      value={ru.op}
                      onChange={(e) => setR({ op: e.target.value as Operador })}
                      className={cn(selectClase, "h-8 text-xs")}
                    >
                      {op.operadores.map((k) => (
                        <option key={k} value={k}>
                          {OPS_LABEL[k]}
                        </option>
                      ))}
                    </select>
                    <NumInput
                      ariaLabel="Valor"
                      value={ru.val}
                      onChange={(v) => setR({ val: v })}
                      className="h-8 w-16"
                    />
                    <span className="text-xs font-semibold text-muted-foreground">→</span>
                    <select
                      aria-label="Efecto"
                      value={ru.ef}
                      onChange={(e) => setR({ ef: e.target.value })}
                      className={cn(selectClase, "h-8 text-xs")}
                    >
                      {Object.entries(op.efectos).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                    {efectoConMonto(ru.ef) && (
                      <>
                        <NumInput
                          ariaLabel="Monto del efecto"
                          value={ru.m}
                          onChange={(v) => setR({ m: v })}
                          className="h-8 w-16"
                        />
                        <span className="text-xs text-muted-foreground">
                          {ru.ef === "desc_pct" ? "%" : "S/"}
                        </span>
                      </>
                    )}
                    {hit && (
                      <Badge variant="error" className="ml-auto">
                        Se activó en {formatPeriodo(periodo).split(" ")[0]} · −{soles(hit.lost)}
                      </Badge>
                    )}
                    <button
                      type="button"
                      aria-label="Quitar condición"
                      onClick={() =>
                        upd((x) => {
                          x.rules.splice(i, 1);
                          return x;
                        })
                      }
                      className={cn(
                        "text-muted-foreground hover:text-destructive",
                        !hit && "ml-auto",
                      )}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <span className="text-muted-foreground">
                Asistencia de {formatPeriodo(periodo).split(" ")[0]}:
              </span>
              {fila ? (
                <>
                  <Badge variant={fila.asistencia.inj ? "error" : "secondary"}>
                    {fila.asistencia.inj} faltas inj.
                  </Badge>
                  <Badge variant="secondary">{fila.asistencia.jus} justificadas</Badge>
                  <Badge variant="secondary">{fila.asistencia.tard} tardanzas</Badge>
                  <span className="text-[11px] text-muted-foreground">
                    ·{" "}
                    {fila.asistenciaConfirmada
                      ? "registrada en Comisiones"
                      : "se registra al cierre en Comisiones"}
                  </span>
                </>
              ) : (
                <span className="text-muted-foreground">…</span>
              )}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="ml-auto"
                disabled={aplicarArea.isPending}
                onClick={() => aplicarArea.mutate()}
              >
                Aplicar a toda el área
              </Button>
            </div>
          </Paso>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
            {!item.nuevo &&
              (confirmarQuitar ? (
                <>
                  <span className="mr-auto text-xs text-muted-foreground">
                    ¿Quitar a {primerNombre} de Comisiones? Su historial aprobado se conserva.
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setConfirmarQuitar(false)}
                  >
                    No
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={quitar.isPending}
                    onClick={() => quitar.mutate()}
                  >
                    Sí, quitar
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="mr-auto text-destructive"
                  onClick={() => setConfirmarQuitar(true)}
                >
                  Quitar de Comisiones
                </Button>
              ))}
            <Button
              type="button"
              variant="ghost"
              disabled={!sucio}
              onClick={() => setC(item.config)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={!sucio || guardar.isPending}
              onClick={() => guardar.mutate()}
            >
              {guardar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Guardar cambios
            </Button>
          </div>
        </div>
      </Seccion>

      <div className="space-y-4">
        <Seccion>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-montserrat text-sm font-bold">Simulación</h3>
            <PeriodoSelect value={periodo} onChange={setPeriodo} />
          </div>
          <p className="mb-3 mt-1 text-xs text-muted-foreground">
            Con los pedidos reales de {formatPeriodo(periodo)}. Cambia metas, montos o reglas y mira
            cuánto cobraría.
          </p>
          {sim.isError && <Nota tono="red">{errorTexto(sim.error, "No se pudo simular.")}</Nota>}
          {!fila && sim.isLoading && <Skeleton className="h-40 w-full" />}
          {fila && reglas.data && (
            <div className={cn(sim.isFetching && "opacity-60")}>
              <p className="text-[11px] font-semibold tracking-wide text-muted-foreground">
                TOTAL A PAGAR
              </p>
              <p className="font-montserrat text-3xl font-bold text-primary">
                {soles(fila.resultado.total)}
              </p>
              <div className="mt-3">
                <Desglose fila={fila} reglas={reglas.data} />
              </div>
              <Escalera config={fila.config} resultado={fila.resultado} />
              {c.comp.vol && fila.resultado.vNext && (
                <Nota tono="blue" className="mt-2">
                  Le faltaron{" "}
                  <b>
                    {fila.resultado.vNext.min - fila.resultado.vN} {A.unidad}s
                  </b>{" "}
                  para el bono de {soles(fila.resultado.vNext.monto)}.
                </Nota>
              )}
            </div>
          )}
        </Seccion>
        <Seccion titulo={`Lo que verá ${primerNombre}`}>
          <div className="space-y-1 text-xs leading-relaxed">
            {c.comp.kpi && <p>🟢 Sus KPIs con % de cumplimiento y su tramo</p>}
            {c.comp.unidad && <p>🟢 Cuánto lleva por {A.unidad}</p>}
            {c.comp.vol && <p>🟢 Cuánto le falta para el bono por volumen</p>}
            {c.comp.pct && <p>🟢 La facturación sobre la que cobra su %</p>}
            {c.rules.length > 0 && <p>🟢 Sus condiciones y si está en riesgo de perder el bono</p>}
            {Object.values(c.comp).some(Boolean) ? (
              <p>🟢 Comisión estimada hasta que la apruebes</p>
            ) : (
              <p>⚪ Solo su básico; no ve comisión</p>
            )}
          </div>
        </Seccion>
      </div>

      <Dialog open={plantillas} onOpenChange={setPlantillas}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Plantillas de {A.label}</DialogTitle>
            <DialogDescription>
              Reemplaza cómo gana este colaborador. Luego ajustas metas y montos.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {PLANTILLAS[c.area].map((t) => (
              <button
                key={t.nombre}
                type="button"
                onClick={() => {
                  setC((prev) => t.aplicar(structuredClone(prev), op));
                  setPlantillas(false);
                  toast.success("Plantilla aplicada — revisa metas y guarda");
                }}
                className="block w-full rounded-lg border p-3 text-left hover:border-primary"
              >
                <b className="text-sm">{t.nombre}</b>
                <span className="mt-0.5 block text-xs text-muted-foreground">{t.detalle}</span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function comoGanaTexto(c: CompConfig, op: CompOpciones) {
  const t: string[] = [];
  if (c.comp.kpi) t.push("KPIs");
  if (c.comp.unidad) t.push(`Por ${op.areas[c.area].unidad}`);
  if (c.comp.vol) t.push("Volumen");
  if (c.comp.pct) t.push("% fact.");
  return t.length ? t.join(" + ") : "Solo básico";
}

function Campo({
  label,
  ayuda,
  children,
  className,
}: {
  label: string;
  ayuda?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <p className="mb-1 text-xs font-semibold text-muted-foreground">{label}</p>
      {children}
      {ayuda && <p className="mt-1 text-[11px] text-muted-foreground">{ayuda}</p>}
    </div>
  );
}

function NuevoColaborador({
  open,
  onOpenChange,
  op,
  ocupados,
  onCrear,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  op: CompOpciones;
  ocupados: string[];
  onCrear: (item: Item) => void;
}) {
  const personas = usePersonasEmpresa(open);
  const [area, setArea] = useState<AreaV2>("ventas");
  const [userId, setUserId] = useState("");
  const [courier, setCourier] = useState("");
  const libres = (personas.data ?? []).filter((p) => p.activo && !ocupados.includes(p.userId));
  const esCourierTercero = area === "courier" && userId === "__courier";

  const crear = () => {
    const config = configDefecto(op, area);
    if (esCourierTercero) {
      if (!courier) return toast.error("Elige el courier.");
      const id = `courier:${courier}`;
      if (ocupados.includes(id)) return toast.error("Ese courier ya está configurado.");
      config.courier = courier;
      config.basico = { on: false, monto: 0 };
      onCrear({ userId: id, userName: courier, config, nuevo: true });
    } else {
      const p = libres.find((x) => x.userId === userId);
      if (!p) return toast.error("Elige un colaborador.");
      if (area === "courier") config.courier = courier || null;
      onCrear({ userId: p.userId, userName: p.nombre, config, nuevo: true });
    }
    setUserId("");
    setCourier("");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Nuevo colaborador</DialogTitle>
          <DialogDescription>
            Elige su área. Luego defines cómo gana o usas una plantilla.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">Área</span>
            <select
              value={area}
              onChange={(e) => setArea(e.target.value as AreaV2)}
              className={cn(selectClase, "w-full")}
            >
              {AREAS.map((a) => (
                <option key={a} value={a}>
                  {op.areas[a].label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">
              Colaborador
            </span>
            <select
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              className={cn(selectClase, "w-full")}
            >
              <option value="">{personas.isLoading ? "Cargando…" : "Elige…"}</option>
              {libres.map((p) => (
                <option key={p.userId} value={p.userId}>
                  {p.nombre}
                  {p.rol ? ` · ${p.rol}` : ""}
                </option>
              ))}
              {area === "courier" && (
                <option value="__courier">Courier tercero (sin usuario en Powip)</option>
              )}
            </select>
          </label>
          {area === "courier" && (
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-semibold text-muted-foreground">
                Courier de los pedidos
              </span>
              <select
                value={courier}
                onChange={(e) => setCourier(e.target.value)}
                className={cn(selectClase, "w-full")}
              >
                <option value="">Elige…</option>
                {op.couriers.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-[11px] text-muted-foreground">
                Sus entregas y rechazos salen de los pedidos con este courier.
              </span>
            </label>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" onClick={crear}>
            Continuar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

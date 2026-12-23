"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type {
  CambioHistorial,
  ColaboradorConfig,
  ComisionModo,
  ComisionTipo,
  EquipoArea,
  EquipoFuncion,
  EquipoMetrica,
  GuardarColaboradorInput,
} from "@/services/equipoService";
import {
  getColaboradores,
  getEquipoResumen,
  getHistorialCambios,
  guardarColaborador,
} from "@/services/equipoService";
import { CompColaboradores } from "./comp/CompColaboradores";
import { CompConceptos } from "./comp/CompConceptos";
import { CompHistorial } from "./comp/CompHistorial";
import { CompMetas } from "./comp/CompMetas";
import { CompReglas } from "./comp/CompReglas";
import {
  Avatar,
  EQUIPO_KEYS,
  EquipoFrame,
  errorTexto,
  PeriodoSelect,
  periodoActual,
  Seccion,
  SubTabs,
  usePersonasEmpresa,
  Vacio,
} from "./EquipoUi";
import {
  AREA_LABEL,
  areaDeRol,
  autorTexto,
  COMISION_TIPOS,
  FUNCIONES,
  formatPct,
  METRICA_CORTA,
  METRICA_LABEL,
  METRICAS,
  type PersonaEmpresa,
} from "./equipoFormat";

export interface FormColaborador {
  cuotasActivas: boolean;
  rankingVisible: boolean;
  comisionesActivas: boolean;
  metricas: EquipoMetrica[];
  metas: Partial<Record<EquipoMetrica, string>>;
  funciones: EquipoFuncion[];
  commissionType: ComisionTipo;
  commissionValue: string;
  commissionMode: ComisionModo;
}

/** Formulario a partir de lo guardado (o los valores por defecto de ms-ventas si aún no tiene configuración). */
export function formDe(cfg: ColaboradorConfig | undefined): FormColaborador {
  return {
    cuotasActivas: cfg?.cuotasActivas ?? true,
    rankingVisible: cfg?.rankingVisible ?? true,
    comisionesActivas: cfg?.comisionesActivas ?? false,
    metricas: (cfg?.metricas?.length ? cfg.metricas : ["pedidos"]) as EquipoMetrica[],
    metas: Object.fromEntries(
      Object.entries(cfg?.metas ?? {}).map(([k, v]) => [k, v ? String(v) : ""]),
    ),
    funciones: (cfg?.funciones ?? []) as EquipoFuncion[],
    commissionType: (cfg?.commissionType as ComisionTipo) ?? "pct_ventas",
    commissionValue: cfg?.commissionValue ? String(cfg.commissionValue) : "",
    commissionMode: (cfg?.commissionMode as ComisionModo) ?? "solo_meta",
  };
}

/** Cuerpo del PUT /equipo/colaboradores/:userId. */
export function inputDe(
  f: FormColaborador,
  persona: PersonaEmpresa,
  periodo: string,
  aplicarA: PersonaEmpresa[] = [],
): GuardarColaboradorInput {
  const metas: Partial<Record<EquipoMetrica, number>> = {};
  for (const m of METRICAS) metas[m] = f.metricas.includes(m) ? Number(f.metas[m]) || 0 : 0;
  return {
    periodo,
    userName: persona.nombre,
    userEmail: persona.email ?? undefined,
    roleLabel: persona.rol ?? undefined,
    area: areaDeRol(persona.rol) ?? undefined,
    cuotasActivas: f.cuotasActivas,
    rankingVisible: f.cuotasActivas && f.rankingVisible,
    comisionesActivas: f.comisionesActivas,
    metricas: f.metricas,
    funciones: f.funciones,
    commissionType: f.comisionesActivas ? f.commissionType : undefined,
    commissionValue: f.comisionesActivas ? Number(f.commissionValue) || 0 : undefined,
    commissionMode: f.commissionMode,
    metas,
    aplicarA: aplicarA.map((p) => ({
      userId: p.userId,
      userName: p.nombre,
      userEmail: p.email ?? undefined,
      roleLabel: p.rol ?? undefined,
    })),
  };
}

type TabConfig = "comisiones" | "metas" | "conceptos" | "reglas" | "config" | "historial";
const TABS_CONFIG: TabConfig[] = [
  "comisiones",
  "metas",
  "conceptos",
  "reglas",
  "config",
  "historial",
];

export function ConfiguracionScreen() {
  const [tab, setTab] = useState<TabConfig>("comisiones");
  const [periodo, setPeriodo] = useState(periodoActual);
  // Enlaces directos: /equipo/configuracion?tab=conceptos (p. ej. «Crear uno» desde el editor).
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab") as TabConfig | null;
    if (t && TABS_CONFIG.includes(t)) setTab(t);
  }, []);
  return (
    <EquipoFrame
      titulo="Configuración de colaboradores"
      descripcion="Comisiones, metas por mes, conceptos y reglas del equipo. Los cambios quedan en el historial."
      soloAdmin
      permiteAprobador
      acciones={
        tab === "config" ? <PeriodoSelect value={periodo} onChange={setPeriodo} /> : undefined
      }
    >
      {({ esAdmin }) => {
        // El aprobador ve todo en solo lectura; «Metas y funciones» (v1) es solo del administrador.
        const actual = !esAdmin && tab === "config" ? "comisiones" : tab;
        return (
          <>
            <SubTabs
              value={actual}
              onChange={setTab}
              items={[
                { id: "comisiones", label: "Colaboradores" },
                { id: "metas", label: "Metas por mes" },
                { id: "conceptos", label: "Conceptos del negocio" },
                { id: "reglas", label: "Reglas generales" },
                ...(esAdmin ? [{ id: "config" as const, label: "Metas y funciones" }] : []),
                { id: "historial", label: "Historial" },
              ]}
            />
            {actual === "comisiones" && <CompColaboradores soloLectura={!esAdmin} />}
            {actual === "metas" && <CompMetas />}
            {actual === "conceptos" && <CompConceptos soloLectura={!esAdmin} />}
            {actual === "reglas" && <CompReglas soloLectura={!esAdmin} />}
            {actual === "config" && <Configuracion periodo={periodo} />}
            {actual === "historial" && (
              <CompHistorial extra={esAdmin ? <HistorialCambios /> : undefined} />
            )}
          </>
        );
      }}
    </EquipoFrame>
  );
}

function Fila({
  titulo,
  detalle,
  children,
}: {
  titulo: string;
  detalle?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b py-2.5 last:border-b-0">
      <div className="min-w-0">
        <p className="text-sm font-bold">{titulo}</p>
        {detalle && <div className="text-xs text-muted-foreground">{detalle}</div>}
      </div>
      {children}
    </div>
  );
}

const Rotulo = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-4 mb-1.5 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
    {children}
  </p>
);

function Configuracion({ periodo }: { periodo: string }) {
  const qc = useQueryClient();
  const personas = usePersonasEmpresa();
  const colaboradores = useQuery({
    queryKey: EQUIPO_KEYS.colaboradores(periodo),
    queryFn: () => getColaboradores(periodo),
  });
  const resumen = useQuery({
    queryKey: EQUIPO_KEYS.resumen(periodo),
    queryFn: () => getEquipoResumen(periodo),
  });
  const activos = useMemo(() => (personas.data ?? []).filter((p) => p.activo), [personas.data]);
  const [userId, setUserId] = useState<string | null>(null);
  const persona = activos.find((p) => p.userId === userId) ?? activos[0];
  const cfg = colaboradores.data?.colaboradores.find((c) => c.userId === persona?.userId);
  const miembro = resumen.data?.miembros.find((m) => m.userId === persona?.userId);
  const [f, setF] = useState<FormColaborador>(() => formDe(undefined));
  const set = <K extends keyof FormColaborador>(k: K, v: FormColaborador[K]) =>
    setF((prev) => ({ ...prev, [k]: v }));

  // Al cambiar de persona o de periodo se recarga lo guardado.
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo cuando cambia la persona o llega la configuración
  useEffect(() => setF(formDe(cfg)), [persona?.userId, cfg?.updatedAt, periodo]);

  const mismoRol = activos.filter(
    (p) => p.userId !== persona?.userId && (p.rol ?? "") === (persona?.rol ?? "") && persona?.rol,
  );
  const tipo = COMISION_TIPOS.find((t) => t.id === f.commissionType) ?? COMISION_TIPOS[0];
  const configDe = (id: string) => colaboradores.data?.colaboradores.find((c) => c.userId === id);

  const guardar = useMutation({
    mutationFn: (aplicarA: PersonaEmpresa[]) =>
      guardarColaborador(
        (persona as PersonaEmpresa).userId,
        inputDe(f, persona as PersonaEmpresa, periodo, aplicarA),
      ),
    onSuccess: (r, aplicarA) => {
      toast.success(
        aplicarA.length
          ? `Configuración aplicada a ${persona?.nombre} y ${aplicarA.length} más`
          : `Configuración guardada para ${persona?.nombre}`,
      );
      qc.invalidateQueries({ queryKey: ["equipo"] });
      return r;
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo guardar la configuración.")),
  });

  const validar = () => {
    if (f.comisionesActivas && !(Number(f.commissionValue) > 0))
      return "Pon el valor de la comisión.";
    if (f.comisionesActivas && tipo.unidad === "%" && Number(f.commissionValue) > 100)
      return "El porcentaje no puede pasar de 100.";
    if (f.cuotasActivas && f.metricas.length === 0) return "Activa al menos una métrica.";
    return null;
  };
  const intentar = (aplicarA: PersonaEmpresa[] = []) => {
    const error = validar();
    if (error) return toast.error(error);
    guardar.mutate(aplicarA);
  };

  if (personas.isLoading || colaboradores.isLoading)
    return <Skeleton className="h-96 w-full rounded-xl" />;
  if (personas.isError) return <Vacio texto="No se pudo leer la lista de usuarios." />;
  if (colaboradores.isError)
    return <Vacio texto={errorTexto(colaboradores.error, "No se pudo leer la configuración.")} />;
  if (!persona) return <Vacio texto="Tu empresa aún no tiene colaboradores activos." />;

  const textoComision = f.comisionesActivas
    ? `${tipo.unidad === "%" ? `${f.commissionValue || 0} %` : `S/ ${f.commissionValue || 0}`} · ${tipo.nombre.toLowerCase()}`
    : "—";

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {activos.map((p) => {
            const c = configDe(p.userId);
            const on = p.userId === persona.userId;
            return (
              <button
                key={p.userId}
                type="button"
                aria-pressed={on}
                onClick={() => setUserId(p.userId)}
                className={cn(
                  "flex items-center gap-2 rounded-lg border bg-card px-2.5 py-1.5 text-left",
                  on ? "border-primary ring-1 ring-primary" : "hover:border-primary/40",
                )}
              >
                <Avatar nombre={p.nombre} size={22} />
                <span>
                  <span className="block text-xs font-bold">{p.nombre.split(" ")[0]}</span>
                  <span className="block text-[10px] text-muted-foreground">
                    {p.rol ?? "Sin rol"}
                  </span>
                </span>
                {!c ? (
                  <Badge variant="outline" className="text-[9px]">
                    Sin configurar
                  </Badge>
                ) : !c.cuotasActivas ? (
                  <Badge variant="secondary" className="text-[9px]">
                    Sin cuotas
                  </Badge>
                ) : !c.comisionesActivas ? (
                  <Badge variant="warning" className="text-[9px]">
                    Sin comisión
                  </Badge>
                ) : null}
              </button>
            );
          })}
        </div>

        <Seccion className="border-2 border-primary">
          <div className="mb-2 flex items-center gap-3 border-b pb-3">
            <Avatar nombre={persona.nombre} size={40} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-montserrat text-base font-bold">{persona.nombre}</p>
              <div className="mt-1 flex flex-wrap gap-1">
                <Badge variant="tag">{persona.rol ?? "Sin rol"}</Badge>
                {areaDeRol(persona.rol) && (
                  <Badge variant="secondary">
                    {AREA_LABEL[areaDeRol(persona.rol) as EquipoArea]}
                  </Badge>
                )}
                <Badge variant={f.cuotasActivas ? "success" : "outline"}>
                  Cuotas: {f.cuotasActivas ? "activas" : "inactivas"}
                </Badge>
                <Badge variant={f.comisionesActivas ? "success" : "outline"}>
                  Comisión: {f.comisionesActivas ? "activa" : "inactiva"}
                </Badge>
              </div>
            </div>
            <div className="text-right">
              <p className="text-[9px] font-bold uppercase text-muted-foreground">Avance mes</p>
              <p
                className={cn(
                  "font-montserrat text-xl font-bold",
                  f.cuotasActivas ? "text-primary" : "text-muted-foreground",
                )}
              >
                {f.cuotasActivas ? formatPct(miembro?.avance ?? null) : "—"}
              </p>
            </div>
          </div>

          <Rotulo>Cuotas</Rotulo>
          <Fila
            titulo="Activar módulo de cuotas"
            detalle="Al desactivar, no ve «Mis metas» ni aparece en rankings."
          >
            <Switch
              aria-label="Activar módulo de cuotas"
              checked={f.cuotasActivas}
              onCheckedChange={(v) => set("cuotasActivas", v)}
            />
          </Fila>
          {f.cuotasActivas && (
            <>
              <Fila
                titulo="Aparece en el ranking del equipo"
                detalle="Sus compañeros lo ven en el ranking."
              >
                <Switch
                  aria-label="Aparece en el ranking"
                  checked={f.rankingVisible}
                  onCheckedChange={(v) => set("rankingVisible", v)}
                />
              </Fila>
              <Rotulo>Métricas activas y meta del mes</Rotulo>
              {METRICAS.map((m) => {
                const on = f.metricas.includes(m);
                return (
                  <div
                    key={m}
                    className="flex items-center justify-between gap-3 border-b py-1.5 last:border-b-0"
                  >
                    <span
                      className={cn("flex-1 text-xs font-semibold", !on && "text-muted-foreground")}
                    >
                      {METRICA_LABEL[m]}
                    </span>
                    {on && (
                      <div className="flex items-center gap-1.5">
                        <Input
                          type="number"
                          min={0}
                          aria-label={`Meta ${METRICA_LABEL[m]}`}
                          value={f.metas[m] ?? ""}
                          onChange={(e) => set("metas", { ...f.metas, [m]: e.target.value })}
                          placeholder="Meta"
                          className="h-7 w-24 text-xs"
                        />
                        <span className="w-20 text-[10px] text-muted-foreground">
                          {METRICA_CORTA[m]}
                        </span>
                      </div>
                    )}
                    <Switch
                      aria-label={`Métrica ${METRICA_LABEL[m]}`}
                      checked={on}
                      onCheckedChange={(v) =>
                        set("metricas", v ? [...f.metricas, m] : f.metricas.filter((x) => x !== m))
                      }
                    />
                  </div>
                );
              })}
            </>
          )}

          <Rotulo>Comisiones</Rotulo>
          <Fila
            titulo="Activar comisiones"
            detalle={
              <>
                Se calcula sola con los pedidos del período; tú la apruebas al cierre.
                {!f.comisionesActivas && (
                  <span className="mt-1 block w-fit rounded-md bg-yellow-50 px-2 py-0.5 text-[10px] font-bold text-yellow-800 dark:bg-yellow-950/40 dark:text-yellow-200">
                    Sugerencia: activar cuando cumpla su primera meta
                  </span>
                )}
              </>
            }
          >
            <Switch
              aria-label="Activar comisiones"
              checked={f.comisionesActivas}
              onCheckedChange={(v) => set("comisionesActivas", v)}
            />
          </Fila>
          {f.comisionesActivas && (
            <>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Tipo de comisión
                  </span>
                  <select
                    className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm focus:border-primary focus:outline-none"
                    value={f.commissionType}
                    onChange={(e) => set("commissionType", e.target.value as ComisionTipo)}
                  >
                    {COMISION_TIPOS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nombre}
                      </option>
                    ))}
                  </select>
                </label>
                {/* biome-ignore lint/a11y/noLabelWithoutControl: el Input va como hijo */}
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Valor ({tipo.unidad})
                  </span>
                  <Input
                    type="number"
                    min={0}
                    value={f.commissionValue}
                    onChange={(e) => set("commissionValue", e.target.value)}
                    placeholder="3"
                  />
                </label>
              </div>
              <Fila
                titulo="Solo si cumple la meta"
                detalle="La comisión se paga únicamente si llega al 100 %."
              >
                <Switch
                  aria-label="Solo si cumple la meta"
                  checked={f.commissionMode === "solo_meta"}
                  onCheckedChange={(v) => set("commissionMode", v ? "solo_meta" : "proporcional")}
                />
              </Fila>
              <Fila
                titulo="Comisión proporcional"
                detalle="Si va al 78 %, recibe el 78 % de la comisión."
              >
                <Switch
                  aria-label="Comisión proporcional"
                  checked={f.commissionMode === "proporcional"}
                  onCheckedChange={(v) => set("commissionMode", v ? "proporcional" : "solo_meta")}
                />
              </Fila>
            </>
          )}

          <Rotulo>Funciones</Rotulo>
          {FUNCIONES.map((fn) => (
            <Fila key={fn.id} titulo={fn.nombre} detalle={fn.detalle}>
              <Switch
                aria-label={`Función ${fn.nombre}`}
                checked={f.funciones.includes(fn.id)}
                onCheckedChange={(v) =>
                  set(
                    "funciones",
                    v ? [...f.funciones, fn.id] : f.funciones.filter((x) => x !== fn.id),
                  )
                }
              />
            </Fila>
          ))}

          <div className="mt-4 flex justify-end gap-2 border-t pt-3">
            <Button
              variant="outline"
              onClick={() => setF(formDe(cfg))}
              disabled={guardar.isPending}
            >
              Cancelar
            </Button>
            <Button onClick={() => intentar()} disabled={guardar.isPending}>
              {guardar.isPending && <Loader2 className="animate-spin" />} Guardar cambios
            </Button>
          </div>
        </Seccion>
      </div>

      <div className="flex flex-col gap-4">
        <Seccion titulo="Resumen de configuración">
          {(
            [
              ["Cuotas", f.cuotasActivas ? "Activas" : "Inactivas", f.cuotasActivas],
              [
                "Ranking",
                f.cuotasActivas && f.rankingVisible ? "Visible" : "Oculto",
                f.cuotasActivas && f.rankingVisible,
              ],
              ["Comisiones", f.comisionesActivas ? "Activas" : "Inactivas", f.comisionesActivas],
              ["Tipo comisión", textoComision, f.comisionesActivas],
              [
                "Modo",
                f.commissionMode === "solo_meta" ? "Solo si cumple meta" : "Proporcional",
                f.comisionesActivas,
              ],
            ] as Array<[string, string, boolean]>
          ).map(([l, v, ok]) => (
            <div
              key={l}
              className={cn(
                "mb-1.5 flex justify-between rounded-md px-2.5 py-2 text-xs",
                ok ? "bg-green-50 dark:bg-green-950/30" : "bg-muted/50",
              )}
            >
              <span className="font-semibold text-muted-foreground">{l}</span>
              <span
                className={cn(
                  "font-bold",
                  ok ? "text-green-800 dark:text-green-200" : "text-muted-foreground",
                )}
              >
                {v}
              </span>
            </div>
          ))}
          {cfg && (
            <p className="mt-2 text-[10px] text-muted-foreground">
              Último cambio: {new Date(cfg.updatedAt).toLocaleString("es-PE")}
            </p>
          )}
        </Seccion>

        <Seccion titulo="Lo que verá este colaborador">
          {(
            [
              [f.cuotasActivas, "Ve «Mis metas» con barras de progreso"],
              [f.cuotasActivas && f.rankingVisible, "Aparece en el ranking del equipo"],
              [f.comisionesActivas, "Ve su comisión estimada en «Comisiones»"],
              [f.comisionesActivas, "Ve sus comisiones aprobadas en el historial"],
              [true, "Recibe las notas y campañas del equipo"],
            ] as Array<[boolean, string]>
          ).map(([on, t]) => (
            <div key={t} className="flex items-center gap-2 border-b py-1.5 last:border-b-0">
              <span
                className={cn("h-2 w-2 shrink-0 rounded-full", on ? "bg-green-600" : "bg-border")}
              />
              <span className={cn("text-xs font-semibold", !on && "text-muted-foreground")}>
                {t}
              </span>
            </div>
          ))}
        </Seccion>

        <Seccion titulo="Aplicar configuración a">
          <p className="mb-2 text-xs text-muted-foreground">
            Replica esta configuración y sus metas a otros del mismo rol.
          </p>
          {mismoRol.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Nadie más tiene el rol {persona.rol ?? "de esta persona"}.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {mismoRol.map((p) => (
                <Button
                  key={p.userId}
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  disabled={guardar.isPending}
                  onClick={() => intentar([p])}
                >
                  <Avatar nombre={p.nombre} size={16} /> {p.nombre.split(" ")[0]}
                </Button>
              ))}
              <Button
                size="sm"
                className="h-7 text-xs"
                disabled={guardar.isPending}
                onClick={() => intentar(mismoRol)}
              >
                Todos los de {persona.rol}
              </Button>
            </div>
          )}
        </Seccion>
      </div>
    </div>
  );
}

const CAMPO_LABEL: Record<string, string> = {
  cuotasActivas: "Cuotas",
  rankingVisible: "Ranking visible",
  comisionesActivas: "Comisiones",
  metricas: "Métricas",
  funciones: "Funciones",
  commissionType: "Tipo de comisión",
  commissionValue: "Valor de comisión",
  commissionMode: "Modo de comisión",
  roleLabel: "Rol",
  area: "Área",
};

/** Nombre legible de cada valor guardado (ids internos → texto de pantalla). */
const NOMBRE_VALOR: Record<string, (v: string) => string> = {
  funciones: (v) => FUNCIONES.find((f) => f.id === v)?.nombre ?? v,
  metricas: (v) => METRICA_LABEL[v as EquipoMetrica] ?? v,
  commissionType: (v) => COMISION_TIPOS.find((t) => t.id === v)?.nombre ?? v,
  commissionMode: (v) =>
    v === "solo_meta" ? "solo si cumple la meta" : v === "proporcional" ? "proporcional" : v,
  area: (v) => AREA_LABEL[v as EquipoArea] ?? v,
};

const valorTexto = (v: unknown, campo = ""): string => {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "sí" : "no";
  const nombre = NOMBRE_VALOR[campo] ?? String;
  if (Array.isArray(v)) return v.length ? v.map((x) => nombre(String(x))).join(", ") : "ninguna";
  return nombre(String(v));
};

export const cambioTexto = (c: CambioHistorial["changes"][number]) => {
  if (c.campo.startsWith("meta.")) {
    const m = c.campo.slice(5) as EquipoMetrica;
    return `Meta de ${(METRICA_LABEL[m] ?? m).toLowerCase()}: ${valorTexto(c.antes)} → ${valorTexto(c.despues)}`;
  }
  if (c.campo === "origen") return valorTexto(c.despues);
  return `${CAMPO_LABEL[c.campo] ?? c.campo}: ${valorTexto(c.antes, c.campo)} → ${valorTexto(c.despues, c.campo)}`;
};

function HistorialCambios() {
  const historial = useQuery({ queryKey: EQUIPO_KEYS.historial, queryFn: getHistorialCambios });
  const personas = usePersonasEmpresa();
  return (
    <Seccion titulo="Historial de cambios">
      {historial.isLoading && <Skeleton className="h-32 w-full" />}
      {historial.isError && (
        <Vacio texto={errorTexto(historial.error, "No se pudo leer el historial.")} />
      )}
      {historial.data?.length === 0 && <Vacio texto="Aún no hay cambios registrados." />}
      <ul className="divide-y">
        {historial.data?.map((h) => (
          <li key={h.id} className="flex gap-2.5 py-2.5">
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold">{h.userName ?? h.userId}</span>
                <span className="text-[10px] text-muted-foreground">
                  {new Date(h.createdAt).toLocaleString("es-PE", { timeZone: "America/Lima" })}
                  {h.changedBy ? ` · por ${autorTexto(h.changedBy, personas.data)}` : ""}
                </span>
              </div>
              <ul className="mt-0.5 space-y-0.5">
                {h.changes.map((c, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: los cambios no tienen id propio
                  <li key={i} className="text-xs text-muted-foreground">
                    {cambioTexto(c)}
                  </li>
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ul>
    </Seccion>
  );
}

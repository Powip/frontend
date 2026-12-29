"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type AreaV2,
  type Concepto,
  getCompColaboradores,
  getCompReglas,
  guardarCompReglas,
  type KpiPropio,
  type ReglasEmpresa,
  type Unidad,
} from "@/services/equipoCompService";
import { errorTexto, Pastilla, Seccion, Vacio } from "../EquipoUi";
import { COMP_KEYS, useCompOpciones } from "./CompColaboradores";
import { Nota, selectClase } from "./CompUi";
import { AREAS, conceptoTexto, METRICAS } from "./compFormat";

const UNIDADES: Array<[Unidad, string]> = [
  ["un", "Cantidad"],
  ["S/", "Soles"],
  ["%", "Porcentaje"],
  ["h", "Horas"],
  ["d", "Días"],
];
const METR_POWIP = Object.entries(METRICAS).filter(([k]) => k !== "manual");
const esMonto = (m: string) => m === "manual" || (METRICAS[m] ?? "").includes("S/");
const nuevoId = (pre: string) => `${pre}${Date.now().toString(36)}`;

/** Config. colaboradores › Conceptos del negocio: KPIs y conceptos de pago propios de cada función (mockup v7). */
export function CompConceptos({ soloLectura = false }: { soloLectura?: boolean }) {
  const qc = useQueryClient();
  const op = useCompOpciones();
  const reglas = useQuery({ queryKey: COMP_KEYS.reglas, queryFn: getCompReglas });
  const colab = useQuery({
    queryKey: [...COMP_KEYS.colaboradores, op.data?.periodoActual],
    queryFn: () => getCompColaboradores(op.data?.periodoActual),
    enabled: !!op.data,
  });
  const [filtro, setFiltro] = useState<AreaV2 | "todas">("todas");

  const guardar = useMutation({
    mutationFn: (r: ReglasEmpresa) => guardarCompReglas(r),
    onSuccess: (r, _v) => {
      qc.setQueryData(COMP_KEYS.reglas, r);
      qc.invalidateQueries({ queryKey: COMP_KEYS.opciones });
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo guardar.")),
  });

  if (reglas.isLoading || op.isLoading) return <Skeleton className="h-64 w-full rounded-xl" />;
  if (reglas.isError || !reglas.data || !op.data)
    return <Vacio texto={errorTexto(reglas.error ?? op.error, "No se pudo cargar.")} />;

  const R = reglas.data;
  const areaLabel = (a: AreaV2) => op.data?.areas[a]?.label ?? a;
  const lista = <T extends { area: AreaV2 }>(xs: T[]) =>
    xs.filter((x) => filtro === "todas" || x.area === filtro);
  const usadoKpi = (k: string) => (colab.data ?? []).filter((c) => c.config?.kpis?.[k]?.on).length;
  const usadoConc = (id: string) =>
    (colab.data ?? []).filter((c) => c.config?.conc?.[id]?.on).length;

  const guardarCon = (cambio: Partial<ReglasEmpresa>, ok: string) =>
    guardar.mutate({ ...R, ...cambio }, { onSuccess: () => toast.success(ok) });

  return (
    <div className="space-y-4">
      <Nota tono="blue">
        Cada negocio puede crear sus propios <b>KPIs</b> y <b>conceptos de pago</b> para cada
        función. Aparecen en Config. colaboradores del área, en la liquidación, en el seguimiento y
        en Administración como cualquier otro.
      </Nota>
      <div className="flex flex-wrap gap-1.5">
        <Pastilla activa={filtro === "todas"} onClick={() => setFiltro("todas")}>
          Todas
        </Pastilla>
        {AREAS.map((a) => (
          <Pastilla key={a} activa={filtro === a} onClick={() => setFiltro(a)}>
            {areaLabel(a)}
          </Pastilla>
        ))}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Seccion titulo="KPIs propios">
          <p className="mb-2 text-xs text-muted-foreground">
            Ej.: reseñas positivas, facturación por lead, % de pedidos con foto de entrega.
          </p>
          {lista(R.kpisPropios).length === 0 && (
            <p className="text-xs text-muted-foreground">Aún no hay KPIs propios.</p>
          )}
          {lista(R.kpisPropios).map((d) => (
            <FilaItem
              key={d.key}
              titulo={d.nombre}
              area={areaLabel(d.area)}
              detalle={`${d.fuente === "formula" ? `${METRICAS[d.num] ?? d.num}${d.den !== "none" ? ` ÷ ${METRICAS[d.den] ?? d.den}` : ""}` : "Manual"} · ${d.u} · ${d.dir === "up" ? "↑ más es mejor" : "↓ menos es mejor"} · usado por ${usadoKpi(d.key)}`}
              soloLectura={soloLectura}
              onQuitar={() => {
                if (usadoKpi(d.key) > 0) {
                  toast.error("Está en uso: desactívalo primero en los colaboradores");
                  return;
                }
                guardarCon(
                  { kpisPropios: R.kpisPropios.filter((x) => x.key !== d.key) },
                  "KPI eliminado",
                );
              }}
            />
          ))}
          {!soloLectura && (
            <NuevoKpi
              area={filtro === "todas" ? "ventas" : filtro}
              areaLabel={areaLabel}
              guardando={guardar.isPending}
              onCrear={(d) =>
                guardarCon(
                  { kpisPropios: [...R.kpisPropios, d] },
                  "KPI creado: actívalo en cada colaborador del área",
                )
              }
            />
          )}
        </Seccion>

        <Seccion titulo="Conceptos de pago propios">
          <p className="mb-2 text-xs text-muted-foreground">
            Ej.: movilidad, bono por reseña, bono de puntualidad, descuento por uniforme.
          </p>
          {lista(R.conceptos).length === 0 && (
            <p className="text-xs text-muted-foreground">Aún no hay conceptos propios.</p>
          )}
          {lista(R.conceptos).map((x) => (
            <FilaItem
              key={x.id}
              titulo={x.nombre}
              area={areaLabel(x.area)}
              detalle={`${conceptoTexto(x)} · va a ${x.destino === "basico" ? "básico (fijo)" : "comisión (variable)"} · por defecto ${x.tipo === "pct" ? `${x.monto ?? 0}%` : `S/ ${x.monto ?? 0}`} · activo en ${usadoConc(x.id)}`}
              soloLectura={soloLectura}
              onQuitar={() => {
                if (usadoConc(x.id) > 0) {
                  toast.error("Está en uso: desactívalo primero en los colaboradores");
                  return;
                }
                guardarCon(
                  { conceptos: R.conceptos.filter((y) => y.id !== x.id) },
                  "Concepto eliminado",
                );
              }}
            />
          ))}
          {!soloLectura && (
            <NuevoConcepto
              area={filtro === "todas" ? "ventas" : filtro}
              areaLabel={areaLabel}
              guardando={guardar.isPending}
              onCrear={(x) =>
                guardarCon(
                  { conceptos: [...R.conceptos, x] },
                  "Concepto creado: actívalo en cada colaborador del área",
                )
              }
            />
          )}
        </Seccion>
      </div>
    </div>
  );
}

function FilaItem({
  titulo,
  area,
  detalle,
  soloLectura,
  onQuitar,
}: {
  titulo: string;
  area: string;
  detalle: string;
  soloLectura: boolean;
  onQuitar: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-2 border-t py-2">
      <div>
        <p className="text-sm font-medium">
          {titulo}{" "}
          <span className="ml-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
            {area}
          </span>
        </p>
        <p className="text-[11px] text-muted-foreground">{detalle}</p>
      </div>
      {!soloLectura && (
        <button
          type="button"
          aria-label={`Quitar ${titulo}`}
          onClick={onQuitar}
          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-xs font-semibold text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}

function AreaSelect({
  value,
  onChange,
  areaLabel,
}: {
  value: AreaV2;
  onChange: (a: AreaV2) => void;
  areaLabel: (a: AreaV2) => string;
}) {
  return (
    <select
      aria-label="Función"
      value={value}
      onChange={(e) => onChange(e.target.value as AreaV2)}
      className={`${selectClase} w-full`}
    >
      {AREAS.map((a) => (
        <option key={a} value={a}>
          {areaLabel(a)}
        </option>
      ))}
    </select>
  );
}

function NuevoKpi({
  area: areaInicial,
  areaLabel,
  guardando,
  onCrear,
}: {
  area: AreaV2;
  areaLabel: (a: AreaV2) => string;
  guardando: boolean;
  onCrear: (d: KpiPropio) => void;
}) {
  const [nombre, setNombre] = useState("");
  const [area, setArea] = useState<AreaV2>(areaInicial);
  const [u, setU] = useState<Unidad>("un");
  const [dir, setDir] = useState<"up" | "down">("up");
  const [fuente, setFuente] = useState<"manual" | "formula">("manual");
  const [num, setNum] = useState("pedidos");
  const [den, setDen] = useState("none");
  return (
    <div className="mt-2 space-y-2 border-t pt-3">
      <div className="grid gap-2 sm:grid-cols-3">
        <Campo label="Nombre">
          <Input
            aria-label="Nombre del KPI"
            placeholder="Ej. Reseñas positivas"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
        </Campo>
        <Campo label="Función">
          <AreaSelect value={area} onChange={setArea} areaLabel={areaLabel} />
        </Campo>
        <Campo label="Unidad">
          <select
            aria-label="Unidad"
            value={u}
            onChange={(e) => setU(e.target.value as Unidad)}
            className={`${selectClase} w-full`}
          >
            {UNIDADES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Campo>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <Campo label="Sentido">
          <select
            aria-label="Sentido"
            value={dir}
            onChange={(e) => setDir(e.target.value as "up" | "down")}
            className={`${selectClase} w-full`}
          >
            <option value="up">↑ más es mejor</option>
            <option value="down">↓ menos es mejor</option>
          </select>
        </Campo>
        <Campo label="De dónde sale">
          <select
            aria-label="De dónde sale"
            value={fuente}
            onChange={(e) => setFuente(e.target.value as "manual" | "formula")}
            className={`${selectClase} w-full`}
          >
            <option value="manual">Manual (se carga cada mes)</option>
            <option value="formula">Fórmula con datos de POWIP</option>
          </select>
        </Campo>
      </div>
      {fuente === "formula" && (
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Numerador"
            value={num}
            onChange={(e) => setNum(e.target.value)}
            className={selectClase}
          >
            {METR_POWIP.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          <span>÷</span>
          <select
            aria-label="Denominador"
            value={den}
            onChange={(e) => setDen(e.target.value)}
            className={selectClase}
          >
            <option value="none">(nada)</option>
            {METR_POWIP.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
      )}
      <Button
        type="button"
        size="sm"
        disabled={guardando}
        onClick={() => {
          if (!nombre.trim()) {
            toast.error("Escribe el nombre");
            return;
          }
          onCrear({ key: nuevoId("ck_"), nombre: nombre.trim(), area, u, dir, fuente, num, den });
          setNombre("");
        }}
      >
        {guardando && <Loader2 className="h-4 w-4 animate-spin" />} + Crear KPI
      </Button>
    </div>
  );
}

function NuevoConcepto({
  area: areaInicial,
  areaLabel,
  guardando,
  onCrear,
}: {
  area: AreaV2;
  areaLabel: (a: AreaV2) => string;
  guardando: boolean;
  onCrear: (x: Concepto) => void;
}) {
  const [nombre, setNombre] = useState("");
  const [area, setArea] = useState<AreaV2>(areaInicial);
  const [tipo, setTipo] = useState<Concepto["tipo"]>("fijo");
  const [monto, setMonto] = useState("0");
  const [destino, setDestino] = useState<Concepto["destino"]>("comision");
  const [remun, setRemun] = useState(true);
  const [metr, setMetr] = useState("manual");
  const conMetrica = tipo === "unidad" || tipo === "pct";
  return (
    <div className="mt-2 space-y-2 border-t pt-3">
      <div className="grid gap-2 sm:grid-cols-3">
        <Campo label="Nombre">
          <Input
            aria-label="Nombre del concepto"
            placeholder="Ej. Movilidad"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
        </Campo>
        <Campo label="Función">
          <AreaSelect value={area} onChange={setArea} areaLabel={areaLabel} />
        </Campo>
        <Campo label="Tipo">
          <select
            aria-label="Tipo de concepto"
            value={tipo}
            onChange={(e) => setTipo(e.target.value as Concepto["tipo"])}
            className={`${selectClase} w-full`}
          >
            <option value="fijo">Monto fijo al mes</option>
            <option value="unidad">S/ por cada…</option>
            <option value="pct">% de…</option>
            <option value="desc">Descuento fijo</option>
          </select>
        </Campo>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <Campo label="Monto por defecto">
          <Input
            aria-label="Monto por defecto"
            type="number"
            step="0.5"
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
          />
        </Campo>
        <Campo label="Va a">
          <select
            aria-label="Va a"
            value={destino}
            onChange={(e) => setDestino(e.target.value as Concepto["destino"])}
            className={`${selectClase} w-full`}
          >
            <option value="comision">Comisión (variable)</option>
            <option value="basico">Básico (fijo)</option>
          </select>
        </Campo>
        <Campo label="Remunerativo">
          <select
            aria-label="Remunerativo"
            value={remun ? "1" : "0"}
            onChange={(e) => setRemun(e.target.value === "1")}
            className={`${selectClase} w-full`}
          >
            <option value="1">Sí (lleva EsSalud)</option>
            <option value="0">No (movilidad, viáticos)</option>
          </select>
        </Campo>
      </div>
      {conMetrica && (
        <Campo label="Sobre">
          <select
            aria-label="Sobre"
            value={metr}
            onChange={(e) => setMetr(e.target.value)}
            className={`${selectClase} w-full`}
          >
            <option value="manual">Cantidad o monto manual (se carga en la liquidación)</option>
            {METR_POWIP.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Para “% de…” elige una métrica en S/ o un monto manual.
          </p>
        </Campo>
      )}
      <Button
        type="button"
        size="sm"
        disabled={guardando}
        onClick={() => {
          if (!nombre.trim()) {
            toast.error("Escribe el nombre");
            return;
          }
          if (tipo === "pct" && !esMonto(metr)) {
            toast.error(
              "“% de…” solo sobre un monto en S/ (facturación, inversión) o un monto manual",
            );
            return;
          }
          onCrear({
            id: nuevoId("cx_"),
            nombre: nombre.trim(),
            area,
            tipo,
            metr: conMetrica ? metr : "manual",
            remun,
            destino,
            monto: Math.max(0, Number(monto) || 0),
          });
          setNombre("");
        }}
      >
        {guardando && <Loader2 className="h-4 w-4 animate-spin" />} + Crear concepto
      </Button>
    </div>
  );
}

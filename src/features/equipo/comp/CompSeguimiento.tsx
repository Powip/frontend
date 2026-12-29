"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Loader2, Trash2 } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  type AreaV2,
  actualizarFeedback,
  borrarFeedback,
  crearFeedback,
  exportarSeguimiento,
  type Feedback,
  getSeguimiento,
  type KpiResumen,
  type Seguimiento,
  type SeguimientoFila,
  type Unidad,
} from "@/services/equipoCompService";
import { Avatar, errorTexto, Kpi, Pastilla, Seccion, Vacio } from "../EquipoUi";
import { formatPeriodo } from "../equipoFormat";
import { useCompOpciones } from "./CompColaboradores";
import { Nota, selectClase } from "./CompUi";
import { AREAS, CONTRATOS, soles, solesCorto, valorKpi } from "./compFormat";

type Vista = "kpi" | "cumpl" | "com" | "tot";
type Mes = SeguimientoFila["meses"][number];

const VISTAS: Array<[Vista, string]> = [
  ["kpi", "Cumplimiento y KPIs"],
  ["cumpl", "Resumen %"],
  ["com", "Comisión"],
  ["tot", "Total pagado"],
];
const TITULO_VISTA: Record<Vista, string> = {
  kpi: "cumplimiento de la meta y de cada KPI",
  cumpl: "cumplimiento %",
  com: "comisión",
  tot: "total pagado",
};

export const FEEDBACK_TIPOS: Record<
  Feedback["tipo"],
  { emoji: string; label: string; variant: "success" | "warning" | "info" }
> = {
  reconocimiento: { emoji: "🏆", label: "Reconocimiento", variant: "success" },
  mejora: { emoji: "🎯", label: "Por mejorar", variant: "warning" },
  compromiso: { emoji: "🤝", label: "Compromiso", variant: "info" },
};

const LEYENDA: Array<[string, string]> = [
  ["#D6F3E7", "≥100%"],
  ["#E4DEFA", "90–99%"],
  ["#EEEAFB", "80–89%"],
  ["#FEF0D6", "70–79%"],
  ["#FDE2E3", "<70% o sin bono"],
];

/** Fondo de la celda según el cumplimiento (mismos cortes que el mockup). */
export function segColor(p: number | null | undefined) {
  if (p == null) return "#F1F2F6";
  if (p >= 100) return "#D6F3E7";
  if (p >= 90) return "#E4DEFA";
  if (p >= 80) return "#EEEAFB";
  if (p >= 70) return "#FEF0D6";
  return "#FDE2E3";
}

function segTexto(p: number | null | undefined) {
  if (p == null) return "text-muted-foreground";
  if (p >= 100) return "text-green-700";
  if (p >= 80) return "text-primary";
  if (p >= 70) return "text-amber-700";
  return "text-red-700";
}

const mesCorto = (p: string) => {
  const m = formatPeriodo(p).split(" ")[0];
  return m.charAt(0).toUpperCase() + m.slice(1, 3);
};
const pct = (n: number | null | undefined, d = 0) => (n == null ? "—" : `${n.toFixed(d)}%`);
const k = (n: number) => `${(n / 1000).toFixed(1)}k`;
const hoyLima = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
const tieneBono = (f: SeguimientoFila) => f.componentes;
const comisionDe = (m: NonNullable<Mes>) =>
  m.enCurso ? (m.proyComision ?? m.comision ?? 0) : (m.comision ?? 0);
const totalDe = (m: NonNullable<Mes>) =>
  m.enCurso ? (m.proyTotal ?? m.total ?? 0) : (m.total ?? 0);

/** Cuotas › Seguimiento del año (mockup v7): mapa de cumplimiento, costo por mes, semanas y feedback. */
export function CompSeguimiento() {
  const op = useCompOpciones();
  const anioActual = Number(hoyLima().slice(0, 4));
  const [anio, setAnio] = useState(anioActual);
  const [area, setArea] = useState<"todas" | AreaV2>("todas");
  const [vista, setVista] = useState<Vista>("kpi");
  const [sel, setSel] = useState<{ userId: string; m: number } | null>(null);
  const q = useQuery({
    queryKey: ["equipo", "comp", "seguimiento", anio, area],
    queryFn: () => getSeguimiento(anio, area === "todas" ? undefined : area),
  });
  const labelArea = (a: AreaV2) => op.data?.areas?.[a]?.label ?? a;

  if (q.isLoading) return <Skeleton className="h-96 w-full rounded-xl" />;
  if (q.isError || !q.data)
    return <Vacio texto={errorTexto(q.error, "No se pudo cargar el seguimiento del año.")} />;
  const d = q.data;
  const iActual = d.periodos.indexOf(d.actual);
  const fila = sel ? d.filas.find((f) => f.userId === sel.userId) : undefined;
  const costo = d.tarjetas.costo || 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          <Pastilla activa={area === "todas"} onClick={() => setArea("todas")}>
            Todas
          </Pastilla>
          {AREAS.map((a) => (
            <Pastilla key={a} activa={area === a} onClick={() => setArea(a)}>
              {labelArea(a)}
            </Pastilla>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Año"
            value={anio}
            onChange={(e) => setAnio(Number(e.target.value))}
            className={cn(selectClase, "w-24 text-xs")}
          >
            {[anioActual, anioActual - 1, anioActual - 2].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <span className="text-xs text-muted-foreground">Ver en el mapa:</span>
          <div className="inline-flex flex-wrap gap-1 rounded-lg bg-muted p-[3px]">
            {VISTAS.map(([v, l]) => (
              <button
                key={v}
                type="button"
                onClick={() => setVista(v)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-semibold",
                  vista === v ? "bg-background text-primary shadow-sm" : "text-muted-foreground",
                )}
              >
                {l}
              </button>
            ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              exportarSeguimiento(anio, area === "todas" ? undefined : area).catch((e) =>
                toast.error(errorTexto(e, "No se pudo exportar el año.")),
              )
            }
          >
            <Download /> Exportar año
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi
          label={`Costo del equipo ${d.anio}`}
          valor={solesCorto(d.tarjetas.costo)}
          detalle={iActual >= 0 ? `${mesCorto(d.actual)} proyectado` : "año cerrado"}
        />
        <Kpi
          label="Básicos"
          valor={solesCorto(d.tarjetas.basicos)}
          detalle={`${((d.tarjetas.basicos / costo) * 100).toFixed(0)}% del costo`}
        />
        <Kpi
          label="Comisiones"
          tono="warn"
          valor={solesCorto(d.tarjetas.comisiones)}
          detalle={`${((d.tarjetas.comisiones / costo) * 100).toFixed(0)}% del costo`}
        />
        <Kpi
          label="Mejor cumplimiento del año"
          valor={
            d.tarjetas.mejor
              ? `${d.tarjetas.mejor.userName.split(" ")[0]} · ${pct(d.tarjetas.mejor.prom, 1)}`
              : "—"
          }
          detalle="promedio de meses cerrados"
        />
        <Kpi
          label="Más constante"
          valor={d.tarjetas.constante ? d.tarjetas.constante.userName.split(" ")[0] : "—"}
          detalle={
            d.tarjetas.constante
              ? `cobró bono ${d.tarjetas.constante.bono} de ${d.tarjetas.constante.n} meses`
              : "necesita 6 meses cerrados"
          }
        />
      </div>

      <Seccion
        titulo={`Mapa del año · ${TITULO_VISTA[vista]}`}
        extra={
          <span className="text-xs text-muted-foreground">
            Clic en un nombre o mes para ver el detalle y el feedback
            {iActual >= 0 && ` · ${mesCorto(d.actual)} = a la fecha → proyección`}
          </span>
        }
      >
        {d.filas.length === 0 ? (
          <Vacio texto="Nadie de esta área tiene configuración de comisión." />
        ) : vista === "kpi" ? (
          <MapaKpis d={d} labelArea={labelArea} abrir={(userId, m) => setSel({ userId, m })} />
        ) : (
          <MapaResumen
            d={d}
            vista={vista}
            labelArea={labelArea}
            abrir={(userId, m) => setSel({ userId, m })}
          />
        )}
        <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted-foreground">
          {LEYENDA.map(([c, l]) => (
            <span key={l} className="inline-flex items-center gap-1">
              <span className="inline-block h-3 w-3 rounded-[3px]" style={{ background: c }} /> {l}
            </span>
          ))}
          <span>
            <span className="text-red-600">•</span> se activó una condición
          </span>
          <span>Personas sin KPIs: se muestra su comisión</span>
        </div>
      </Seccion>

      <div className="grid items-start gap-4 lg:grid-cols-[1.1fr_1fr]">
        <CostoPorMes d={d} />
        <SemanaASemana d={d} abrir={(userId) => setSel({ userId, m: Math.max(0, iActual) })} />
      </div>

      {fila && sel && (
        <DetalleColaborador
          d={d}
          fila={fila}
          m={sel.m}
          setM={(m) => setSel({ userId: fila.userId, m })}
          labelArea={labelArea}
          cerrar={() => setSel(null)}
        />
      )}
    </div>
  );
}

function Persona({
  f,
  labelArea,
  sub,
  onClick,
}: {
  f: SeguimientoFila;
  labelArea: (a: AreaV2) => string;
  sub?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-2 text-left">
      <Avatar nombre={f.userName} />
      <span className="min-w-0">
        <b className="block truncate text-sm">{f.userName}</b>
        <span className="text-[11px] text-muted-foreground">
          {labelArea(f.area)}
          {f.moneda === "USD" && " · USD→S/"}
          {sub && ` · ${sub}`}
        </span>
      </span>
    </button>
  );
}

const celdaVacia = (
  <td className="rounded-md bg-[#F7F7FA] text-center text-[11px] text-muted-foreground">—</td>
);

function MapaKpis({
  d,
  labelArea,
  abrir,
}: {
  d: Seguimiento;
  labelArea: (a: AreaV2) => string;
  abrir: (userId: string, m: number) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="border-separate" style={{ borderSpacing: 3 }}>
        <thead>
          <tr className="text-[11px] text-muted-foreground">
            <th className="min-w-[210px] text-left font-semibold">Colaborador · KPI</th>
            {d.periodos.map((p) => (
              <th key={p} className="min-w-[62px] text-center font-semibold">
                {mesCorto(p)}
              </th>
            ))}
            <th className="text-right font-semibold">Prom.</th>
            <th className="text-center font-semibold">Meses ≥100%</th>
          </tr>
        </thead>
        <tbody>
          {d.filas.map((f) => {
            const claves = [
              ...new Map(
                f.meses.flatMap((m) => m?.kpis ?? []).map((x) => [x.k, x] as const),
              ).values(),
            ];
            return (
              <Fragment key={f.userId}>
                <tr>
                  <td className="pt-2">
                    <Persona
                      f={f}
                      labelArea={labelArea}
                      sub={
                        claves.length
                          ? "cumplimiento total"
                          : tieneBono(f)
                            ? "comisión del mes"
                            : "solo básico"
                      }
                      onClick={() => abrir(f.userId, Math.max(0, d.periodos.indexOf(d.actual)))}
                    />
                  </td>
                  {f.meses.map((m, i) => {
                    if (!m || m.estado === "sin_datos")
                      return <Fragment key={d.periodos[i]}>{celdaVacia}</Fragment>;
                    if (!claves.length)
                      return (
                        <td
                          key={d.periodos[i]}
                          className="cursor-pointer rounded-md bg-[#EEF0F6] px-0.5 py-1.5 text-center text-xs font-semibold"
                          // biome-ignore lint/a11y/noNoninteractiveTabindex: la celda del mapa abre el detalle; se enfoca con Tab y abre con Enter
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              abrir(f.userId, i);
                            }
                          }}
                          onClick={() => abrir(f.userId, i)}
                        >
                          {tieneBono(f) ? (
                            solesCorto(comisionDe(m)).replace("S/ ", "S/")
                          ) : (
                            <span className="font-normal text-muted-foreground">básico</span>
                          )}
                          {m.enCurso && (
                            <div className="text-[9.5px] font-normal text-muted-foreground">
                              a la fecha
                            </div>
                          )}
                        </td>
                      );
                    return (
                      <td
                        key={d.periodos[i]}
                        className={cn(
                          "cursor-pointer rounded-md px-0.5 py-1.5 text-center",
                          m.enCurso && "outline-dashed outline-2 outline-primary/30",
                        )}
                        style={{ background: segColor(m.cumpl) }}
                        // biome-ignore lint/a11y/noNoninteractiveTabindex: la celda del mapa abre el detalle; se enfoca con Tab y abre con Enter
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            abrir(f.userId, i);
                          }
                        }}
                        onClick={() => abrir(f.userId, i)}
                      >
                        <b className={cn("text-[12.5px]", segTexto(m.cumpl))}>{pct(m.cumpl)}</b>
                        {m.reglas ? <span className="text-red-600"> •</span> : null}
                        {m.enCurso && m.proyCumpl != null && (
                          <div className="text-[9.5px] text-muted-foreground">
                            → {pct(m.proyCumpl)}
                          </div>
                        )}
                      </td>
                    );
                  })}
                  <td className={cn("text-right font-bold", segTexto(f.anio.prom))}>
                    {pct(f.anio.prom, 1)}
                  </td>
                  <td className="text-center text-sm">
                    {f.anio.n ? `${f.anio.mesesCien}/${f.anio.n}` : "—"}
                  </td>
                </tr>
                {claves.map((kp) => {
                  const vals = f.meses.map((m) => m?.kpis?.find((x) => x.k === kp.k) ?? null);
                  const cerr = vals.filter(
                    (v, i) => v && v.p != null && !f.meses[i]?.enCurso,
                  ) as KpiResumen[];
                  const prom = cerr.length
                    ? cerr.reduce((a, v) => a + (v.p ?? 0), 0) / cerr.length
                    : null;
                  const ultima = [...vals].reverse().find((v) => v?.meta != null);
                  return (
                    <tr key={kp.k}>
                      <td className="pl-11 text-xs">
                        {kp.label}
                        {kp.dir === "down" && <span className="text-muted-foreground"> ↓</span>}
                        <div className="text-[10.5px] text-muted-foreground">
                          meta {valorKpi(ultima?.meta, kp.unidad as Unidad)}
                        </div>
                      </td>
                      {vals.map((v, i) =>
                        v ? (
                          <td
                            key={d.periodos[i]}
                            className="rounded-[5px] px-0.5 py-1 text-center opacity-90"
                            style={{ background: segColor(v.p) }}
                            title={`${mesCorto(d.periodos[i])} · ${kp.label}: meta ${valorKpi(v.meta, v.unidad as Unidad)} · real ${valorKpi(v.real, v.unidad as Unidad)} · ${v.p == null ? "sin dato" : `${v.p.toFixed(1)}%`}`}
                          >
                            <div className={cn("text-[11.5px]", segTexto(v.p))}>{pct(v.p)}</div>
                            <div className="text-[9px] text-muted-foreground">
                              {valorKpi(v.real, v.unidad as Unidad).replace("S/ ", "")}
                            </div>
                          </td>
                        ) : (
                          <td key={d.periodos[i]} className="rounded-[5px] bg-[#F7F7FA]" />
                        ),
                      )}
                      <td className={cn("text-right text-xs", segTexto(prom))}>{pct(prom, 1)}</td>
                      <td className="text-center text-xs">
                        {cerr.length
                          ? `${cerr.filter((v) => (v.p ?? 0) >= 100).length}/${cerr.length}`
                          : "—"}
                      </td>
                    </tr>
                  );
                })}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      <p className="mt-1.5 text-[11px] text-muted-foreground">
        Cada celda: % de cumplimiento y valor real del mes (pasa el mouse para ver meta y real). El
        mes en curso va a la fecha; la fila del colaborador muestra la proyección.
      </p>
    </div>
  );
}

function MapaResumen({
  d,
  vista,
  labelArea,
  abrir,
}: {
  d: Seguimiento;
  vista: Exclude<Vista, "kpi">;
  labelArea: (a: AreaV2) => string;
  abrir: (userId: string, m: number) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="border-separate" style={{ borderSpacing: 3 }}>
        <thead>
          <tr className="text-[11px] text-muted-foreground">
            <th className="min-w-[170px] text-left font-semibold">Colaborador</th>
            {d.periodos.map((p) => (
              <th key={p} className="min-w-[64px] text-center font-semibold">
                {mesCorto(p)}
              </th>
            ))}
            <th className="text-right font-semibold">Prom.</th>
            <th className="text-center font-semibold">Meses con bono</th>
            <th className="text-right font-semibold">Comisiones</th>
            <th className="text-right font-semibold">Básicos</th>
            <th className="text-right font-semibold">Total año</th>
          </tr>
        </thead>
        <tbody>
          {d.filas.map((f) => (
            <tr key={f.userId}>
              <td>
                <Persona
                  f={f}
                  labelArea={labelArea}
                  onClick={() => abrir(f.userId, Math.max(0, d.periodos.indexOf(d.actual)))}
                />
              </td>
              {f.meses.map((m, i) => {
                if (!m || m.estado === "sin_datos")
                  return <Fragment key={d.periodos[i]}>{celdaVacia}</Fragment>;
                const com = comisionDe(m);
                const bg =
                  vista === "cumpl"
                    ? segColor(m.cumpl)
                    : com === 0 && tieneBono(f)
                      ? "#FDE2E3"
                      : "#EEF0F6";
                const principal =
                  vista === "cumpl"
                    ? !tieneBono(f)
                      ? null
                      : m.cumpl == null
                        ? solesCorto(m.comision).replace("S/ ", "S/")
                        : pct(m.cumpl)
                    : solesCorto(vista === "com" ? m.comision : m.total);
                return (
                  <td
                    key={d.periodos[i]}
                    className={cn(
                      "cursor-pointer rounded-md px-0.5 py-1.5 text-center",
                      m.enCurso && "outline-dashed outline-2 outline-primary/30",
                    )}
                    style={{ background: bg }}
                    // biome-ignore lint/a11y/noNoninteractiveTabindex: la celda del mapa abre el detalle; se enfoca con Tab y abre con Enter
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        abrir(f.userId, i);
                      }
                    }}
                    onClick={() => abrir(f.userId, i)}
                    title={`${mesCorto(d.periodos[i])}: ${m.cumpl != null ? `${m.cumpl.toFixed(1)}% · ` : ""}comisión ${soles(m.comision)} · total ${soles(m.total)}${m.reglas ? " · regla activada" : ""}`}
                  >
                    <div
                      className={cn(
                        "text-xs font-semibold",
                        vista === "cumpl" ? segTexto(m.cumpl) : "text-foreground",
                      )}
                    >
                      {principal ?? (
                        <span className="font-normal text-muted-foreground">básico</span>
                      )}
                      {m.reglas ? <span className="text-red-600"> •</span> : null}
                    </div>
                    <div className="text-[9.5px] text-muted-foreground">
                      {m.enCurso
                        ? m.proyCumpl != null && vista === "cumpl"
                          ? `→ ${pct(m.proyCumpl)}`
                          : `→ ${solesCorto(vista === "tot" ? totalDe(m) : com).replace("S/ ", "S/")}`
                        : vista === "cumpl" && m.cumpl != null
                          ? solesCorto(m.comision)
                          : ""}
                    </div>
                  </td>
                );
              })}
              <td className={cn("text-right font-semibold", segTexto(f.anio.prom))}>
                {pct(f.anio.prom, 1)}
              </td>
              <td className="text-center text-sm">
                {f.anio.n ? `${f.anio.bono}/${f.anio.n}` : "—"}
              </td>
              <td className="text-right text-sm">{soles(f.anio.comisiones)}</td>
              <td className="text-right text-sm">{soles(f.anio.basicos)}</td>
              <td className="text-right text-sm">
                <b>{soles(f.anio.total)}</b>
              </td>
            </tr>
          ))}
          <tr>
            <td className="text-sm font-semibold">Equipo</td>
            {d.costoPorMes.map((c) => (
              <td key={c.periodo} className="text-center text-[11px] font-semibold">
                {solesCorto(c.basicos + c.comisiones).replace("S/ ", "S/")}
              </td>
            ))}
            <td colSpan={2} />
            <td className="text-right text-sm font-semibold">{soles(d.tarjetas.comisiones)}</td>
            <td className="text-right text-sm font-semibold">{soles(d.tarjetas.basicos)}</td>
            <td className="text-right text-sm font-bold">{soles(d.tarjetas.costo)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function CostoPorMes({ d }: { d: Seguimiento }) {
  const mx = Math.max(1, ...d.costoPorMes.map((c) => c.basicos + c.comisiones));
  return (
    <Seccion titulo="Costo del equipo por mes">
      <p className="-mt-2 text-xs text-muted-foreground">
        Básicos + comisiones{d.costoPorMes.some((c) => c.enCurso) && " (mes en curso proyectado)"}
      </p>
      <svg
        viewBox="0 0 600 190"
        className="mt-2 w-full"
        role="img"
        aria-label="Costo del equipo por mes"
      >
        {d.costoPorMes.map((c, i) => {
          const hb = (c.basicos / mx) * 140;
          const hc = (c.comisiones / mx) * 140;
          const x = 12 + i * 49;
          return (
            <g key={c.periodo}>
              <rect x={x} y={160 - hb} width={30} height={hb} rx={3} fill="#C9C2EF" />
              <rect
                x={x}
                y={160 - hb - hc}
                width={30}
                height={hc}
                rx={3}
                fill={c.enCurso ? "#F3D9A6" : "#E2A33D"}
              />
              <text x={x + 15} y={176} fontSize={10} textAnchor="middle" fill="#6B7085">
                {mesCorto(c.periodo)}
              </text>
              {c.basicos + c.comisiones > 0 && (
                <text
                  x={x + 15}
                  y={154 - hb - hc}
                  fontSize={8.5}
                  textAnchor="middle"
                  fill="#6B7085"
                >
                  {k(c.basicos + c.comisiones)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="flex gap-3 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#C9C2EF]" /> Básicos
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#E2A33D]" /> Comisiones
        </span>
      </div>
    </Seccion>
  );
}

const ESTADO_SEMANA = {
  asegurado: { label: "Asegurado", variant: "success" },
  en_camino: { label: "En camino", variant: "info" },
  en_riesgo: { label: "En riesgo", variant: "error" },
} as const;

function SemanaASemana({ d, abrir }: { d: Seguimiento; abrir: (userId: string) => void }) {
  const nSem = Math.max(4, ...d.semana.map((s) => s.semanas.length));
  const semanas = Array.from({ length: nSem }, (_, i) => `S${i + 1}`);
  return (
    <Seccion titulo={`Semana a semana · ${formatPeriodo(d.actual)} (día ${d.dia})`}>
      <p className="-mt-2 mb-2 text-xs text-muted-foreground">
        Avance acumulado por semana y ritmo que necesita para llegar a su meta
      </p>
      {d.semana.length === 0 ? (
        <p className="text-xs text-muted-foreground">Nadie con comisión variable este mes.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-[11px] text-muted-foreground">
                <th className="py-1.5 font-semibold">Colaborador</th>
                {semanas.map((sem) => (
                  <th key={sem} className="text-center font-semibold">
                    {sem}
                  </th>
                ))}
                <th className="font-semibold">Ritmo</th>
                <th className="font-semibold">Estado</th>
              </tr>
            </thead>
            <tbody>
              {d.semana.map((s) => {
                const est = s.estado ? ESTADO_SEMANA[s.estado] : null;
                return (
                  <tr
                    key={s.userId}
                    className="cursor-pointer border-b last:border-b-0 hover:bg-muted/40"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        abrir(s.userId);
                      }
                    }}
                    onClick={() => abrir(s.userId)}
                  >
                    <td className="py-1.5">
                      <b>{s.userName.split(" ")[0]}</b>
                    </td>
                    {semanas.map((sem, i) => {
                      const w = s.semanas[i];
                      return (
                        <td
                          key={sem}
                          className={cn("text-center text-xs", w?.enCurso && "bg-primary/5")}
                        >
                          {w?.valor == null ? (
                            <span className="text-muted-foreground">—</span>
                          ) : s.kpi ? (
                            <span className={segTexto(w.valor)}>{w.valor.toFixed(0)}%</span>
                          ) : (
                            solesCorto(w.valor)
                          )}
                        </td>
                      );
                    })}
                    <td className="whitespace-normal text-[11.5px]">
                      {s.ritmo ? (
                        s.ritmo.necesita != null ? (
                          <>
                            {s.ritmo.porDia.toFixed(1)}/día · necesita{" "}
                            <b>{s.ritmo.necesita.toFixed(1)}/día</b>
                          </>
                        ) : (
                          `${s.ritmo.porDia.toFixed(1)} ${s.ritmo.label}/día`
                        )
                      ) : (
                        <span className="text-muted-foreground">sin datos aún</span>
                      )}
                    </td>
                    <td>
                      {est ? (
                        <Badge variant={est.variant}>{est.label}</Badge>
                      ) : (
                        <Badge variant="secondary">—</Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Seccion>
  );
}

function DetalleColaborador({
  d,
  fila,
  m,
  setM,
  labelArea,
  cerrar,
}: {
  d: Seguimiento;
  fila: SeguimientoFila;
  m: number;
  setM: (m: number) => void;
  labelArea: (a: AreaV2) => string;
  cerrar: () => void;
}) {
  const x = fila.meses[m];
  const puntos = fila.meses
    .map((v, i) => (v && v.cumpl != null ? ([i, v.cumpl] as const) : null))
    .filter((p): p is readonly [number, number] => p !== null);
  const y = (v: number) => 130 - Math.min(v, 130) * 0.9;
  const camino = puntos.map(([i, v], j) => `${j ? "L" : "M"}${20 + i * 40},${y(v)}`).join(" ");
  const maxCom = Math.max(1, ...fila.meses.map((v) => (v ? comisionDe(v) : 0)));
  const contrato = CONTRATOS.find((c) => c.id === fila.contrato)?.label ?? fila.contrato;
  const feedback = d.feedback
    .filter((f) => f.userId === fila.userId)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.createdAt.localeCompare(a.createdAt));

  return (
    <Dialog open onOpenChange={(v) => !v && cerrar()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[880px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Avatar nombre={fila.userName} size={36} />
            <span>
              {fila.userName}
              <span className="block text-xs font-normal text-muted-foreground">
                {labelArea(fila.area)} · {fila.cargo || "sin cargo"} · {contrato}
              </span>
            </span>
          </DialogTitle>
          <DialogDescription className="sr-only">
            Detalle del año y feedback de {fila.userName}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="min-w-0">
            <b className="text-sm">Su año</b>
            {puntos.length ? (
              <svg
                viewBox="0 0 480 150"
                className="w-full"
                role="img"
                aria-label="Cumplimiento por mes"
              >
                <line
                  x1={10}
                  x2={470}
                  y1={y(100)}
                  y2={y(100)}
                  stroke="#10B981"
                  strokeDasharray="4 3"
                />
                <text x={470} y={y(100) - 4} fontSize={9} fill="#0B7A55" textAnchor="end">
                  100%
                </text>
                <path d={camino} fill="none" stroke="#4C2FB5" strokeWidth={2} />
                {puntos.map(([i, v]) => (
                  <circle
                    key={i}
                    cx={20 + i * 40}
                    cy={y(v)}
                    r={i === m ? 5 : 3}
                    fill={i === m ? "#4C2FB5" : "#fff"}
                    stroke="#4C2FB5"
                    strokeWidth={2}
                  />
                ))}
                {d.periodos.map((p, i) => (
                  <text
                    key={p}
                    x={20 + i * 40}
                    y={146}
                    fontSize={9}
                    textAnchor="middle"
                    fill={i === m ? "#4C2FB5" : "#9A9EB0"}
                  >
                    {mesCorto(p)}
                  </text>
                ))}
              </svg>
            ) : (
              <>
                <p className="my-2 text-xs text-muted-foreground">
                  Sin KPIs: se sigue su comisión.
                </p>
                <svg
                  viewBox="0 0 480 110"
                  className="w-full"
                  role="img"
                  aria-label="Comisión por mes"
                >
                  {fila.meses.map((v, i) => {
                    if (!v) return null;
                    const hh = (comisionDe(v) / maxCom) * 80;
                    return (
                      <g key={d.periodos[i]}>
                        <rect
                          x={10 + i * 39}
                          y={90 - hh}
                          width={26}
                          height={hh}
                          rx={3}
                          fill={i === m ? "#4C2FB5" : "#C9C2EF"}
                        />
                        <text
                          x={23 + i * 39}
                          y={104}
                          fontSize={9}
                          textAnchor="middle"
                          fill="#9A9EB0"
                        >
                          {mesCorto(d.periodos[i])}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </>
            )}
            <div className="my-1.5 flex flex-wrap gap-1">
              {d.periodos.map((p, i) =>
                fila.meses[i] ? (
                  <Pastilla key={p} activa={i === m} onClick={() => setM(i)}>
                    {mesCorto(p)}
                  </Pastilla>
                ) : null,
              )}
            </div>
            <p className="text-sm">
              <b>
                {formatPeriodo(d.periodos[m])}
                {x?.enCurso && ` (en curso, al día ${d.dia})`}
              </b>
              {x?.cumpl != null && (
                <span className={segTexto(x.cumpl)}> · {x.cumpl.toFixed(1)}%</span>
              )}
              {x?.enCurso && x.proyCumpl != null && (
                <span className="text-muted-foreground">
                  {" "}
                  → {x.proyCumpl.toFixed(1)}% al ritmo actual
                </span>
              )}
            </p>
            {!x || x.estado === "sin_datos" ? (
              <p className="mt-1 text-xs text-muted-foreground">Sin datos de este mes.</p>
            ) : (
              <>
                {!!x.kpis?.length && (
                  <table className="mt-1.5 w-full text-xs">
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th className="py-1 font-semibold">KPI</th>
                        <th className="text-right font-semibold">Meta</th>
                        <th className="text-right font-semibold">Real</th>
                        <th className="text-right font-semibold">Cumplimiento</th>
                      </tr>
                    </thead>
                    <tbody>
                      {x.kpis.map((kp) => (
                        <tr key={kp.k} className="border-b">
                          <td className="py-1">{kp.label}</td>
                          <td className="text-right">{valorKpi(kp.meta, kp.unidad as Unidad)}</td>
                          <td className="text-right">{valorKpi(kp.real, kp.unidad as Unidad)}</td>
                          <td className={cn("text-right font-semibold", segTexto(kp.p))}>
                            {pct(kp.p, 1)}
                          </td>
                        </tr>
                      ))}
                      <tr>
                        <td colSpan={3} className="py-1 font-semibold">
                          Cumplimiento de la meta
                        </td>
                        <td className={cn("text-right font-bold", segTexto(x.cumpl))}>
                          {pct(x.cumpl, 2)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                )}
                <p className="mt-2 text-xs text-muted-foreground">
                  {x.enCurso
                    ? "Mes en curso: montos a la fecha y proyección al ritmo actual."
                    : x.estado === "pagada" || x.estado === "aprobada"
                      ? `Mes cerrado (${x.estado === "pagada" ? "pagado" : "aprobado"}): snapshot de su liquidación.`
                      : "Mes cerrado, aún por aprobar."}
                </p>
                <div className="mt-1 space-y-0.5 text-sm">
                  <Linea l="Básico" v={soles(x.basico)} />
                  <Linea
                    l="Comisión"
                    v={`${soles(x.comision)}${x.enCurso && x.proyComision != null ? ` → ${soles(x.proyComision)}` : ""}`}
                  />
                  <Linea
                    l="Total"
                    fuerte
                    v={`${soles(x.total)}${x.enCurso && x.proyTotal != null ? ` → ${soles(x.proyTotal)}` : ""}`}
                  />
                </div>
              </>
            )}
          </div>
          <FeedbackPanel userId={fila.userId} nombre={fila.userName} feedback={feedback} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Linea({ l, v, fuerte }: { l: string; v: string; fuerte?: boolean }) {
  return (
    <div className={cn("flex justify-between border-t py-1", fuerte && "font-bold")}>
      <span>{l}</span>
      <span>{v}</span>
    </div>
  );
}

/** Fecha que representa la semana elegida del mes en curso (no pasa de hoy). */
function fechaDeSemana(semana: number) {
  const hoy = hoyLima();
  const dia = Math.min(Number(hoy.slice(8, 10)), (semana - 1) * 7 + 1);
  return `${hoy.slice(0, 8)}${String(dia).padStart(2, "0")}`;
}

function FeedbackPanel({
  userId,
  nombre,
  feedback,
}: {
  userId: string;
  nombre: string;
  feedback: Feedback[];
}) {
  const qc = useQueryClient();
  const semanaHoy = Math.min(5, Math.ceil(Number(hoyLima().slice(8, 10)) / 7));
  const venceDefecto = useMemo(
    () => new Date(Date.now() - 5 * 3600 * 1000 + 7 * 86400 * 1000).toISOString().slice(0, 10),
    [],
  );
  const [tipo, setTipo] = useState<Feedback["tipo"]>("reconocimiento");
  const [semana, setSemana] = useState(semanaHoy);
  const [visible, setVisible] = useState(true);
  const [texto, setTexto] = useState("");
  const [compromiso, setCompromiso] = useState("");
  const [vence, setVence] = useState(venceDefecto);
  const refrescar = () => qc.invalidateQueries({ queryKey: ["equipo", "comp", "seguimiento"] });

  const crear = useMutation({
    mutationFn: () =>
      crearFeedback({
        userId,
        tipo,
        texto: texto.trim(),
        compromiso: compromiso.trim() || undefined,
        vence: compromiso.trim() ? vence : undefined,
        visible,
        fecha: fechaDeSemana(semana),
      }),
    onSuccess: () => {
      toast.success("Feedback guardado");
      setTexto("");
      setCompromiso("");
      refrescar();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo guardar el feedback.")),
  });
  const cumplir = useMutation({
    mutationFn: (f: { id: string; cumplido: boolean }) =>
      actualizarFeedback(f.id, { cumplido: f.cumplido }),
    onSuccess: refrescar,
    onError: (e) => toast.error(errorTexto(e, "No se pudo actualizar.")),
  });
  const borrar = useMutation({
    mutationFn: (id: string) => borrarFeedback(id),
    onSuccess: () => {
      toast.success("Feedback borrado");
      refrescar();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo borrar.")),
  });

  return (
    <div className="min-w-0">
      <b className="text-sm">Feedback y seguimiento</b>
      <div className="mt-1.5 max-h-[300px] space-y-2 overflow-auto">
        {feedback.length === 0 && (
          <p className="text-xs text-muted-foreground">Aún no hay feedback.</p>
        )}
        {feedback.map((f) => {
          const t = FEEDBACK_TIPOS[f.tipo];
          return (
            <div key={f.id} className="rounded-lg border px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <Badge variant={t.variant}>
                  {t.emoji} {t.label}
                </Badge>
                <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  {f.fecha}
                  {f.semana ? ` · semana ${f.semana}` : ""} · {f.visible ? "visible" : "privado"}
                  <button
                    type="button"
                    aria-label="Borrar feedback"
                    className="ml-1 rounded p-0.5 hover:bg-muted"
                    onClick={() => borrar.mutate(f.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>
              <p className="mt-1 text-[12.5px]">{f.texto}</p>
              {f.compromiso && (
                <label
                  className={cn(
                    "mt-1.5 flex items-center gap-1.5 text-xs",
                    f.cumplido && "text-green-700",
                  )}
                >
                  <input
                    type="checkbox"
                    className="accent-primary"
                    checked={!!f.cumplido}
                    onChange={(e) => cumplir.mutate({ id: f.id, cumplido: e.target.checked })}
                  />
                  Compromiso: {f.compromiso}
                  {f.vence && ` · vence ${f.vence}`}
                </label>
              )}
              {f.autor && <p className="mt-1 text-[10.5px] text-muted-foreground">Por {f.autor}</p>}
            </div>
          );
        })}
      </div>
      <div className="mt-2 space-y-1.5 border-t pt-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Tipo de feedback"
            value={tipo}
            onChange={(e) => setTipo(e.target.value as Feedback["tipo"])}
            className={cn(selectClase, "w-auto text-xs")}
          >
            {(Object.keys(FEEDBACK_TIPOS) as Feedback["tipo"][]).map((t) => (
              <option key={t} value={t}>
                {FEEDBACK_TIPOS[t].emoji} {FEEDBACK_TIPOS[t].label}
              </option>
            ))}
          </select>
          <select
            aria-label="Semana"
            value={semana}
            onChange={(e) => setSemana(Number(e.target.value))}
            className={cn(selectClase, "w-auto text-xs")}
          >
            {Array.from({ length: semanaHoy }, (_, i) => i + 1).map((w) => (
              <option key={w} value={w}>
                Semana {w}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1 text-xs text-muted-foreground">
            <input
              type="checkbox"
              className="accent-primary"
              checked={visible}
              onChange={(e) => setVisible(e.target.checked)}
            />
            Visible para {nombre.split(" ")[0]}
          </label>
        </div>
        <textarea
          aria-label="Feedback"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Qué viste esta semana (dato + comportamiento)"
          className="h-14 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
        />
        <div className="flex gap-1.5">
          <Input
            aria-label="Compromiso"
            value={compromiso}
            onChange={(e) => setCompromiso(e.target.value)}
            placeholder="Compromiso (opcional)"
            className="flex-1"
          />
          <Input
            aria-label="Vence"
            type="date"
            value={vence}
            onChange={(e) => setVence(e.target.value)}
            className="w-40"
            disabled={!compromiso.trim()}
          />
        </div>
        <Button
          size="sm"
          disabled={texto.trim().length < 3 || crear.isPending}
          onClick={() => crear.mutate()}
        >
          {crear.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Guardar feedback
        </Button>
      </div>
      <Nota tono="blue">
        Lo marcado como visible aparece en Mi rendimiento de {nombre.split(" ")[0]}; lo privado solo
        lo ven el administrador y quien aprueba.
      </Nota>
    </div>
  );
}

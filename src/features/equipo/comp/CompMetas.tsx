"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Fragment, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  type AreaV2,
  accionMetas,
  getMetas,
  guardarMetas,
  publicarMetas,
  type Unidad,
} from "@/services/equipoCompService";
import { errorTexto, Pastilla, Seccion, Vacio } from "../EquipoUi";
import { formatPeriodo } from "../equipoFormat";
import { useCompOpciones } from "./CompColaboradores";
import { Nota, tonoCumpl } from "./CompUi";
import { AREAS, valorKpi } from "./compFormat";

const mesCorto = (p: string) => formatPeriodo(p).split(" ")[0];

/** Config. colaboradores › Metas por mes: planificar y publicar las metas del próximo mes (mockup v7). */
export function CompMetas() {
  const qc = useQueryClient();
  const op = useCompOpciones();
  const metas = useQuery({ queryKey: ["equipo", "comp", "metas"], queryFn: () => getMetas() });
  const [filtro, setFiltro] = useState<AreaV2 | "todas">("todas");
  const [pct, setPct] = useState(5);
  const refrescar = () => qc.invalidateQueries({ queryKey: ["equipo", "comp"] });

  const guardar = useMutation({
    mutationFn: (v: { userId: string; k: string; meta: number | null }) =>
      guardarMetas(metas.data?.periodo as string, [v]),
    onSuccess: (r) => {
      if (r.vueltaABorrador) toast.info("Las metas volvieron a borrador: publícalas otra vez.");
      refrescar();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo guardar la meta.")),
  });
  const accion = useMutation({
    mutationFn: (a: "copiar" | "subir_pct" | "proyeccion") =>
      accionMetas(metas.data?.periodo as string, a, {
        pct: a === "subir_pct" ? pct : undefined,
        area: filtro === "todas" ? undefined : filtro,
      }),
    onSuccess: (r) => {
      toast.success(
        `Metas de ${formatPeriodo(metas.data?.periodo ?? "")} actualizadas (borrador) · ${r.actualizados}`,
      );
      refrescar();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo actualizar.")),
  });
  const publicar = useMutation({
    mutationFn: () => publicarMetas(metas.data?.periodo as string),
    onSuccess: () => {
      toast.success(
        `Metas de ${formatPeriodo(metas.data?.periodo ?? "")} publicadas · los colaboradores ya las ven`,
      );
      refrescar();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo publicar.")),
  });

  if (metas.isLoading) return <Skeleton className="h-64 w-full rounded-xl" />;
  if (metas.isError || !metas.data)
    return <Vacio texto={errorTexto(metas.error, "No se pudieron cargar las metas.")} />;

  const M = metas.data;
  const dia = op.data?.diaHoy ?? 1;
  const abierta = dia >= M.planDesde;
  const editable = M.editable && abierta;
  const publicada = M.plan.status === "publicada";
  const filas = M.filas.filter((f) => filtro === "todas" || f.area === filtro);
  const P = formatPeriodo(M.periodo);
  const areaLabel = (a: AreaV2) => op.data?.areas[a]?.label ?? a;
  const ocupado = accion.isPending || publicar.isPending;

  return (
    <div className="space-y-4">
      <Seccion>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-montserrat text-base font-bold">
              Metas de {P}{" "}
              <Badge variant={publicada ? "success" : "warning"} className="ml-1 align-middle">
                {publicada
                  ? `Publicadas${M.plan.publicadoEn ? ` el ${new Date(M.plan.publicadoEn).toLocaleDateString("es-PE")}` : ""}`
                  : "Borrador"}
              </Badge>
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {abierta
                ? `Planificación abierta desde el día ${M.planDesde}.`
                : `Se abre el día ${M.planDesde}.`}{" "}
              Al cierre (1 de {mesCorto(M.periodo).toLowerCase()}, 00:05):{" "}
              {publicada
                ? "se usan estas metas."
                : M.renovacion === "copiar"
                  ? `si no las publicas, se copian las de ${mesCorto(M.actual).toLowerCase()} (renovación automática).`
                  : `si no las publicas, ${mesCorto(M.periodo).toLowerCase()} queda sin metas hasta que lo hagas.`}
            </p>
          </div>
          {M.editable && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!abierta || ocupado}
                onClick={() => accion.mutate("copiar")}
              >
                Copiar {mesCorto(M.actual).toLowerCase()}
              </Button>
              <span className="inline-flex items-center gap-1 rounded-md border px-2 text-sm">
                +
                <input
                  aria-label="Porcentaje a subir"
                  type="number"
                  value={pct}
                  onChange={(e) => setPct(Number(e.target.value) || 0)}
                  className="h-8 w-12 bg-transparent text-right outline-none"
                />
                %
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!abierta || ocupado}
                onClick={() => accion.mutate("subir_pct")}
              >
                % a todos
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!abierta || ocupado}
                onClick={() => accion.mutate("proyeccion")}
              >
                Usar proyección de {mesCorto(M.actual).toLowerCase()}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!abierta || ocupado || M.filas.length === 0}
                onClick={() => publicar.mutate()}
              >
                {publicar.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                {publicada
                  ? "Volver a publicar"
                  : `Publicar metas de ${mesCorto(M.periodo).toLowerCase()}`}
              </Button>
            </div>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Pastilla activa={filtro === "todas"} onClick={() => setFiltro("todas")}>
            Todas
          </Pastilla>
          {AREAS.map((a) => (
            <Pastilla key={a} activa={filtro === a} onClick={() => setFiltro(a)}>
              {areaLabel(a)}
            </Pastilla>
          ))}
        </div>
      </Seccion>

      <Seccion>
        {filas.length === 0 ? (
          <Vacio texto="Nadie de esta área cobra por KPIs con meta." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3">Colaborador</th>
                  <th className="py-2 pr-3">KPI</th>
                  <th className="py-2 pr-3 text-right">{mesCorto(M.anterior)} · meta</th>
                  <th className="py-2 pr-3 text-right">{mesCorto(M.anterior)} · real</th>
                  <th className="py-2 pr-3 text-right">{mesCorto(M.anterior)} · %</th>
                  <th className="py-2 pr-3 text-right">{mesCorto(M.actual)} · meta</th>
                  <th className="py-2 pr-3 text-right">{mesCorto(M.actual)} · proyección</th>
                  <th className="py-2 pr-3">{mesCorto(M.periodo)} · meta</th>
                  <th className="py-2 text-right">vs {mesCorto(M.actual).toLowerCase()}</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <Fragment key={f.userId}>
                    {f.kpis.map((k, i) => {
                      const u = k.unidad as Unidad;
                      return (
                        <tr key={`${f.userId}-${k.k}`} className={cn(i === 0 && "border-t")}>
                          {i === 0 && (
                            <td rowSpan={f.kpis.length} className="py-2 pr-3 align-top">
                              <b className="font-medium">{f.userName}</b>
                              <span className="block text-[11px] text-muted-foreground">
                                {areaLabel(f.area)}
                                {f.cargo ? ` · ${f.cargo}` : ""}
                              </span>
                            </td>
                          )}
                          <td className="py-1.5 pr-3">
                            {k.label}
                            {k.dir === "down" && <span className="text-muted-foreground"> ↓</span>}
                          </td>
                          <td className="py-1.5 pr-3 text-right">
                            {valorKpi(k.anterior?.meta, u)}
                          </td>
                          <td className="py-1.5 pr-3 text-right">
                            {valorKpi(k.anterior?.real, u)}
                          </td>
                          <td
                            className={cn(
                              "py-1.5 pr-3 text-right font-medium",
                              tonoCumpl(k.anterior?.p).texto,
                            )}
                          >
                            {k.anterior?.p == null ? "—" : `${k.anterior.p.toFixed(1)}%`}
                          </td>
                          <td className="py-1.5 pr-3 text-right">{valorKpi(k.actual.meta, u)}</td>
                          <td className="py-1.5 pr-3 text-right">
                            {valorKpi(k.actual.proyeccion, u)}
                          </td>
                          <td className="py-1.5 pr-3">
                            <MetaInput
                              key={`${k.k}-${k.siguiente}`}
                              label={`Meta de ${P} · ${k.label} · ${f.userName}`}
                              valor={k.siguiente}
                              disabled={!editable || guardar.isPending}
                              onGuardar={(meta) =>
                                guardar.mutate({ userId: f.userId, k: k.k, meta })
                              }
                            />
                          </td>
                          <td
                            className={cn(
                              "py-1.5 text-right",
                              k.vsActual == null || k.vsActual === 0
                                ? "text-muted-foreground"
                                : k.vsActual > 0
                                  ? "text-green-700 dark:text-green-300"
                                  : "text-red-700 dark:text-red-300",
                            )}
                          >
                            {k.vsActual == null || k.vsActual === 0
                              ? "="
                              : `${k.vsActual > 0 ? "+" : ""}${k.vsActual.toFixed(1)}%`}
                          </td>
                        </tr>
                      );
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Nota tono="blue" className="mt-3">
          Aquí solo se planifican las <b>metas</b>. Para cambiar el esquema de {P} (montos, escala,
          condiciones), en Colaboradores elige {formatPeriodo(M.actual)}, edita y guarda con{" "}
          <b>“Aplicar desde {P}”</b>. Las metas de {formatPeriodo(M.actual)} no cambian y el
          colaborador ve sus metas de {P} cuando las publicas.
        </Nota>
      </Seccion>
    </div>
  );
}

function MetaInput({
  label,
  valor,
  disabled,
  onGuardar,
}: {
  label: string;
  valor: number | null;
  disabled: boolean;
  onGuardar: (v: number | null) => void;
}) {
  const [v, setV] = useState(valor == null ? "" : String(valor));
  return (
    <Input
      aria-label={label}
      type="number"
      step="0.1"
      value={v}
      disabled={disabled}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        const n = v === "" ? null : Number(v);
        if (n !== valor && (n === null || Number.isFinite(n))) onGuardar(n);
      }}
      className="h-8 w-28"
    />
  );
}

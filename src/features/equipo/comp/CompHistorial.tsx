"use client";

import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type CambioLog,
  getCompColaboradores,
  getHistorialColaborador,
  getHistorialComp,
  type ResumenMes,
} from "@/services/equipoCompService";
import { errorTexto, Seccion, Vacio } from "../EquipoUi";
import { formatPeriodo } from "../equipoFormat";
import { COMP_KEYS, useCompOpciones } from "./CompColaboradores";
import { Nota, selectClase } from "./CompUi";
import { soles } from "./compFormat";

export const ESTADO_MES: Record<string, string> = {
  estimada: "Estimada",
  por_aprobar: "Por aprobar",
  observada: "Observada",
  aprobada: "Aprobada",
  pagada: "Pagada",
  sin_datos: "Sin datos",
};

export const varianteEstado = (e: ResumenMes["estado"], enCurso?: boolean) =>
  enCurso
    ? "secondary"
    : e === "aprobada" || e === "pagada"
      ? "success"
      : e === "observada"
        ? "error"
        : e === "sin_datos"
          ? "secondary"
          : "warning";

const pct = (n: number | null | undefined, d = 1) => (n == null ? "—" : `${n.toFixed(d)}%`);

const TIPO_LOG: Record<string, string> = {
  config: "Configuración",
  alta: "Alta",
  baja: "Baja",
  reglas: "Reglas generales",
  metas: "Metas",
  asistencia: "Asistencia",
  ajuste: "Ajuste",
  aprobacion: "Aprobación",
  reversion: "Reversión",
  observacion: "Observación",
  pago: "Pago",
  feedback: "Feedback",
};

const corto = (v: string | null) => (v == null ? "—" : v.length > 60 ? `${v.slice(0, 60)}…` : v);

export const cambioLogTexto = (l: CambioLog) => {
  const partes = [TIPO_LOG[l.tipo] ?? l.tipo];
  if (l.campo) partes.push(l.campo);
  if (l.antes != null || l.despues != null) partes.push(`${corto(l.antes)} → ${corto(l.despues)}`);
  return `${partes.join(" · ")}${l.motivo ? ` (motivo: ${l.motivo})` : ""}`;
};

/**
 * Config. colaboradores › Historial (mockup v7): meses de cada colaborador con su versión de configuración y el registro
 * de cambios de Comisiones. `extra` deja el historial de metas y funciones de la versión anterior.
 */
export function CompHistorial({ extra }: { extra?: ReactNode }) {
  const op = useCompOpciones();
  const colab = useQuery({
    queryKey: [...COMP_KEYS.colaboradores, op.data?.periodoActual],
    queryFn: () => getCompColaboradores(op.data?.periodoActual),
    enabled: !!op.data,
  });
  const [userId, setUserId] = useState<string>("");
  const sel = userId || colab.data?.[0]?.userId || "";
  const hist = useQuery({
    queryKey: ["equipo", "comp", "historial-colaborador", sel],
    queryFn: () => getHistorialColaborador(sel),
    enabled: !!sel,
  });
  const log = useQuery({
    queryKey: ["equipo", "comp", "historial"],
    queryFn: () => getHistorialComp({}),
  });
  const H = hist.data;

  return (
    <div className="space-y-4">
      <Seccion
        titulo="Historial por colaborador"
        extra={
          colab.data && colab.data.length > 0 ? (
            <select
              aria-label="Colaborador"
              value={sel}
              onChange={(e) => setUserId(e.target.value)}
              className={selectClase}
            >
              {colab.data.map((c) => (
                <option key={c.userId} value={c.userId}>
                  {c.userName}
                </option>
              ))}
            </select>
          ) : undefined
        }
      >
        {colab.data?.length === 0 && <Vacio texto="Aún nadie tiene comisiones configuradas." />}
        {hist.isLoading && <Skeleton className="h-32 w-full" />}
        {hist.isError && <Vacio texto={errorTexto(hist.error, "No se pudo leer el historial.")} />}
        {H && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3">Mes</th>
                  <th className="py-2 pr-3">Versión de configuración</th>
                  <th className="py-2 pr-3 text-right">Cumplimiento</th>
                  <th className="py-2 pr-3 text-right">Comisión</th>
                  <th className="py-2 pr-3 text-right">Total</th>
                  <th className="py-2">Estado</th>
                </tr>
              </thead>
              <tbody>
                {H.filas.map((f) => (
                  <tr key={f.periodo} className="border-b last:border-0">
                    <td className="py-2 pr-3 font-medium">{formatPeriodo(f.periodo)}</td>
                    <td className="py-2 pr-3 text-xs">
                      {f.cambios.length
                        ? f.cambios.join(" · ")
                        : f.igualA
                          ? `Igual a ${formatPeriodo(f.igualA).toLowerCase()} (renovada)`
                          : "Versión base"}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {pct(f.cumpl)}
                      {f.enCurso && f.proyCumpl != null && (
                        <span className="text-muted-foreground"> → {pct(f.proyCumpl)}</span>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {f.comision == null ? "—" : soles(f.comision)}
                      {f.enCurso && f.proyComision != null && (
                        <span className="text-muted-foreground"> → {soles(f.proyComision)}</span>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {f.total == null ? "—" : soles(f.total)}
                    </td>
                    <td className="py-2">
                      <Badge variant={varianteEstado(f.estado, f.enCurso)}>
                        {f.enCurso ? "Estimada (en curso)" : (ESTADO_MES[f.estado] ?? f.estado)}
                      </Badge>
                    </td>
                  </tr>
                ))}
                <tr>
                  <td className="py-2 pr-3 font-medium">{formatPeriodo(H.siguiente.periodo)}</td>
                  <td className="py-2 pr-3 text-xs">
                    {H.siguiente.cambios.length
                      ? H.siguiente.cambios.join(" · ")
                      : H.siguiente.renovacion === "copiar"
                        ? `Se renovará igual a ${formatPeriodo(H.actual).toLowerCase()} al cierre`
                        : "Sin metas hasta publicar"}
                  </td>
                  <td colSpan={3} className="py-2 pr-3 text-right text-muted-foreground">
                    —
                  </td>
                  <td className="py-2">
                    <Badge variant={H.siguiente.plan === "publicada" ? "success" : "warning"}>
                      {H.siguiente.plan === "publicada" ? "Metas publicadas" : "Planificación"}
                    </Badge>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
        <Nota tono="blue" className="mt-3">
          Cada mes guarda su versión: lo aprobado queda congelado con su snapshot, el mes en curso
          se puede ajustar (metas con motivo desde el día de bloqueo) y el próximo se planifica en
          Metas por mes.
        </Nota>
      </Seccion>

      <Seccion titulo="Registro de cambios">
        <p className="mb-2 text-xs text-muted-foreground">
          Configuración, reglas, metas, asistencia, ajustes, aprobaciones y observaciones.
        </p>
        {log.isLoading && <Skeleton className="h-32 w-full" />}
        {log.isError && <Vacio texto={errorTexto(log.error, "No se pudo leer el registro.")} />}
        {log.data?.length === 0 && <Vacio texto="Aún no hay cambios." />}
        {!!log.data?.length && (
          <div className="max-h-[480px] overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3">Fecha</th>
                  <th className="py-2 pr-3">Usuario</th>
                  <th className="py-2 pr-3">Colaborador</th>
                  <th className="py-2">Cambio</th>
                </tr>
              </thead>
              <tbody>
                {log.data.slice(0, 200).map((l) => (
                  <tr key={l.id} className="border-b align-top last:border-0">
                    <td className="whitespace-nowrap py-1.5 pr-3 text-xs">
                      {new Date(l.en).toLocaleString("es-PE")}
                    </td>
                    <td className="py-1.5 pr-3 text-xs">{l.por ?? "Sistema"}</td>
                    <td className="py-1.5 pr-3 text-xs">
                      {l.userName ?? "—"}
                      {l.periodo ? ` · ${formatPeriodo(l.periodo)}` : ""}
                    </td>
                    <td className="py-1.5 text-xs">{cambioLogTexto(l)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Seccion>
      {extra}
    </div>
  );
}

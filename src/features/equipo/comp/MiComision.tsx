"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  type Feedback,
  type FilaLiquidacion,
  getHistorialColaborador,
  getMiLiquidacion,
  type MiLiquidacion,
  observarMiLiquidacion,
  type Unidad,
} from "@/services/equipoCompService";
import { errorTexto, Kpi, periodoActual, Seccion, Vacio } from "../EquipoUi";
import { formatPeriodo } from "../equipoFormat";
import { COMP_KEYS, useCompOpciones } from "./CompColaboradores";
import { ESTADO_MES, varianteEstado } from "./CompHistorial";
import { FEEDBACK_TIPOS } from "./CompSeguimiento";
import { Desglose, Escalera, Nota, TablaKpis } from "./CompUi";
import { ESTADO_LIQ, soles, textoRegla, unidadCondicion, valorKpi } from "./compFormat";

/**
 * «Mi rendimiento › Comisiones» con el esquema v2. Si la persona no tiene esquema v2,
 * muestra `sinEsquema` (la vista de comisiones anterior).
 */
export function MiComision({
  periodo,
  userId,
  propio,
  sinEsquema,
}: {
  periodo: string;
  userId?: string;
  /** La persona mira su propia liquidación (solo ella puede observarla). */
  propio: boolean;
  sinEsquema: ReactNode;
}) {
  const qc = useQueryClient();
  const op = useCompOpciones();
  const q = useQuery({
    queryKey: COMP_KEYS.mi(periodo, userId),
    queryFn: () => getMiLiquidacion(periodo, userId),
  });
  const [abrir, setAbrir] = useState(false);
  const [texto, setTexto] = useState("");
  const observar = useMutation({
    mutationFn: () => observarMiLiquidacion(periodo, texto.trim()),
    onSuccess: () => {
      toast.success("Observación enviada a tu administrador");
      setAbrir(false);
      setTexto("");
      qc.invalidateQueries({ queryKey: ["equipo", "comp"] });
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo enviar la observación.")),
  });

  if (q.isLoading || op.isLoading) return <Skeleton className="h-72 w-full rounded-xl" />;
  if (q.isError) return <Vacio texto={errorTexto(q.error, "No se pudo leer tu comisión.")} />;
  if (!q.data?.configurado || !op.data) return sinEsquema;

  const { fila, reglas, puedeObservar } = q.data;
  const c = fila.config;
  const r = fila.resultado;
  const misMeses = (
    <MisMeses userId={userId} periodo={periodo} fila={fila} data={q.data} unidades={op.data.kpis} />
  );
  // Plan solo con sueldo básico: no hay comisión que explicar.
  if (!Object.values(c.comp).some(Boolean))
    return (
      <div className="space-y-4">
        <Nota tono="blue">
          Tu plan de {formatPeriodo(periodo).toLowerCase()} es solo sueldo básico ({soles(r.basico)}
          ).
        </Nota>
        <FeedbackLider feedback={q.data.feedback} />
        {misMeses}
      </div>
    );
  const enCurso = periodo === (q.data.actual ?? periodoActual());
  const P = enCurso ? fila.proyeccion : null;
  const perdido = Math.max(0, r.bruto - r.comision);
  const kpiBajo = [...r.kpiRows]
    .filter((x) => x.p !== null)
    .sort((a, b) => (a.p ?? 0) - (b.p ?? 0))[0];
  const e = ESTADO_LIQ[fila.estado];
  const cerrada = fila.estado === "aprobada" || fila.estado === "pagada";
  const cards: Array<{ label: string; valor: string; detalle: string; tono?: "ok" | "brand" }> = [];
  if (c.comp.kpi)
    cards.push({
      label: "Cumplimiento",
      valor: r.cumpl === null ? "—" : `${r.cumpl.toFixed(1)}%`,
      detalle: r.tramo ? `tramo ≥ ${r.tramo.min}% · ${soles(r.parts.kpi)}` : "aún sin tramo",
      tono: r.cumpl !== null && r.cumpl >= 100 ? "ok" : undefined,
    });
  if (c.comp.unidad)
    cards.push({
      label: "Por unidad",
      valor: soles(r.parts.unidad),
      detalle: `${r.uN} ${op.data.bases[c.unidad.base] ?? c.unidad.base}`,
    });
  if (c.comp.vol)
    cards.push({
      label: "Bono por volumen",
      valor: soles(r.parts.vol),
      detalle: r.vNext
        ? `te faltan ${Math.max(0, Math.ceil(r.vNext.min - r.vN))} para ${soles(r.vNext.monto)}`
        : `${r.vN} en el mes`,
    });
  if (c.comp.pct)
    cards.push({
      label: "% de facturación",
      valor: soles(r.parts.pct),
      detalle: `${c.pct.pct}% de ${soles(r.pctBase)}`,
    });

  return (
    <div className="space-y-4">
      {P && (
        <Nota tono="blue">
          {formatPeriodo(periodo)} en curso
          {q.data.dia ? ` (día ${q.data.dia})` : ""}. Al ritmo actual llegarías a{" "}
          <b>{P.cumpl === null ? "—" : `${P.cumpl.toFixed(1)}%`}</b>
          {P.tramo ? ` → tramo ≥ ${P.tramo.min}%` : ""} y cobrarías <b>{soles(P.comision)}</b> de
          comisión.
          {P.next && P.faltaPts !== null
            ? ` Te faltan ${P.faltaPts.toFixed(1)} pts para ${soles(P.next.monto)}.`
            : ""}
        </Nota>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          label={
            enCurso
              ? "Comisión estimada a la fecha"
              : cerrada
                ? "Comisión aprobada"
                : "Comisión por aprobar"
          }
          valor={soles(r.comision)}
          detalle={
            <span className="flex flex-wrap items-center gap-1.5">
              <Badge variant={e.variant}>{e.label}</Badge>
              {r.rulesHit.length > 0 ? (
                <span className="text-red-700 dark:text-red-300">
                  Perdiste {soles(perdido)} por condiciones
                </span>
              ) : (
                <span>Cumples todas tus condiciones</span>
              )}
            </span>
          }
          tono="brand"
        />
        {cards.map((k) => (
          <Kpi key={k.label} label={k.label} valor={k.valor} detalle={k.detalle} tono={k.tono} />
        ))}
        <Kpi
          label="Total del mes"
          valor={soles(r.total)}
          detalle={c.basico.on ? `incluye básico ${soles(r.basico)}` : "solo comisión"}
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          {c.comp.kpi && (
            <Seccion titulo={`Mis KPIs — ${formatPeriodo(periodo)}`}>
              <TablaKpis fila={fila} op={op.data} />
              {kpiBajo && kpiBajo.p !== null && (
                <Nota tono="blue" className="mt-3">
                  Tu KPI más bajo es <b>{op.data.kpis[kpiBajo.k]?.label ?? kpiBajo.k}</b> (
                  {kpiBajo.p.toFixed(1)}%). Subirlo es lo que más mueve tu promedio.
                </Nota>
              )}
              <Escalera
                config={c}
                resultado={r}
                enCurso={propio && !cerrada && periodo === periodoActual()}
              />
            </Seccion>
          )}
          {c.rules.length > 0 && (
            <Seccion titulo="Mis condiciones">
              <ul className="divide-y">
                {c.rules.map((x, i) => {
                  const hit = r.rulesHit.find((h) => h.i === i);
                  return (
                    // biome-ignore lint/suspicious/noArrayIndexKey: condiciones en orden de la configuración
                    <li key={i} className="flex items-start justify-between gap-3 py-2 text-sm">
                      <span>
                        {hit ? "🔴" : "🟢"} {textoRegla(x, op.data)}
                      </span>
                      <span
                        className={cn(
                          "shrink-0 text-xs",
                          hit
                            ? "font-semibold text-red-700 dark:text-red-300"
                            : "text-muted-foreground",
                        )}
                      >
                        {hit
                          ? `tienes ${valorKpi(hit.valor, unidadCondicion(x.cond))} · −${soles(hit.lost)}`
                          : "cumples"}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {c.rules.some((x) => x.cond === "faltas_inj") && (
                <Nota tono="amber" className="mt-3">
                  Si vas a faltar, avisa y justifica: una falta sin justificar te hace perder el
                  bono.
                </Nota>
              )}
            </Seccion>
          )}
          <FeedbackLider feedback={q.data.feedback} />
        </div>
        <div className="space-y-4">
          <Seccion titulo="Cómo se calcula">
            <Desglose fila={fila} reglas={reglas} />
          </Seccion>
          {fila.respuesta && (
            <Nota tono="green">
              <b>Respuesta de tu administrador:</b> «{fila.respuesta}»
            </Nota>
          )}
          {fila.estado === "observada" && fila.observacion && (
            <Nota tono="amber">
              <b>Observaste esta liquidación:</b> «{fila.observacion}». Tu administrador la revisará
              antes de aprobarla.
            </Nota>
          )}
          {cerrada && (
            <Nota tono="green">
              Liquidación {fila.estado === "pagada" ? "pagada" : "aprobada"}
              {fila.aprobadoPor ? ` por ${fila.aprobadoPor}` : ""}. El pago lo coordina tu empresa.
            </Nota>
          )}
          {propio && puedeObservar && !cerrada && (
            <Seccion titulo="¿Algo no cuadra?">
              {abrir ? (
                <div className="space-y-2">
                  <Textarea
                    aria-label="Observación"
                    placeholder="Ejemplo: el pedido 1234 lo confirmé yo y no aparece."
                    value={texto}
                    onChange={(ev) => setTexto(ev.target.value)}
                    rows={3}
                  />
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setAbrir(false)}>
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={texto.trim().length < 5 || observar.isPending}
                      onClick={() => observar.mutate()}
                    >
                      {observar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Enviar
                      observación
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">
                    Cuéntale a tu administrador antes de que apruebe el mes.
                  </p>
                  <Button type="button" size="sm" variant="outline" onClick={() => setAbrir(true)}>
                    Observar
                  </Button>
                </div>
              )}
            </Seccion>
          )}
        </div>
      </div>
      {misMeses}
    </div>
  );
}

/** Feedback visible que el líder dejó a la persona (Seguimiento del año). */
function FeedbackLider({ feedback }: { feedback?: Feedback[] }) {
  const lista = [...(feedback ?? [])]
    .filter((f) => f.visible)
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
  if (!lista.length) return null;
  return (
    <Seccion titulo="Feedback de tu líder">
      <ul className="divide-y">
        {lista.map((f) => {
          const t = FEEDBACK_TIPOS[f.tipo];
          return (
            <li key={f.id} className="py-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={t.variant}>
                  {t.emoji} {t.label}
                </Badge>
                <span className="text-[11px] text-muted-foreground">
                  {f.fecha.slice(0, 10)}
                  {f.semana ? ` · semana ${f.semana}` : ""}
                </span>
              </div>
              <p className="mt-1 text-[13px]">{f.texto}</p>
              {f.compromiso && (
                <p
                  className={cn(
                    "mt-1 text-xs",
                    f.cumplido
                      ? "text-green-700 dark:text-green-300"
                      : "text-yellow-700 dark:text-yellow-300",
                  )}
                >
                  {f.cumplido ? "✓" : "○"} Compromiso: {f.compromiso}
                  {f.vence ? ` · vence ${f.vence.slice(0, 10)}` : ""}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </Seccion>
  );
}

const pct = (v?: number | null) => (v == null ? "—" : `${v.toFixed(1)}%`);

/** «Mis meses»: el año mes a mes y, si ya se publicaron, las metas del mes siguiente. */
function MisMeses({
  userId,
  periodo,
  fila,
  data,
  unidades,
}: {
  userId?: string;
  periodo: string;
  fila: FilaLiquidacion;
  data: Extract<MiLiquidacion, { configurado: true }>;
  unidades: Record<string, { label: string; unidad: string } | undefined>;
}) {
  const h = useQuery({
    queryKey: ["equipo", "comp", "mis-meses", userId ?? "yo"],
    queryFn: () => getHistorialColaborador(userId),
  });
  const sig = data.siguiente;
  const metas = data.metasSiguiente ?? [];
  return (
    <Seccion titulo="Mis meses">
      {h.isLoading && <Skeleton className="h-28 w-full" />}
      {h.isError && <Vacio texto={errorTexto(h.error, "No se pudo leer tus meses.")} />}
      {h.data && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3">Mes</th>
                <th className="py-2 pr-3 text-right">Cumplimiento</th>
                <th className="py-2 pr-3 text-right">Comisión</th>
                <th className="py-2 pr-3 text-right">Total</th>
                <th className="py-2">Estado</th>
              </tr>
            </thead>
            <tbody>
              {[...h.data.filas].reverse().map((f) => (
                <tr key={f.periodo} className="border-b last:border-0">
                  <td className="py-2 pr-3 font-medium">{formatPeriodo(f.periodo)}</td>
                  <td className="py-2 pr-3 text-right">
                    {pct(f.cumpl)}
                    {f.enCurso && f.proyCumpl != null && (
                      <span className="text-muted-foreground"> → {pct(f.proyCumpl)}</span>
                    )}
                  </td>
                  <td className="py-2 pr-3 text-right">
                    {f.comision == null ? "—" : soles(f.comision)}
                  </td>
                  <td className="py-2 pr-3 text-right">{f.total == null ? "—" : soles(f.total)}</td>
                  <td className="py-2">
                    <Badge variant={varianteEstado(f.estado, f.enCurso)}>
                      {f.enCurso ? "Estimada" : (ESTADO_MES[f.estado] ?? f.estado)}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {sig?.publicada && metas.length > 0 ? (
        <div className="mt-4">
          <div className="flex items-center gap-2 text-sm font-semibold">
            Mis metas de {formatPeriodo(sig.periodo).toLowerCase()}
            <Badge variant="success">publicadas</Badge>
          </div>
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-1.5 pr-3">KPI</th>
                <th className="py-1.5 pr-3 text-right">{formatPeriodo(periodo)}</th>
                <th className="py-1.5 text-right">{formatPeriodo(sig.periodo)}</th>
              </tr>
            </thead>
            <tbody>
              {metas.map((m) => {
                const u = (m.unidad || unidades[m.k]?.unidad || "ped") as Unidad;
                const antes = fila.config.kpis[m.k]?.meta ?? null;
                return (
                  <tr key={m.k} className="border-b last:border-0">
                    <td className="py-1.5 pr-3">{m.label}</td>
                    <td className="py-1.5 pr-3 text-right text-muted-foreground">
                      {antes == null ? "—" : valorKpi(antes, u)}
                    </td>
                    <td className="py-1.5 text-right font-semibold">
                      {m.meta == null ? "—" : valorKpi(m.meta, u)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        sig && (
          <p className="mt-3 text-xs text-muted-foreground">
            Tus metas de {formatPeriodo(sig.periodo).toLowerCase()} aparecerán aquí cuando se
            publiquen.
          </p>
        )
      )}
    </Seccion>
  );
}

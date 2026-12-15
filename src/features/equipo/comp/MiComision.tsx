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
import { getMiLiquidacion, observarMiLiquidacion } from "@/services/equipoCompService";
import { errorTexto, Kpi, periodoActual, Seccion, Vacio } from "../EquipoUi";
import { formatPeriodo } from "../equipoFormat";
import { COMP_KEYS, useCompOpciones } from "./CompColaboradores";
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
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          label={cerrada ? "Comisión aprobada" : "Comisión estimada"}
          valor={soles(r.comision)}
          detalle={<Badge variant={e.variant}>{e.label}</Badge>}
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
            </Seccion>
          )}
        </div>
        <div className="space-y-4">
          <Seccion titulo="Cómo se calcula">
            <Desglose fila={fila} reglas={reglas} />
          </Seccion>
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
    </div>
  );
}

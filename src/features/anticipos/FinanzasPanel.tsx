"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, PiggyBank, Receipt, RotateCcw, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import { anticipoError, getFinanzas, getMetricas } from "@/services/anticiposService";
import { ANTICIPOS_KEYS, Barra, btnSm, btnSmPrimary, Caja, Cargando, Nota } from "./AnticiposUi";
import { fecha, fechaHora, METODO_LABEL, money } from "./anticiposFormat";

function Kpi({
  icon,
  titulo,
  valor,
  pie,
  tone,
}: {
  icon: ReactNode;
  titulo: string;
  valor: ReactNode;
  pie?: ReactNode;
  tone?: "warn";
}) {
  return (
    <div
      className={`flex items-center gap-3 rounded-2xl border bg-card p-4 ${tone === "warn" ? "border-amber-200 bg-amber-50/40" : ""}`}
    >
      <span className="rounded-xl bg-primary/10 p-2.5 text-primary">{icon}</span>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{titulo}</p>
        <p className="text-xl font-semibold tabular-nums">{valor}</p>
        {pie && <p className="truncate text-[11px] text-muted-foreground">{pie}</p>}
      </div>
    </div>
  );
}

const MOV_LABEL: Record<string, string> = {
  CUSTODIA_INGRESO: "Abono (custodia)",
  DEVOLUCION_EGRESO: "Devolución",
  PENALIDAD_INGRESO: "Penalidad",
  APLICADO_VENTA: "Aplicado a venta",
  SALDO_FAVOR: "Saldo a favor",
};
const ENTRA = new Set(["CUSTODIA_INGRESO", "PENALIDAD_INGRESO"]);

/** Finanzas de anticipos: custodia, cola por validar, devoluciones y movimientos (la tienda elegida). */
export function FinanzasAnticiposView({
  storeId,
  onVer,
}: {
  storeId: string;
  onVer: (anticipoId: string, tab?: "res" | "abo") => void;
}) {
  const q = useQuery({
    queryKey: ANTICIPOS_KEYS.finanzas(storeId),
    queryFn: () => getFinanzas(storeId),
  });
  if (q.isLoading) return <Cargando />;
  if (q.isError || !q.data) return <Nota tone="danger">{anticipoError(q.error)}</Nota>;
  const f = q.data;
  return (
    <div className="space-y-4" data-testid="finanzas-anticipos">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          icon={<PiggyBank className="h-5 w-5" />}
          titulo="Dinero en custodia"
          valor={money(f.custodia)}
          pie={`${f.anticipos_activos} anticipos vivos · pasivo, no ingreso`}
        />
        <Kpi
          icon={<Receipt className="h-5 w-5" />}
          titulo="Abonos por validar"
          valor={f.por_validar.cantidad}
          pie={`${money(f.por_validar.monto)} reportados`}
          tone={f.por_validar.cantidad ? "warn" : undefined}
        />
        <Kpi
          icon={<RotateCcw className="h-5 w-5" />}
          titulo="Devoluciones pendientes"
          valor={f.devoluciones_pendientes.length}
          tone={f.devoluciones_pendientes.length ? "warn" : undefined}
        />
        <Kpi
          icon={<Wallet className="h-5 w-5" />}
          titulo="Saldo a favor de clientes"
          valor={money(f.totales.saldo_favor)}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <Caja titulo={`Cola de validación (${f.por_validar.cantidad})`}>
          {f.por_validar.items.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No hay abonos por validar.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-2 font-medium">Anticipo</th>
                    <th className="py-2 pr-2 font-medium">Cliente</th>
                    <th className="py-2 pr-2 font-medium">Monto</th>
                    <th className="py-2 pr-2 font-medium">Método</th>
                    <th className="py-2 pr-2 font-medium">Reportado</th>
                    <th className="py-2 text-right font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {f.por_validar.items.map((x) => (
                    <tr key={x.id} className="border-t">
                      <td className="py-2 pr-2 font-medium">{x.anticipo_codigo}</td>
                      <td className="py-2 pr-2">
                        {x.cliente}
                        {x.vendedora && (
                          <span className="block text-[11px] text-muted-foreground">
                            {x.vendedora}
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-2 font-semibold tabular-nums">{money(x.monto)}</td>
                      <td className="py-2 pr-2">
                        {METODO_LABEL[x.metodo] ?? x.metodo}
                        {x.n_operacion && (
                          <span className="block text-[11px] text-muted-foreground">
                            Op. {x.n_operacion}
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-2 text-xs text-muted-foreground">
                        {fechaHora(x.created_at)}
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          className={btnSmPrimary}
                          onClick={() => onVer(x.anticipo_id, "abo")}
                        >
                          Validar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Caja>

        <div className="space-y-4">
          <Caja titulo="Devoluciones pendientes">
            {f.devoluciones_pendientes.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">Nada por devolver.</p>
            ) : (
              <ul className="divide-y text-sm">
                {f.devoluciones_pendientes.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-2 py-2">
                    <span className="min-w-0">
                      <b className="font-semibold">{d.codigo}</b> · {d.cliente}
                      <span className="block text-[11px] text-muted-foreground">
                        Abonado {money(d.abonado)}
                      </span>
                    </span>
                    <button type="button" className={btnSm} onClick={() => onVer(d.id)}>
                      Resolver
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Caja>
          <Caja titulo="Totales">
            <dl className="space-y-1.5 text-sm">
              {[
                ["Ingresos a custodia (abonos aprobados)", f.totales.ingresos_custodia],
                ["Aplicado a ventas (reconocido al convertir)", f.totales.aplicado_ventas],
                ["Devoluciones (egreso)", f.totales.devoluciones],
                ["Penalidades (otros ingresos)", f.totales.penalidades],
                ["Pasado a saldo a favor", f.totales.saldo_favor],
              ].map(([k, v]) => (
                <div key={String(k)} className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="font-semibold tabular-nums">{money(v as number)}</dd>
                </div>
              ))}
            </dl>
          </Caja>
        </div>
      </div>

      <Caja titulo="Movimientos · categoría «Anticipos de clientes»">
        {f.movimientos.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Sin movimientos todavía.</p>
        ) : (
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="sticky top-0 bg-card text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 pr-2 font-medium">Fecha</th>
                  <th className="py-2 pr-2 font-medium">Tipo</th>
                  <th className="py-2 pr-2 font-medium">Anticipo / Cliente</th>
                  <th className="py-2 pr-2 font-medium">Método</th>
                  <th className="py-2 pr-2 font-medium">Usuario</th>
                  <th className="py-2 text-right font-medium">Monto</th>
                </tr>
              </thead>
              <tbody>
                {f.movimientos.map((m) => {
                  const entra = ENTRA.has(m.tipo);
                  return (
                    <tr key={m.id} className="border-t">
                      <td className="py-2 pr-2 text-xs text-muted-foreground">
                        {fechaHora(m.created_at)}
                      </td>
                      <td className="py-2 pr-2">
                        <span className="inline-flex items-center gap-1">
                          {entra ? (
                            <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <ArrowUpRight className="h-3.5 w-3.5 text-slate-500" />
                          )}
                          {MOV_LABEL[m.tipo] ?? m.tipo}
                        </span>
                      </td>
                      <td className="py-2 pr-2">
                        {m.anticipo_id ? (
                          <button
                            type="button"
                            className="font-medium text-primary hover:underline"
                            onClick={() => onVer(m.anticipo_id as string)}
                          >
                            {m.codigo ?? "—"}
                          </button>
                        ) : (
                          (m.codigo ?? "—")
                        )}
                        {m.cliente_nombre && (
                          <span className="block text-[11px] text-muted-foreground">
                            {m.cliente_nombre}
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-2 text-xs">
                        {m.metodo
                          ? (METODO_LABEL[m.metodo as keyof typeof METODO_LABEL] ?? m.metodo)
                          : "—"}
                        {m.n_operacion && (
                          <span className="block text-muted-foreground">Op. {m.n_operacion}</span>
                        )}
                      </td>
                      <td className="py-2 pr-2 text-xs text-muted-foreground">
                        {m.usuario_nombre ?? "—"}
                      </td>
                      <td
                        className={`py-2 text-right font-semibold tabular-nums ${entra ? "text-emerald-700" : ""}`}
                      >
                        {money(m.monto)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Caja>
    </div>
  );
}

function mesBonito(mes: string) {
  const [y, m] = mes.split("-").map(Number);
  if (!y || !m) return mes;
  return fecha(new Date(Date.UTC(y, m - 1, 15)).toISOString(), true).replace(/^\d+\s/, "");
}

/** Métricas: conversión, tiempo a meta, ranking por vendedora y cohortes por mes de creación. */
export function MetricasAnticiposView({ storeId }: { storeId: string }) {
  const q = useQuery({
    queryKey: ANTICIPOS_KEYS.metricas(storeId),
    queryFn: () => getMetricas(storeId),
  });
  if (q.isLoading) return <Cargando />;
  if (q.isError || !q.data) return <Nota tone="danger">{anticipoError(q.error)}</Nota>;
  const m = q.data;
  return (
    <div className="space-y-4" data-testid="metricas-anticipos">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          icon={<Receipt className="h-5 w-5" />}
          titulo="Anticipos creados"
          valor={m.creados}
          pie={`Llegan a la meta: ${m.pct_meta}%`}
        />
        <Kpi
          icon={<ArrowUpRight className="h-5 w-5" />}
          titulo="Convertidos en venta"
          valor={`${m.pct_convertidos}%`}
          pie={
            m.dias_promedio_meta != null
              ? `${m.dias_promedio_meta} días promedio a la meta`
              : "Aún sin datos de tiempo"
          }
        />
        <Kpi
          icon={<PiggyBank className="h-5 w-5" />}
          titulo="Dinero en custodia"
          valor={money(m.custodia)}
        />
        <Kpi
          icon={<RotateCcw className="h-5 w-5" />}
          titulo="Desistimientos"
          valor={m.desistimientos}
          pie={`Retenido por penalidad: ${money(m.retenido)}`}
        />
      </div>

      <Caja titulo="Ranking por vendedora">
        {m.ranking.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Sin datos todavía.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 pr-2 font-medium">Vendedora</th>
                  <th className="py-2 pr-2 text-right font-medium">Creados</th>
                  <th className="py-2 pr-2 text-right font-medium">Convertidos</th>
                  <th className="w-48 py-2 pr-2 font-medium">% conversión</th>
                  <th className="py-2 pr-2 text-right font-medium">Monto convertido</th>
                  <th className="py-2 pr-2 text-right font-medium">En custodia</th>
                  <th className="py-2 text-right font-medium">Desistidos</th>
                </tr>
              </thead>
              <tbody>
                {m.ranking.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="py-2 pr-2 font-medium">{r.nombre}</td>
                    <td className="py-2 pr-2 text-right tabular-nums">{r.creados}</td>
                    <td className="py-2 pr-2 text-right tabular-nums">{r.convertidos}</td>
                    <td className="py-2 pr-2">
                      <div className="flex items-center gap-2">
                        <Barra
                          pct={r.pct_conversion}
                          tone={r.pct_conversion >= 100 ? "emerald" : "primary"}
                        />
                        <span className="w-10 text-right text-xs tabular-nums">
                          {r.pct_conversion}%
                        </span>
                      </div>
                    </td>
                    <td className="py-2 pr-2 text-right font-semibold tabular-nums">
                      {money(r.monto_convertido)}
                    </td>
                    <td className="py-2 pr-2 text-right tabular-nums">{money(r.custodia)}</td>
                    <td className="py-2 text-right tabular-nums">{r.desistidos}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Caja>

      <Caja titulo="Cohortes por mes de creación">
        {m.cohortes.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Sin datos todavía.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 pr-2 font-medium">Mes</th>
                  <th className="py-2 pr-2 text-right font-medium">Creados</th>
                  <th className="py-2 pr-2 text-right font-medium">Llegaron a la meta</th>
                  <th className="py-2 pr-2 text-right font-medium">Convertidos</th>
                  <th className="py-2 pr-2 text-right font-medium">Desistidos</th>
                  <th className="w-48 py-2 font-medium">% conversión</th>
                </tr>
              </thead>
              <tbody>
                {m.cohortes.map((c) => (
                  <tr key={c.mes} className="border-t">
                    <td className="py-2 pr-2 font-medium capitalize">{mesBonito(c.mes)}</td>
                    <td className="py-2 pr-2 text-right tabular-nums">{c.creados}</td>
                    <td className="py-2 pr-2 text-right tabular-nums">{c.meta}</td>
                    <td className="py-2 pr-2 text-right tabular-nums">{c.convertidos}</td>
                    <td className="py-2 pr-2 text-right tabular-nums">{c.desistidos}</td>
                    <td className="py-2">
                      <div className="flex items-center gap-2">
                        <Barra
                          pct={c.pct_conversion}
                          tone={c.pct_conversion >= 100 ? "emerald" : "primary"}
                        />
                        <span className="w-10 text-right text-xs tabular-nums">
                          {c.pct_conversion}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Caja>
    </div>
  );
}

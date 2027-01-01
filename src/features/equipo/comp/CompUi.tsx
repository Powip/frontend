"use client";

import { Plus, X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type {
  Alcance,
  CompConfig,
  CompOpciones,
  FilaLiquidacion,
  ReglasEmpresa,
  Tramo,
} from "@/services/equipoCompService";
import { dinero, soles, valorKpi } from "./compFormat";

// Piezas comunes de Comisiones v2: secciones numeradas, montos, tramos, alcance por tienda y desglose.

export const selectClase =
  "h-9 rounded-md border border-input bg-background px-2 text-sm focus:border-primary focus:outline-none";
const inputClase =
  "h-9 rounded-md border border-input bg-background px-2 text-sm focus:border-primary focus:outline-none";

/** Color del % de cumplimiento (verde ≥100, marca ≥80, ámbar ≥70, rojo debajo). */
export function tonoCumpl(p: number | null | undefined) {
  if (p === null || p === undefined)
    return { texto: "text-muted-foreground", barra: "bg-muted-foreground/40" };
  if (p >= 100) return { texto: "text-green-700 dark:text-green-300", barra: "bg-green-600" };
  if (p >= 80) return { texto: "text-primary", barra: "bg-primary" };
  if (p >= 70) return { texto: "text-yellow-700 dark:text-yellow-300", barra: "bg-yellow-500" };
  return { texto: "text-red-700 dark:text-red-300", barra: "bg-red-500" };
}

export function Cumpl({ p, className }: { p: number | null | undefined; className?: string }) {
  if (p === null || p === undefined) return <span className="text-muted-foreground">—</span>;
  const t = tonoCumpl(p);
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-muted">
        <span
          className={cn("block h-full rounded-full", t.barra)}
          style={{ width: `${Math.min(p, 100)}%` }}
        />
      </span>
      <b className={cn("text-xs", t.texto)}>{p.toFixed(1)}%</b>
    </span>
  );
}

export function Paso({
  n,
  titulo,
  extra,
  children,
}: {
  n: number;
  titulo: string;
  extra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="border-t py-4 first:border-t-0">
      <div className="mb-3 flex items-center gap-2">
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">
          {n}
        </span>
        <h4 className="text-xs font-bold uppercase tracking-wide text-foreground">{titulo}</h4>
        {extra}
      </div>
      {children}
    </section>
  );
}

export function Nota({
  tono = "default",
  children,
  className,
}: {
  tono?: "default" | "blue" | "red" | "green" | "amber";
  children: ReactNode;
  className?: string;
}) {
  const cls = {
    default: "border-border bg-muted/50 text-muted-foreground",
    blue: "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200",
    red: "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200",
    green:
      "border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/40 dark:text-green-200",
    amber:
      "border-yellow-200 bg-yellow-50 text-yellow-800 dark:border-yellow-900 dark:bg-yellow-950/40 dark:text-yellow-200",
  }[tono];
  return (
    <div className={cn("rounded-lg border px-3 py-2 text-xs", cls, className)}>{children}</div>
  );
}

export function NumInput({
  value,
  onChange,
  step,
  className,
  ariaLabel,
  disabled,
}: {
  value: number | null | undefined;
  onChange: (n: number) => void;
  step?: number;
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  return (
    <input
      type="number"
      aria-label={ariaLabel}
      step={step}
      disabled={disabled}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))}
      className={cn(inputClase, "w-20", className)}
    />
  );
}

export function Monto({
  value,
  onChange,
  step,
  ariaLabel,
  className,
  prefijo = "S/",
}: {
  value: number | null | undefined;
  onChange: (n: number) => void;
  step?: number;
  ariaLabel?: string;
  className?: string;
  prefijo?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-9 items-center rounded-md border border-input bg-background focus-within:border-primary",
        className,
      )}
    >
      <span className="pl-2 text-xs text-muted-foreground">{prefijo}</span>
      <input
        type="number"
        aria-label={ariaLabel}
        step={step}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))}
        className="h-full w-24 bg-transparent px-2 text-sm focus:outline-none"
      />
    </span>
  );
}

/** Lista de tramos «≥ min → cobra S/». Se muestra de mayor a menor. */
export function TramosEditor({
  tramos,
  onChange,
  unidad,
  etiqueta,
}: {
  tramos: Tramo[];
  onChange: (t: Tramo[]) => void;
  unidad: string;
  etiqueta: string;
}) {
  const orden = tramos.map((t, i) => ({ t, i })).sort((a, b) => b.t.min - a.t.min);
  const set = (i: number, campo: keyof Tramo, v: number) =>
    onChange(tramos.map((t, j) => (j === i ? { ...t, [campo]: v } : t)));
  return (
    <div className="max-w-md space-y-2">
      <div className="grid grid-cols-[16px_1fr_1fr_28px] gap-2 text-xs text-muted-foreground">
        <span />
        <span>{etiqueta}</span>
        <span>Cobra</span>
        <span />
      </div>
      {orden.map(({ t, i }) => (
        <div key={i} className="grid grid-cols-[16px_1fr_1fr_28px] items-center gap-2">
          <span className="text-muted-foreground">≥</span>
          <span className="flex items-center gap-1">
            <NumInput
              value={t.min}
              onChange={(v) => set(i, "min", v)}
              ariaLabel={`${etiqueta} tramo ${i + 1}`}
            />
            <span className="text-[11px] text-muted-foreground">{unidad}</span>
          </span>
          <Monto
            value={t.monto}
            onChange={(v) => set(i, "monto", v)}
            ariaLabel={`Monto tramo ${i + 1}`}
          />
          <button
            type="button"
            aria-label="Quitar tramo"
            onClick={() => onChange(tramos.filter((_, j) => j !== i))}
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
        onClick={() => {
          const min = tramos.length ? Math.min(...tramos.map((t) => t.min)) : 100;
          onChange([...tramos, { min: Math.max(0, min - 10), monto: 0 }]);
        }}
      >
        <Plus className="h-3.5 w-3.5" /> Agregar tramo
      </Button>
    </div>
  );
}

/** «Se mide sobre»: lo suyo, toda la tienda o algunas tiendas. */
export function AlcanceSelect({
  scope,
  tiendas,
  onChange,
  op,
  permitirPropio = true,
}: {
  scope: Alcance;
  tiendas: string[];
  onChange: (scope: Alcance, tiendas: string[]) => void;
  op: CompOpciones;
  permitirPropio?: boolean;
}) {
  return (
    <div className="space-y-1">
      <select
        aria-label="Se mide sobre"
        value={scope}
        onChange={(e) => onChange(e.target.value as Alcance, tiendas)}
        className={cn(selectClase, "h-8 text-xs")}
      >
        {permitirPropio && <option value="propio">Lo suyo</option>}
        <option value="tienda">Toda la tienda</option>
        <option value="parcial">Solo algunas tiendas</option>
      </select>
      {scope === "parcial" && (
        <div className="flex flex-wrap gap-1">
          {op.tiendas.length === 0 && (
            <span className="text-[11px] text-muted-foreground">Sin tiendas</span>
          )}
          {op.tiendas.map((t) => {
            const on = tiendas.includes(t.id);
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  onChange(scope, on ? tiendas.filter((x) => x !== t.id) : [...tiendas, t.id])
                }
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[11px]",
                  on
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground",
                )}
              >
                {t.name}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Linea({
  label,
  valor,
  tono,
  sub,
}: {
  label: ReactNode;
  valor: ReactNode;
  tono?: "neg" | "tot";
  sub?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-3 py-1 text-sm",
        tono === "neg" && "text-red-700 dark:text-red-300",
        tono === "tot" && "mt-1 border-t pt-2 font-montserrat text-base font-bold",
        sub && "pl-3 text-xs text-muted-foreground",
      )}
    >
      <span>{label}</span>
      <span className="shrink-0 text-right">{valor}</span>
    </div>
  );
}

/** Desglose del total (básico, componentes, reglas activadas, tope, ajustes). */
export function Desglose({
  fila,
  reglas,
  periodoSiguiente,
}: {
  fila: Pick<FilaLiquidacion, "config" | "resultado" | "real" | "asistencia">;
  reglas: Pick<ReglasEmpresa, "lab" | "tope" | "transito" | "liquidado">;
  periodoSiguiente?: string;
}) {
  const { config: c, resultado: r } = fila;
  const parts = r.parts as Record<string, number | undefined>;
  const before = r.before as Record<string, number | undefined>;
  const soles = (n: number | null | undefined) => dinero(n, c.moneda);
  return (
    <div>
      <Linea
        label={
          <>
            Sueldo básico
            {c.basico.on && r.fb < 1 && (
              <span className="text-xs text-muted-foreground">
                {" "}
                ({fila.asistencia.dias}/{reglas.lab} días)
              </span>
            )}
          </>
        }
        valor={c.basico.on ? soles(r.basico) : "—"}
      />
      {r.lines.map((l, i) => {
        const v = l.v ?? before[l.p] ?? 0;
        const perdio = l.v === null && (parts[l.p] ?? 0) < (before[l.p] ?? 0);
        return (
          <Linea
            // biome-ignore lint/suspicious/noArrayIndexKey: líneas en orden fijo del cálculo
            key={i}
            sub={l.v !== null}
            label={l.l}
            valor={
              perdio ? (
                <>
                  <s className="text-muted-foreground">{soles(v)}</s> {soles(parts[l.p])}
                </>
              ) : (
                soles(v)
              )
            }
          />
        );
      })}
      {c.comp.unidad && !r.uOk && (
        <Nota className="my-1">No llegó al mínimo de {c.unidad.minN}.</Nota>
      )}
      {r.rulesHit.map((x) => (
        <Linea key={x.i} tono="neg" label={`⚠ ${x.txt}`} valor={`−${soles(x.lost)}`} />
      ))}
      {r.topeAplicado > 0 && (
        <Linea
          tono="neg"
          label={`Tope máximo de comisión (${soles(reglas.tope)})`}
          valor={`−${soles(r.topeAplicado)}`}
        />
      )}
      {r.ajustes.map((a, i) => (
        <Linea
          // biome-ignore lint/suspicious/noArrayIndexKey: ajustes en orden de registro
          key={i}
          tono={a.v < 0 ? "neg" : undefined}
          label={`${a.tipo === "adelanto" ? "💵" : "↩"} ${a.l}`}
          valor={`${a.v < 0 ? "−" : ""}${soles(Math.abs(a.v))}`}
        />
      ))}
      <Linea tono="tot" label="Total" valor={soles(r.total)} />
      {!!fila.real.transito && reglas.transito === "siguiente" && (
        <Nota tono="blue" className="mt-2">
          {fila.real.transito === 1
            ? "1 pedido seguía en ruta al cierre: se paga"
            : `${fila.real.transito} pedidos seguían en ruta al cierre: se pagan`}
          {periodoSiguiente ? ` en ${periodoSiguiente}` : " el mes siguiente"} si se entregan.
        </Nota>
      )}
      {!!fila.real.sinLiquidar && reglas.liquidado && (
        <Nota className="mt-2">
          {fila.real.sinLiquidar} entregas sin cobranza liquidada: no se pagan hasta que deposite.
        </Nota>
      )}
    </div>
  );
}

/** Escalera de tramos del bono por KPIs con el alcanzado y el siguiente. */
export function Escalera({
  config,
  resultado,
  enCurso = false,
}: {
  config: CompConfig;
  resultado: FilaLiquidacion["resultado"];
  /** Mes aún abierto: «Te faltan» en vez de «Le faltaron». */
  enCurso?: boolean;
}) {
  if (!config.comp.kpi || resultado.cumpl === null) return null;
  const tr = [...config.tramos].sort((a, b) => b.min - a.min);
  const igual = (a: Tramo | null, b: Tramo) => !!a && a.min === b.min && a.monto === b.monto;
  return (
    <div className="mt-4">
      <b className="text-sm">Escala KPIs</b>
      <div className="mt-2 space-y-1">
        {tr.map((t) => (
          <div
            key={`${t.min}-${t.monto}`}
            className={cn(
              "flex justify-between rounded-md border px-3 py-1 text-xs",
              igual(resultado.tramo, t) &&
                "border-green-600 bg-green-50 font-semibold text-green-800 dark:bg-green-950/40 dark:text-green-200",
              igual(resultado.next, t) && "border-dashed border-primary text-primary",
            )}
          >
            <span>≥ {t.min}%</span>
            <span>{soles(t.monto)}</span>
          </div>
        ))}
      </div>
      {resultado.next && (
        <Nota tono="blue" className="mt-2">
          {enCurso ? "Te faltan" : "Le faltaron"}{" "}
          <b>{(resultado.next.min - resultado.cumpl).toFixed(2)} pts</b> para{" "}
          {soles(resultado.next.monto)}.
        </Nota>
      )}
    </div>
  );
}

/** Tabla de KPIs: meta, real y cumplimiento. */
export function TablaKpis({
  fila,
  op,
}: {
  fila: Pick<FilaLiquidacion, "resultado">;
  op: CompOpciones;
}) {
  const r = fila.resultado;
  if (!r.kpiRows.length) return <p className="text-xs text-muted-foreground">Sin KPIs.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="py-1 font-medium">KPI</th>
            <th className="py-1 font-medium">Meta</th>
            <th className="py-1 font-medium">Real</th>
            <th className="py-1 font-medium">Cumpl.</th>
          </tr>
        </thead>
        <tbody>
          {r.kpiRows.map((k) => {
            const def = op.kpis[k.k];
            return (
              <tr key={k.k} className="border-t">
                <td className="py-1.5">{def?.label ?? k.k}</td>
                <td className="py-1.5">
                  {valorKpi(k.metaEf ?? k.meta, def?.unidad ?? "ped")}
                  {k.metaEf !== null && k.meta !== null && Math.abs(k.metaEf - k.meta) > 0.01 && (
                    <span className="block text-[10.5px] text-yellow-700">
                      ajustada de {valorKpi(k.meta, def?.unidad ?? "ped")}
                    </span>
                  )}
                </td>
                <td className="py-1.5">{valorKpi(k.real, def?.unidad ?? "ped")}</td>
                <td className="py-1.5">
                  <Cumpl p={k.p} />
                </td>
              </tr>
            );
          })}
          <tr className="border-t">
            <td colSpan={3} className="py-1.5 pr-3 text-right font-semibold">
              Cumplimiento total
            </td>
            <td className={cn("py-1.5 font-bold", tonoCumpl(r.cumpl).texto)}>
              {r.cumpl === null ? "—" : `${r.cumpl.toFixed(2)}%`}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

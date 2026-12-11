"use client";

/**
 * Piezas visuales del superadmin (FEAT-37), con los tokens `pc-*` del Panel de control. Cada bloque de datos carga y
 * falla solo (`Bloque`); los estados llevan texto, no solo color.
 */

import type { ReactNode } from "react";
import { PanelNoDisponible, PanelSkeleton, type SkeletonVariant } from "@/components/panel-control/PanelStates";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { blockProblem } from "@/lib/superadmin/model";
import type { ClientState, UsageState } from "@/lib/superadmin/types";
import { cn } from "@/lib/utils";

/** El «?» con la definición de un número, igual que el `InfoTip` del Panel pero con texto propio. */
export function Definicion({ termino, children }: { termino: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`Qué significa ${termino}`}
          onClick={(event) => event.stopPropagation()}
          className="inline-grid size-4 shrink-0 place-items-center rounded-full bg-pc-border-soft text-[10px] font-bold normal-case tracking-normal text-pc-text-muted outline-none hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary"
        >
          ?
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs text-xs">
        <span className="font-semibold">{termino}: </span>
        {children}
      </TooltipContent>
    </Tooltip>
  );
}

export interface MetaKpi {
  actual: number;
  objetivo: number;
  formato: (n: number) => string;
}

export function SuperKpi({
  label,
  value,
  sub,
  definicion,
  meta,
  loading = false,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  definicion?: ReactNode;
  meta?: MetaKpi;
  loading?: boolean;
}) {
  const avance = meta && meta.objetivo > 0 ? Math.round((meta.actual / meta.objetivo) * 100) : null;
  return (
    <section
      aria-label={label}
      className="flex min-w-0 flex-col rounded-2xl border border-pc-border bg-pc-card p-4 shadow-[0_1px_2px_rgba(16,32,42,0.04)]"
    >
      <h3 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-pc-text-muted">
        <span className="break-words">{label}</span>
        {definicion && <Definicion termino={label}>{definicion}</Definicion>}
      </h3>
      {loading ? (
        <div className="mt-2 space-y-2" role="status" aria-busy="true" aria-label={`Cargando ${label}`}>
          <Skeleton className="h-7 w-28" />
          <Skeleton className="h-3 w-40" />
        </div>
      ) : (
        <>
          <p className="mt-1.5 break-words text-xl font-bold leading-tight tabular-nums tracking-tight text-pc-text sm:text-2xl">
            {value}
          </p>
          {sub && <div className="mt-1 text-[12px] text-pc-text-muted">{sub}</div>}
          {meta && avance !== null && (
            <div className="mt-2">
              <div className="flex justify-between text-[11px] text-pc-text-muted">
                <span>meta {meta.formato(meta.objetivo)}</span>
                <span className="font-semibold tabular-nums">{avance}%</span>
              </div>
              <div
                className="mt-1 h-1.5 overflow-hidden rounded-full bg-pc-border-soft"
                role="progressbar"
                aria-label={`Avance de ${label} contra la meta`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(avance, 100)}
              >
                <div className="h-full rounded-full bg-pc-primary" style={{ width: `${Math.min(avance, 100)}%` }} />
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export interface QueryBloque<T> {
  data?: T;
  isPending: boolean;
  isError: boolean;
  isFetching?: boolean;
  error: unknown;
  refetch: () => unknown;
}

/** Un bloque que carga y falla solo: esqueleto, «No se pudo leer …» con Reintentar, o falta de permiso. */
export function Bloque<T>({
  query,
  nombre,
  variante = "tabla",
  detalle,
  children,
}: {
  query: QueryBloque<T>;
  nombre: string;
  variante?: SkeletonVariant;
  /** Lo que el servidor dijo del error, si dijo algo: reemplaza el texto de siempre. */
  detalle?: (error: unknown) => string | undefined;
  children: (data: T) => ReactNode;
}) {
  if (query.isError) {
    if (blockProblem(query.error) === "permiso") {
      return (
        <PanelNoDisponible titulo={`Tu cuenta no tiene permiso para ver ${nombre}`} mensaje="El resto del panel funciona." />
      );
    }
    return (
      <PanelNoDisponible
        titulo={`No se pudo leer ${nombre}`}
        mensaje={detalle?.(query.error) ?? "El resto del panel sigue funcionando."}
        onRetry={() => void query.refetch()}
        reintentando={!!query.isFetching}
      />
    );
  }
  if (query.data === undefined) return <PanelSkeleton variant={variante} label={nombre} />;
  return <>{children(query.data)}</>;
}

/**
 * T5 — la franja de una fuente que no llegó, dentro de una tarjeta que muestra otras: «No se pudo leer …» con Reintentar
 * o, sin permiso, solo el aviso. El resto de la tarjeta sigue.
 */
export function FranjaFuente({
  nombre,
  error,
  detalle,
  onReintentar,
  reintentando = false,
}: {
  nombre: string;
  error?: unknown;
  /** Lo que dijo el servidor, si dijo algo. */
  detalle?: string;
  onReintentar: () => void;
  reintentando?: boolean;
}) {
  const sinPermiso = error !== undefined && blockProblem(error) === "permiso";
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-2 rounded-xl border border-pc-bad/30 bg-pc-bad-soft px-3 py-2 text-[12.5px] text-pc-bad"
    >
      <span className="mr-auto">
        {sinPermiso ? `Tu cuenta no tiene permiso para ver ${nombre}.` : `No se pudo leer ${nombre}${detalle ? `: ${detalle}` : ""}.`}
      </span>
      {!sinPermiso && (
        <Button type="button" variant="outline" size="sm" disabled={reintentando} onClick={onReintentar}>
          {reintentando ? "Reintentando…" : "Reintentar"}
        </Button>
      )}
    </div>
  );
}

/** El texto que mandó una ruta del servidor (por ejemplo, que ms-auth no responde), si mandó uno. */
export function textoDelServidor(error: unknown): string | undefined {
  const texto = (error as { response?: { data?: { error?: unknown } } } | null)?.response?.data?.error;
  return typeof texto === "string" ? texto : undefined;
}

type Tono = "ok" | "warn" | "bad" | "info" | "neutro";

const TONO: Record<Tono, string> = {
  ok: "bg-pc-ok-soft text-pc-ok",
  warn: "bg-pc-warn-soft text-pc-warn",
  bad: "bg-pc-bad-soft text-pc-bad",
  info: "bg-pc-info-soft text-pc-info",
  neutro: "bg-pc-border-soft text-pc-text-muted",
};

export function Pastilla({ tono = "neutro", children, className }: { tono?: Tono; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold",
        TONO[tono],
        className,
      )}
    >
      {children}
    </span>
  );
}

/**
 * Una pastilla que dice por qué: las razones salen en un tooltip al pasar el mouse o al enfocarla con el teclado. No abre
 * la fila donde está.
 */
export function PastillaConRazones({ tono, razones, children }: { tono: Tono; razones: string[]; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={(event) => event.stopPropagation()}
          className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-pc-primary"
        >
          <Pastilla tono={tono}>{children}</Pastilla>
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs text-xs">
        <ul className="space-y-0.5">
          {razones.map((razon, i) => (
            <li key={`${i}-${razon}`}>{razon}</li>
          ))}
        </ul>
      </TooltipContent>
    </Tooltip>
  );
}

export const ESTADO_CLIENTE: Record<ClientState, { texto: string; tono: Tono }> = {
  PAYING: { texto: "Paga", tono: "ok" },
  OVERDUE: { texto: "En mora", tono: "bad" },
  COURTESY: { texto: "Cortesía", tono: "info" },
  LOST: { texto: "Se fue", tono: "warn" },
  NEVER_PAID: { texto: "Sin plan", tono: "neutro" },
};

export function EstadoCliente({ state }: { state: ClientState | null }) {
  if (!state) return <span className="text-pc-text-soft">sin datos</span>;
  const { texto, tono } = ESTADO_CLIENTE[state];
  return <Pastilla tono={tono}>{texto}</Pastilla>;
}

export const ESTADO_USO: Record<UsageState, { texto: string; tono: Tono }> = {
  ACTIVA: { texto: "Activa", tono: "ok" },
  FRIA: { texto: "Fría", tono: "warn" },
  ABANDONADA: { texto: "Abandonada", tono: "bad" },
};

export function EstadoUso({ estado }: { estado: UsageState | null }) {
  if (!estado) return <span className="text-pc-text-soft">sin datos</span>;
  const { texto, tono } = ESTADO_USO[estado];
  return <Pastilla tono={tono}>{texto}</Pastilla>;
}

/** Botón «Excel» de una tabla. */
export function BotonExcel({ onClick, disabled, title }: { onClick: () => void; disabled?: boolean; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="rounded-lg border border-pc-border bg-pc-card px-3 py-1.5 text-[12px] font-semibold text-pc-text outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary disabled:opacity-50"
    >
      Excel
    </button>
  );
}

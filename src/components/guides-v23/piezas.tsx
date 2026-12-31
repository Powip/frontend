import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// FEAT-43 T4 — piezas de «Por recoger» y «Solicitudes», con los colores del diseño v2.3.

export type Tono = "rojoFuerte" | "rojo" | "naranja" | "azul" | "gris" | "verde" | "morado";
const TONOS: Record<Tono, string> = {
  rojoFuerte: "bg-[#b42a22] text-white",
  rojo: "bg-[#fdecec] text-[#b42a22] dark:bg-red-500/15 dark:text-red-300",
  naranja: "bg-[#fff0d2] text-[#8a3f05] dark:bg-amber-500/15 dark:text-amber-300",
  azul: "bg-[#eff5ff] text-[#1f4fc7] dark:bg-blue-500/15 dark:text-blue-300",
  gris: "bg-[#f3f5f7] text-[#3f4654] dark:bg-muted dark:text-muted-foreground",
  verde: "bg-[#eaf7ef] text-[#17663a] dark:bg-emerald-500/15 dark:text-emerald-300",
  morado: "bg-[#ebe7f8] text-[#3f2aa5] dark:bg-violet-500/20 dark:text-violet-200",
};
export function Pildora({ tono, children }: { tono: Tono; children: ReactNode }) {
  return <span className={cn("inline-block rounded-full px-2.5 py-1 text-xs font-semibold", TONOS[tono])}>{children}</span>;
}

export function Chip({ activo, cantidad, onClick, children }: { activo: boolean; cantidad?: number; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
        activo ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted",
      )}
    >
      {children}
      {cantidad !== undefined && <span className="ml-1.5 font-bold tabular-nums">{cantidad}</span>}
    </button>
  );
}

export function Indicadores({ items }: { items: Array<{ titulo: string; valor: ReactNode; nota: string; rojo?: boolean; activo?: boolean; onClick?: () => void }> }) {
  return (
    <div className="my-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((i) => {
        const dentro = (
          <>
            <span className="block text-sm text-muted-foreground">{i.titulo}</span>
            <span className={cn("block text-2xl font-extrabold tabular-nums", i.rojo && "text-[#b42a22] dark:text-red-300")}>{i.valor}</span>
            <span className="block text-xs text-muted-foreground">{i.nota}</span>
          </>
        );
        return i.onClick ? (
          <button key={i.titulo} type="button" aria-pressed={!!i.activo} onClick={i.onClick}
            className={cn("rounded-xl border bg-card p-4 text-left transition-colors hover:bg-muted", i.activo && "border-primary ring-1 ring-primary")}>{dentro}</button>
        ) : <div key={i.titulo} className="rounded-xl border bg-card p-4">{dentro}</div>;
      })}
    </div>
  );
}

export function Aviso({ rojo, icono, titulo, accion, children, testId }: {
  rojo?: boolean; icono: string; titulo: ReactNode; accion?: ReactNode; children?: ReactNode; testId?: string;
}) {
  return (
    <div
      data-testid={testId}
      className={cn(
        "flex flex-wrap items-start gap-3 rounded-lg border px-4 py-3 text-sm",
        rojo
          ? "border-red-200 bg-[#fdecec] text-[#b42a22] dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
          : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200",
      )}
    >
      <span aria-hidden="true">{icono}</span>
      <div className="min-w-0 flex-[1_1_260px]">
        <p className="font-bold">{titulo}</p>
        {children && <div className={rojo ? "text-foreground" : undefined}>{children}</div>}
      </div>
      {accion}
    </div>
  );
}

/** Opción de una elección (tipo de cambio, qué pasó): tarjeta con título y explicación. */
export function Opcion({ activa, titulo, nota, onClick }: { activa: boolean; titulo: string; nota: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={activa}
      onClick={onClick}
      className={cn(
        "rounded-lg border p-3 text-left transition-colors",
        activa ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:bg-muted",
      )}
    >
      <span className="block text-sm font-semibold">{titulo}</span>
      <span className="block text-xs text-muted-foreground">{nota}</span>
    </button>
  );
}

"use client";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { mensajeDeError } from "../agenteApi";

export const TARJETA = "rounded-2xl border bg-card p-4 text-card-foreground shadow-sm md:p-5";

export const BOTON_BORDE = "border-primary text-primary hover:bg-primary/5 hover:text-primary dark:hover:bg-primary/15";

/** Datos del panel, separados por empresa y usuario. Todo cuelga de ["pau-panel"] para refrescarlo junto. */
export function usePanelQuery<T>(nombre: string, leer: () => Promise<T>, extra: { enabled?: boolean } = {}) {
  const { auth } = useAuth();
  return useQuery<T>({
    queryKey: ["pau-panel", auth?.company?.id ?? "", auth?.user?.id ?? "", nombre],
    queryFn: leer,
    enabled: Boolean(auth?.accessToken) && (extra.enabled ?? true),
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export function Cargando({ texto = "Cargando…" }: { texto?: string }) {
  return (
    <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground" role="status">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> {texto}
    </p>
  );
}

export function Fallo({ error, onReintentar }: { error: unknown; onReintentar: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
    >
      <span>{mensajeDeError(error)}</span>
      <Button type="button" size="sm" variant="outline" onClick={onReintentar}>
        Reintentar
      </Button>
    </div>
  );
}

export function Barra({ porcentaje, etiqueta, className }: { porcentaje: number; etiqueta: string; className?: string }) {
  const valor = Math.min(100, Math.max(0, Math.round(porcentaje)));
  return (
    <div
      role="progressbar"
      aria-label={etiqueta}
      aria-valuenow={valor}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-primary/10 dark:bg-primary/25", className)}
    >
      <div
        className={cn("h-full rounded-full transition-all", valor >= 100 ? "bg-red-500" : valor >= 80 ? "bg-amber-500" : "bg-primary")}
        style={{ width: `${valor}%` }}
      />
    </div>
  );
}

export function Encabezado({ titulo, detalle, children }: { titulo: string; detalle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h2 className="font-heading text-base font-bold text-foreground">{titulo}</h2>
        {detalle ? <p className="mt-0.5 text-xs text-muted-foreground">{detalle}</p> : null}
      </div>
      {children}
    </div>
  );
}

export const soles = (monto: number, moneda = "PEN") =>
  `${moneda === "PEN" ? "S/" : moneda} ${monto.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString("es-PE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Lima" });

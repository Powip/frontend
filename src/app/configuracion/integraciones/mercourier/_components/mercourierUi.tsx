"use client";

import type { ComponentProps } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { MercourierUiError } from "@/services/mercourierService";

/** Lista desplegable con el mismo borde y foco que los campos de texto de Powip. */
export function FieldSelect({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "border-input dark:bg-input/30 flex h-9 w-full min-w-0 rounded-md border bg-transparent px-3 py-1 text-base shadow-xs outline-none transition-[color,box-shadow] md:text-sm",
        "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        "aria-invalid:border-destructive disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Card({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn("rounded-xl border bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-800", className)}
      {...props}
    />
  );
}

export function CardTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-base font-semibold dark:text-slate-100">{title}</h2>
      {hint && <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

/** Aviso de error. Si MERCourier pidió esperar, lo dice con los segundos. */
export function ErrorNotice({ error }: { error: MercourierUiError | null }) {
  if (!error) return null;
  const wait =
    error.code === "rate_limited" && error.retryAfterSeconds
      ? ` Espera ${error.retryAfterSeconds} segundos y vuelve a intentar.`
      : "";
  return (
    <div
      role="alert"
      className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
    >
      {error.message}
      {wait}
    </div>
  );
}

export function FieldError({ messages }: { messages?: string[] }) {
  if (!messages?.length) return null;
  return <p className="mt-1 text-xs text-red-600 dark:text-red-400">{messages.join(" ")}</p>;
}

export const formatSoles = (value: number | string | null | undefined): string => {
  if (value === null || value === undefined || value === "") return "—";
  const parsed = Number(value);
  return Number.isFinite(parsed) ? `S/ ${parsed.toFixed(2)}` : "—";
};

export const formatDateTime = (value: string | null | undefined): string => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

export const PAYMENT_MODE_LABELS: Record<string, string> = {
  NO_COBRAR: "No cobrar",
  EFECTIVO: "Efectivo",
  YAPE_PLIN: "Yape o Plin",
  POS: "Tarjeta (POS)",
};

const STATUS_VARIANTS: Record<string, "success" | "warning" | "error" | "info" | "tag"> = {
  PENDIENTE: "warning",
  RECOGIDO: "info",
  EN_BASE: "info",
  RECEPCIONADO: "info",
  EN_RUTA: "info",
  REPROGRAMADO: "warning",
  NO_CONTESTA: "warning",
  NO_RECOGIDO: "warning",
  ENTREGADO: "success",
  NO_RECIBIDO: "error",
  ANULADO: "error",
  DEVUELTO: "error",
};

export function ShipmentStatusBadge({ status, label }: { status: string | null | undefined; label?: string | null }) {
  const key = String(status ?? "").toUpperCase();
  return <Badge variant={STATUS_VARIANTS[key] ?? "tag"}>{label || key || "Sin estado"}</Badge>;
}

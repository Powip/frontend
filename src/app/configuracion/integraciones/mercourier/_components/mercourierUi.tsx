"use client";

import { type ComponentProps, Fragment } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  MERCOURIER_STATUS_LABELS,
  mercourierCostBreakdown,
  type MercourierShipmentData,
  type MercourierUiError,
} from "@/services/mercourierService";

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

/** `2026-12-01` → `01/12/2026`, sin pasar por zonas horarias. */
export const formatDay = (value: string | null | undefined): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value || "—";
};

/** Ayuda del campo «Fecha de entrega». Los días y horas de corte los decide MERCourier: su error se muestra tal cual. */
export const deliveryDateHint = (nextServiceDate: string | null | undefined): string => {
  const next = nextServiceDate ? ` (${formatDay(nextServiceDate)})` : "";
  return `Si la dejas vacía, MERCourier la programa para su próximo día de servicio${next}. No entrega los domingos y para el mismo día tiene hora de corte.`;
};

export const formatDateTime =(value: string | null | undefined): string => {
  if (!value) return "—";
  // MERCourier ya manda día/mes/año; `new Date` lo leería como mes/día/año.
  if (/^\d{2}\/\d{2}\/\d{4}/.test(value)) return value;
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
  return <Badge variant={STATUS_VARIANTS[key] ?? "tag"}>{label || MERCOURIER_STATUS_LABELS[key] || key || "Sin estado"}</Badge>;
}

/**
 * Costo para la tienda: envío, cada recargo de MERCourier (`payment.charges`) y el total que paga.
 * Va dentro de un `<dl>` de dos columnas (etiqueta | valor).
 */
export function CostLines({ payment }: { payment: MercourierShipmentData["payment"] | null | undefined }) {
  const cost = mercourierCostBreakdown(payment);
  return (
    <>
      <dt className="text-gray-500 dark:text-slate-400">Costo del envío</dt>
      <dd>{formatSoles(cost.shipping)}</dd>
      {cost.charges.map((charge, index) => (
        <Fragment key={`${charge.description}-${index}`}>
          <dt className="text-gray-500 dark:text-slate-400">{charge.description}</dt>
          <dd>{formatSoles(charge.amount)}</dd>
        </Fragment>
      ))}
      {cost.charges.length === 0 && cost.chargesTotal !== 0 && (
        <>
          <dt className="text-gray-500 dark:text-slate-400">Recargos</dt>
          <dd>{formatSoles(cost.chargesTotal)}</dd>
        </>
      )}
      <dt className="font-semibold">Total que pagas a MERCourier</dt>
      <dd className="font-semibold text-primary" data-testid="merc-total-cost">{formatSoles(cost.total)}</dd>
    </>
  );
}

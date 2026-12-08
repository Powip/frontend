"use client";

import { Badge } from "@/components/ui/badge";
import { DINSIDES_STATUS_LABELS, type DinsidesUiError } from "@/services/dinsidesService";

const STATUS_VARIANTS: Record<string, "success" | "warning" | "error" | "info" | "tag"> = {
  registrado: "warning",
  en_preparacion: "info",
  en_ruta: "info",
  entregado: "success",
  recogido: "success",
  rechazado: "error",
  anulado: "error",
};

export function DinsidesStatusBadge({ status }: { status: string | null | undefined }) {
  const key = String(status ?? "").toLowerCase();
  return (
    <Badge variant={STATUS_VARIANTS[key] ?? "tag"}>
      {DINSIDES_STATUS_LABELS[key] ?? (key || "Sin estado")}
    </Badge>
  );
}

/** Detalle por campo que devuelve Dinsides (p. ej. «destinatario.telefono: …»), bajo el aviso de error. */
export function DinsidesFieldErrors({ error }: { error: DinsidesUiError | null }) {
  const entries = Object.entries(error?.fields ?? {});
  if (!entries.length) return null;
  return (
    <ul
      className="list-disc space-y-1 pl-5 text-xs text-red-600 dark:text-red-400"
      data-testid="dins-field-errors"
    >
      {entries.map(([field, messages]) => (
        <li key={field}>{messages.join(" ")}</li>
      ))}
    </ul>
  );
}

/** Hoy en Lima como `AAAA-MM-DD` (fecha de envío por defecto). */
export const todayLima = (): string =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

/**
 * Clave de recojo en Shalom: 4 dígitos, no empieza en 0, no todos iguales, no seguidos (1234, 9876) y no un año
 * (1900-2100). Misma regla que valida el servidor antes de mandarla a Dinsides.
 */
export function shalomKeyProblem(value: string): string | null {
  if (!/^[1-9]\d{3}$/.test(value)) return "Usa 4 números y que no empiece en 0.";
  const digits = value.split("").map(Number);
  if (digits.every((digit) => digit === digits[0])) return "No uses los 4 números iguales.";
  const up = digits.every((digit, index) => index === 0 || digit === digits[index - 1] + 1);
  const down = digits.every((digit, index) => index === 0 || digit === digits[index - 1] - 1);
  if (up || down) return "No uses números seguidos (como 1234).";
  const year = Number(value);
  if (year >= 1900 && year <= 2100) return "No uses un año (como 1990).";
  return null;
}

export const newIdempotencyKey = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** Abre el PDF de Dinsides en otra pestaña; si el navegador la bloquea, lo descarga. */
export function openPdf(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
  // Sin "noopener": con él `window.open` siempre devuelve null. Es un blob propio, no una página externa.
  const opened = window.open(url, "_blank");
  if (!opened) {
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

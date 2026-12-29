import type { SunatDocumentPendingRetry } from "../models/sunat-document.model";

const limaTime = (iso: string) =>
  new Intl.DateTimeFormat("es-PE", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "America/Lima",
  }).format(new Date(iso));

/**
 * Why a sent document is still "Procesando" and when Powip sends it again by
 * itself. Without it a document waiting SUNAT's 15 minutes (0140) looked hung.
 */
export function describePendingRetry(
  retry: SunatDocumentPendingRetry | null | undefined,
  now: Date = new Date(),
): string | null {
  if (!retry) {
    return null;
  }

  const reason = (retry.reason ?? "").toLowerCase();
  const cause = reason.includes("en proceso")
    ? "SUNAT todavía lo está procesando y pidió esperar."
    : reason.includes("timed out") || reason.includes("timeout")
      ? "SUNAT no respondió a tiempo."
      : "SUNAT no dio respuesta.";

  if (new Date(retry.nextAttemptAt).getTime() <= now.getTime()) {
    return `${cause} Powip lo está volviendo a enviar.`;
  }

  return `${cause} Powip lo vuelve a enviar solo a las ${limaTime(retry.nextAttemptAt)}. No lo emitas de nuevo.`;
}

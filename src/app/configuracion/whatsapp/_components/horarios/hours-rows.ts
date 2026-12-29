import type { WhatsAppHoursDto, WhatsAppHoursKind } from "@/features/whatsapp/api/hours.api";
import type { WhatsAppWeekday } from "@/features/whatsapp/enums/whatsapp.enums";

/** Días ISO (1 = lunes … 7 = domingo) con la letra corta que usa el mockup. */
export const HOURS_DAYS: { value: number; short: string; label: string }[] = [
  { value: 1, short: "L", label: "Lunes" },
  { value: 2, short: "M", label: "Martes" },
  { value: 3, short: "X", label: "Miércoles" },
  { value: 4, short: "J", label: "Jueves" },
  { value: 5, short: "V", label: "Viernes" },
  { value: 6, short: "S", label: "Sábado" },
  { value: 7, short: "D", label: "Domingo" },
];

const WEEKDAY_TO_ISO: Record<WhatsAppWeekday, number> = {
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6,
  SUN: 7,
};

export function weekdaysToIso(days: readonly WhatsAppWeekday[]): number[] {
  return [...new Set(days.map((d) => WEEKDAY_TO_ISO[d]))].sort((a, b) => a - b);
}

/** «L–S», «L–V», «L, X, V»… Seguidos se muestran como rango. */
export function summarizeDays(days: readonly number[]): string {
  const sorted = [...new Set(days)].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b);
  if (sorted.length === 0) return "Ningún día";
  const letter = (d: number) => HOURS_DAYS[d - 1].short;
  const consecutive = sorted.every((d, i) => i === 0 || d === sorted[i - 1] + 1);
  if (consecutive && sorted.length >= 3) return `${letter(sorted[0])}–${letter(sorted[sorted.length - 1])}`;
  return sorted.map(letter).join(", ");
}

export const HOURS_KIND_LABELS: Record<WhatsAppHoursKind, string> = {
  collections: "Cobranza",
  postsale: "Postventa",
  broadcasts: "Difusiones",
};

export const HOURS_KIND_ORDER: WhatsAppHoursKind[] = ["collections", "postsale", "broadcasts"];

export const BROADCAST_WEEKLY_LIMIT = { min: 1, max: 7 } as const;

export interface HoursDraft {
  days: number[];
  from: string;
  to: string;
  weeklyLimit: number | null;
}

export function toHoursDraft(row: WhatsAppHoursDto): HoursDraft {
  return { days: [...row.days], from: row.from, to: row.to, weeklyLimit: row.weeklyLimit };
}

export function sameDraft(a: HoursDraft, b: HoursDraft): boolean {
  return (
    a.from === b.from &&
    a.to === b.to &&
    a.weeklyLimit === b.weeklyLimit &&
    a.days.length === b.days.length &&
    [...a.days].sort().every((d, i) => d === [...b.days].sort()[i])
  );
}

/** Mismo criterio que el backend (wa-hub.hours.rules). Devuelve el primer problema o null. */
export function hoursDraftError(kind: WhatsAppHoursKind, draft: HoursDraft): string | null {
  if (draft.days.length === 0) return "Elige al menos un día.";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.from) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.to)) {
    return "Escribe las horas como 08:00.";
  }
  if (draft.from >= draft.to) return "La hora final debe ser después de la inicial.";
  if (kind === "broadcasts") {
    const limit = draft.weeklyLimit ?? Number.NaN;
    if (!Number.isInteger(limit) || limit < BROADCAST_WEEKLY_LIMIT.min || limit > BROADCAST_WEEKLY_LIMIT.max) {
      return `Las difusiones van de ${BROADCAST_WEEKLY_LIMIT.min} a ${BROADCAST_WEEKLY_LIMIT.max} por semana.`;
    }
  }
  return null;
}

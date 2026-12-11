import { limaToday } from "@/lib/flowMigration";

/**
 * Candado del complemento «Integración Courier». La regla vive en ms-integrations (`GET /courier-access`):
 * - paid / pending_charge / exempt / unverified / off: pasa sin aviso;
 * - grace: pasa, pero avisa hasta la fecha de corte (`graceUntil`);
 * - locked: no puede conectar, cotizar ni enviar con couriers.
 */
export type CourierAccessState =
  | "paid"
  | "pending_charge"
  | "exempt"
  | "unverified"
  | "off"
  | "grace"
  | "locked";

export interface CourierAccess {
  state: CourierAccessState;
  allowed: boolean;
  graceUntil: string | null;
  message: string | null;
}

export const COURIER_ADDON_PRICE = "S/ 30";
export const COURIER_ADDON_NAME = "Integración Courier";
export const COURIER_ADDON_PAY_ROUTE = "/configuracion/plan";
export const COURIER_ADDON_CUTS =
  "conectar, cotizar y enviar pedidos con Shalom, Olva, Aliclik, EVA, MERCourier y Dinsides";

/** Fecha de Lima (AAAA-MM-DD) de un instante ISO. */
export function limaDateOf(iso: string): string {
  return limaToday(new Date(iso));
}

/** DD/MM/AAAA en Lima. */
export function formatCutoff(iso: string): string {
  const [year, month, day] = limaDateOf(iso).split("-");
  return `${day}/${month}/${year}`;
}

/** Días de calendario (Lima) que faltan hasta la fecha de corte; 0 el mismo día, negativo si ya pasó. */
export function daysLeft(iso: string, now: Date = new Date()): number {
  const toUtc = (date: string) => Date.parse(`${date}T00:00:00Z`);
  return Math.round((toUtc(limaDateOf(iso)) - toUtc(limaToday(now))) / 86_400_000);
}

/** Recordatorio diario: empresas en plazo de aviso, o bloqueadas que ya usaban couriers (tienen fecha de corte). */
export function needsPaymentReminder(
  access: CourierAccess | undefined,
): access is CourierAccess & { graceUntil: string } {
  return !!access?.graceUntil && (access.state === "grace" || access.state === "locked");
}

export const reminderStorageKey = (companyId: string) =>
  `powip:courier-addon-reminder:${companyId}`;

/** ¿Ya se cerró hoy (fecha de Lima) el recordatorio de esta empresa? */
export function reminderSeenToday(companyId: string, now: Date = new Date()): boolean {
  try {
    return window.localStorage.getItem(reminderStorageKey(companyId)) === limaToday(now);
  } catch {
    return false;
  }
}

export function markReminderSeen(companyId: string, now: Date = new Date()): void {
  try {
    window.localStorage.setItem(reminderStorageKey(companyId), limaToday(now));
  } catch {
    // sin localStorage vuelve a salir en la próxima carga: mejor de más que de menos
  }
}

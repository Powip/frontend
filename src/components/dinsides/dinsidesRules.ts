import type { DinsidesPickupAddress, DinsidesShipmentData } from "@/services/dinsidesService";

/** Reglas de la API de Dinsides que se pueden revisar antes de enviar. Las usan el registro uno por uno y el masivo. */

export const SUNDAY_MESSAGE = "Dinsides no trabaja los domingos. Elige otra fecha de envío.";

/** Mediodía UTC: el día de la semana no cambia con la zona horaria de la computadora. */
const noon = (day: string) => new Date(`${day}T12:00:00Z`);

export const isSunday = (day: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(day) && noon(day).getUTCDay() === 0;

/** Fecha de envío por defecto: hoy, o el lunes si hoy es domingo. */
export function firstShippingDay(today: string): string {
  if (!isSunday(today)) return today;
  const next = noon(today);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

/** Distritos de la lista de Dinsides que en realidad son la entrega en una agencia de Lima (para provincia). */
export const isAgencyDistrict = (district: string): boolean =>
  /\b(shalom|olva|marvisur)\b/i.test(district);

export const agencyDocumentMessage = (district: string): string =>
  `Falta el documento (DNI) de quien recibe: Dinsides lo pide para ${district}.`;
export const agencyChargeMessage = (district: string): string =>
  `En ${district} Dinsides no cobra al entregar. Cobra antes, elige «No cobrar» y escribe el motivo, o cambia el distrito.`;

/** Dirección de recojo por defecto: la predeterminada si tiene cobertura; si no, la primera que la tenga. */
export const defaultPickup = (addresses: DinsidesPickupAddress[]): string =>
  (
    addresses.find((address) => address.isDefault && address.hasCoverage) ??
    addresses.find((address) => address.hasCoverage)
  )?.alias ?? "";

/** Por qué Dinsides no podría recoger ahí. `null` = sin problema. `alias` vacío = la predeterminada. */
export function pickupProblem(
  addresses: DinsidesPickupAddress[],
  alias: string,
  service: string,
): string | null {
  if (service === "recojo") return null; // ese servicio no manda dirección de recojo
  const chosen = addresses.find((address) => (alias ? address.alias === alias : address.isDefault));
  if (!chosen || chosen.hasCoverage) return null;
  return `Dinsides no recoge en «${chosen.name}» (sin cobertura). ${
    addresses.some((address) => address.hasCoverage)
      ? "Elige otra dirección de recojo."
      : "Agrega una dirección con cobertura en el portal de Dinsides."
  }`;
}

/** Avisos de Dinsides sobre un envío aceptado (cambió la fecha, flete por confirmar…). */
export function shipmentNotices(data: DinsidesShipmentData | null | undefined): string[] {
  const list = Array.isArray(data?.avisos) ? data.avisos : [];
  const texts = list.map((item: unknown) => {
    if (typeof item === "string") return item.trim();
    const record = (item ?? {}) as Record<string, unknown>;
    const text = record.mensaje ?? record.detalle;
    return typeof text === "string" ? text.trim() : "";
  });
  return [...new Set(texts.filter(Boolean))];
}

const SHIFT_LABELS: Record<string, string> = { manana: "por la mañana", tarde: "por la tarde" };

/** Turno que asignó Dinsides, en palabras. */
export const shiftLabel = (shift: unknown): string | null =>
  typeof shift === "string" ? (SHIFT_LABELS[shift] ?? null) : null;

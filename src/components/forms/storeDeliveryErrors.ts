import axios from "axios";
import type { StoreDeliveryOption } from "@/features/live/types";

type Field = { label: string; feminine: boolean };
const FIELDS: Record<string, Field> = {
  district: { label: "el distrito", feminine: false },
  agencyId: { label: "el código de agencia", feminine: false },
  agency: { label: "el nombre de la agencia", feminine: false },
  address: { label: "la dirección de la agencia", feminine: true },
  hours: { label: "el horario", feminine: false },
  price: { label: "la tarifa", feminine: true },
  department: { label: "el departamento", feminine: false },
  province: { label: "la provincia", feminine: true },
  courier: { label: "el courier", feminine: false },
  type: { label: "el tipo de entrega", feminine: false },
};
const PREFIX = /^deliverySettings\.options\.(\d+)\.(.+)$/;

function coverageLabel(index: number, option: StoreDeliveryOption | undefined): string {
  if (!option) return `Cobertura ${index + 1}`;
  const what =
    option.type === "HOME"
      ? "Domicilio"
      : `${option.courier === "OLVA" ? "Olva" : "Shalom"}${option.agency ? ` · ${option.agency}` : ""}`;
  const where = [option.department, option.province, option.district].filter(Boolean).join(" / ");
  return `Cobertura ${index + 1} (${where ? `${what} · ${where}` : what})`;
}

function explain(rest: string): string {
  const [property, ...words] = rest.split(" ");
  const field = FIELDS[property];
  // Custom rules (storeDeliveryCoverage) already come in Spanish and do not start with a property name.
  if (!field || !words.length) return rest;
  const text = words.join(" ");
  const empty = field.feminine ? "vacía" : "vacío";
  const long = field.feminine ? "demasiado larga" : "demasiado largo";
  const high = field.feminine ? "demasiado alta" : "demasiado alto";
  const negative = field.feminine ? "negativa" : "negativo";
  const max = text.match(/shorter than or equal to (\d+)/);
  if (/longer than or equal to|should not be empty/.test(text)) return `${field.label} no puede quedar ${empty}.`;
  if (max) return `${field.label} es ${long} (máximo ${max[1]} caracteres).`;
  if (/must not be less than/.test(text)) return `${field.label} no puede ser ${negative}.`;
  if (/must not be greater than/.test(text)) return `${field.label} es ${high}.`;
  if (/must be a number/.test(text)) return `${field.label} debe ser un número con hasta 2 decimales.`;
  if (/one of the following values/.test(text)) return `${field.label} tiene un valor no permitido.`;
  return rest;
}

/** One readable line per coverage the server rejected; `null` when the error is not coverage validation. */
export function deliverySettingsErrors(error: unknown, options: StoreDeliveryOption[]): string[] | null {
  if (!axios.isAxiosError(error)) return null;
  const raw: unknown = error.response?.data?.message;
  const messages = (Array.isArray(raw) ? raw : [raw]).filter((m): m is string => typeof m === "string");
  if (!messages.some((message) => PREFIX.test(message))) return null;
  // General messages (for example the list limit) stay as received, next to the coverage lines.
  return messages.map((message) => {
    const match = message.match(PREFIX);
    if (!match) return message;
    const index = Number(match[1]);
    return `${coverageLabel(index, options[index])}: ${explain(match[2])}`;
  });
}

import { API } from "@/lib/api";
import axiosAuth from "@/lib/axiosAuth";
import { assertWhatsAppContractAvailable } from "../constants/whatsapp-contracts";

/** CRM v16 · tipos de mensaje con horario propio en wa_hours. */
export type WhatsAppHoursKind = "collections" | "postsale" | "broadcasts";

export interface WhatsAppHoursDto {
  kind: WhatsAppHoursKind;
  /** Días ISO: 1 = lunes … 7 = domingo. */
  days: number[];
  from: string;
  to: string;
  /** Solo difusiones: máximo por cliente en 7 días. */
  weeklyLimit: number | null;
  /** false = horario por defecto (la tienda aún no lo guardó). */
  saved: boolean;
  version: number;
}

export interface WhatsAppHoursInput {
  days: number[];
  from: string;
  to: string;
  weeklyLimit?: number | null;
}

const HOURS_URL = `${API.integrations}/wa/hours`;

// GET /wa/hours?storeId=
export async function getWhatsAppHours(storeId: string): Promise<WhatsAppHoursDto[]> {
  assertWhatsAppContractAvailable("hours");
  const { data } = await axiosAuth.get<{ items: WhatsAppHoursDto[] }>(HOURS_URL, {
    params: { storeId },
  });
  return data.items;
}

// PUT /wa/hours/:kind?storeId= con If-Match
export async function updateWhatsAppHours(
  storeId: string,
  kind: WhatsAppHoursKind,
  version: number,
  body: WhatsAppHoursInput,
): Promise<WhatsAppHoursDto> {
  assertWhatsAppContractAvailable("hours");
  const { data } = await axiosAuth.put<WhatsAppHoursDto>(`${HOURS_URL}/${kind}`, body, {
    params: { storeId },
    headers: { "If-Match": String(version) },
  });
  return data;
}

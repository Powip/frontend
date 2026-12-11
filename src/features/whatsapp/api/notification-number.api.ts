import { API } from "@/lib/api";
import axiosAuth from "@/lib/axiosAuth";
import { assertWhatsAppContractAvailable } from "../constants/whatsapp-contracts";

export interface WhatsAppNotificationNumberOption {
  id: string;
  phone: string;
  /** Tienda dueña del número (null = número de toda la empresa). */
  storeId: string | null;
}

/** GET/PUT /wa/notification-number: número de los avisos de una tienda sin número propio. */
export interface WhatsAppNotificationNumberDto {
  hasOwnNumber: boolean;
  /** Número con el que salen hoy los avisos de la tienda (null = ninguno: no se envían). */
  current: WhatsAppNotificationNumberOption | null;
  chosenId: string | null;
  options: WhatsAppNotificationNumberOption[];
}

const URL = `${API.integrations}/wa/notification-number`;

export async function getWhatsAppNotificationNumber(
  storeId: string,
): Promise<WhatsAppNotificationNumberDto> {
  assertWhatsAppContractAvailable("rules");
  const { data } = await axiosAuth.get<WhatsAppNotificationNumberDto>(URL, { params: { storeId } });
  return data;
}

export async function saveWhatsAppNotificationNumber(
  storeId: string,
  credentialId: string | null,
): Promise<WhatsAppNotificationNumberDto> {
  assertWhatsAppContractAvailable("rules");
  const { data } = await axiosAuth.put<WhatsAppNotificationNumberDto>(
    URL,
    { credentialId },
    { params: { storeId } },
  );
  return data;
}

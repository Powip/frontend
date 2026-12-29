import { toast } from "sonner";
import { SalesChannel } from "@/enum/Order.enum";
import { isMaskedPhone } from "@/lib/crmPhone";
import type { Client } from "@/interfaces/ICliente";
import { createClient, updateClient, type UpdateClientPayload } from "@/services/clients.service";
import { createConversationClient, linkConversationOrder } from "@/services/crmService";
import type { SaleSalesChannel } from "@/services/saleContextService";

/**
 * Contexto «vender desde el chat»: registrar-venta lo recibe por URL desde la
 * Bandeja del CRM (`crmConversationId`, `crmPhone`, `returnTo`).
 */
export interface CrmSaleContext {
  conversationId: string;
  phone: string;
  returnTo: string;
  /** El chat tiene teléfono, pero está oculto para quien vende. */
  phoneHidden?: boolean;
}

// ms-ventas acepta `conversationId` de hasta 200 caracteres.
const MAX_CONVERSATION_ID = 200;

function safeInternalPath(path: string | null): string | null {
  return path &&
    path.startsWith("/") &&
    !path.startsWith("//") &&
    !path.includes("\\")
    ? path
    : null;
}

export function parseCrmSaleContext(params: {
  get(name: string): string | null;
}): CrmSaleContext | null {
  const conversationId = params.get("crmConversationId")?.trim();
  if (!conversationId || conversationId.length > MAX_CONVERSATION_ID) return null;
  const phone = params.get("crmPhone")?.trim() ?? "";
  return {
    conversationId,
    phone,
    returnTo:
      safeInternalPath(params.get("returnTo")) ??
      `/comercial/ventas-chat/bandeja?c=${encodeURIComponent(conversationId)}`,
    ...(!phone && params.get("crmPhoneHidden") === "1" ? { phoneHidden: true } : {}),
  };
}

/**
 * El chat oculta el teléfono a quien vende (la Bandeja no lo manda por URL).
 * El servidor del CRM sí lo conoce y busca o crea el cliente con él.
 */
export function chatHidesPhone(ctx: CrmSaleContext | null): boolean {
  return Boolean(ctx?.phoneHidden && !ctx.phone);
}

/**
 * ms-ventas devuelve el teléfono sin máscara al actualizar la ficha. Si el que
 * ya se mostraba estaba oculto, se conserva oculto.
 */
export function keepHiddenPhone(next: Client, prev: Client | null | undefined): Client {
  return prev && isMaskedPhone(prev.phoneNumber) ? { ...next, phoneNumber: prev.phoneNumber } : next;
}

type NewClient = Parameters<typeof createClient>[0];

/**
 * Crea el cliente de la venta. Si el chat oculta el teléfono y no se escribió
 * otro, el CRM lo crea con el número real del chat y después se guardan los
 * demás datos del formulario en la ficha.
 */
export async function createSaleClient(
  ctx: CrmSaleContext | null,
  payload: NewClient,
): Promise<Client> {
  // Un teléfono oculto (***) solo sirve para mostrarlo: nunca se guarda.
  const data = isMaskedPhone(payload.phoneNumber) ? { ...payload, phoneNumber: undefined } : payload;
  if (!ctx || !chatHidesPhone(ctx) || data.phoneNumber?.trim()) return createClient(data);
  const created = await createConversationClient(ctx.conversationId, {
    fullName: payload.fullName,
    city: payload.city,
    province: payload.province,
    district: payload.district,
    address: payload.address,
  });
  const extras: UpdateClientPayload = {};
  if (payload.email) extras.email = payload.email;
  if (payload.documentType) {
    extras.documentType = payload.documentType;
    extras.documentNumber = payload.documentNumber ?? null;
  }
  if (payload.clientType !== "TRADICIONAL") extras.clientType = payload.clientType;
  if (payload.reference) extras.reference = payload.reference;
  if (payload.latitude !== undefined) extras.latitude = payload.latitude;
  if (payload.longitude !== undefined) extras.longitude = payload.longitude;
  if (payload.googleMapsUrl) extras.googleMapsUrl = payload.googleMapsUrl;
  if (!Object.keys(extras).length) return created;
  try {
    const updated = await updateClient(created.id, { companyId: payload.companyId, ...extras });
    // La respuesta trae el número real: se conserva el que devolvió el CRM.
    return { ...updated, phoneNumber: created.phoneNumber };
  } catch {
    toast.warning(
      "Cliente creado, pero no se guardaron algunos datos (email, documento o referencia). Complétalos en su ficha.",
    );
    return created;
  }
}

/** Campos extra del payload de `POST order-header/manual`. */
export function crmSalePayload(ctx: CrmSaleContext | null): { conversationId?: string } {
  return ctx ? { conversationId: ctx.conversationId } : {};
}

/**
 * Canal de venta WhatsApp para preseleccionar. Solo si no hay ambigüedad:
 * - tienda con canales configurados: exactamente un canal WhatsApp activo;
 * - tienda sin canales configurados: el canal heredado WHATSAPP, si está en la lista.
 * Devuelve null si no se puede elegir con seguridad (el usuario elige).
 */
export function pickWhatsappChannel(
  storeChannels: SaleSalesChannel[],
  legacyChannels: string[],
): { id: string | undefined; type: SalesChannel } | null {
  if (storeChannels.length > 0) {
    const whatsapp = storeChannels.filter(
      (c) => c.type === "WHATSAPP" && c.isActive !== false,
    );
    return whatsapp.length === 1
      ? { id: whatsapp[0].id, type: SalesChannel.WHATSAPP }
      : null;
  }
  return legacyChannels.includes("WHATSAPP")
    ? { id: undefined, type: SalesChannel.WHATSAPP }
    : null;
}

/**
 * Vincula el pedido recién creado a la conversación. Nunca lanza ni deshace la
 * venta: si falla, avisa. Devuelve true si quedó vinculado.
 */
export async function linkSaleToConversation(
  ctx: CrmSaleContext,
  order: { id: string; orderNumber?: string | null },
): Promise<boolean> {
  try {
    await linkConversationOrder(ctx.conversationId, {
      orderId: order.id,
      ...(order.orderNumber ? { orderNumber: order.orderNumber } : {}),
    });
    return true;
  } catch {
    toast.warning(
      "El pedido se registró, pero no se pudo vincular al chat. Abre la conversación y avísale a soporte si no aparece.",
    );
    return false;
  }
}

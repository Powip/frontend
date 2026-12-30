/** CRM v16, capítulos 10 a 13: contexto del cliente en el chat (lo arma ms-crm). */

export type ChatZone = "lima" | "provincia";
export type AgencyCourier = "shalom" | "olva";

export interface ContextRules {
  atencion: { estado: boolean; reclamo: boolean; aviso: boolean };
  zona: { anuncio: boolean; cliente: boolean; hist: boolean };
  agencias: { sugerir: boolean; shalom: boolean; olva: boolean; n: number };
  /** CRM v19 (mockup › Equipo y colas): chats que entran al número propio de una vendedora. */
  numeros: { propio: "ella" | "reparto"; min: number };
  /** CRM v19 (mockup › Equipo y colas): confirmación COD de Shopify. `pau` envía mensajes reales: nace apagado. */
  cod: { pau: boolean; horas: number; duda: boolean };
}

/** Pedido no entregado del cliente, de cualquier tienda (sin la clave de envío). */
export interface OpenOrder {
  id: string;
  orderNumber: string;
  storeId: string;
  status: string;
  courier: string | null;
  deliveryType: "HOME" | "AGENCY" | null;
  agency: string | null;
  total: number;
  paid: number;
  balance: number;
  hasShippingKey: boolean;
  trackingUrl: string;
  createdAt: string;
}

export interface ChosenAgency {
  courier: AgencyCourier;
  id: string | null;
  name: string;
  address: string | null;
  city: string | null;
  chosenAt: string;
  chosenBy: string | null;
}

export interface ConversationContext {
  openOrder: OpenOrder | null;
  openOrders: OpenOrder[];
  statusMessage: string | null;
  zone: { zone: ChatZone; city: string | null; source: string; label: string } | null;
  adProduct: { adId: string; productId: string | null; name: string | null; price: number | null } | null;
  adWithoutProduct: boolean;
  /** CRM v19 (cap. 35): producto de la conversación. Opcional: un ms-crm anterior no lo manda. */
  product?: ConversationProduct;
  agency: ChosenAgency | null;
  agencyLabel: string | null;
  showAgencies: boolean;
  agencies: ContextRules["agencias"];
  coreUnavailable: boolean;
}

/** CRM v19 (cap. 35): elegido por la vendedora, del anuncio o «Sin detectar» (source null). */
export interface ConversationProduct {
  productId: string | null;
  name: string | null;
  source: "manual" | "ad" | "first_message" | "chat" | "order" | "ai" | null;
  reason: string;
  /** CRM v19 (35): el producto ya no está activo en Productos en venta. */
  inactive?: boolean;
  /** CRM v19 (35): otros productos activos que mencionó («También preguntó por»). */
  mentioned?: { productId: string; name: string | null }[];
}

export interface AgencyChoiceInput {
  courier: AgencyCourier;
  name: string;
  id?: string | null;
  address?: string | null;
  city?: string | null;
}

/** Agencia en la lista del chat, venga de Shalom o de Olva. */
export interface AgencyOption {
  courier: AgencyCourier;
  id: string;
  name: string;
  address: string;
}

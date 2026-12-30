import axiosAuth from "@/lib/axiosAuth";
import { API } from "@/lib/api";

const PLAN = `${API.crm}/crm/plan`;
const ACCESS = `${API.crm}/crm/access`;
const CHANNELS = `${API.crm}/crm/channels`;

export type CrmAccountType = "core" | "solo";

/** Plan del CRM: lo pagado en ms-subscription y precios provisionales (CRM_PLAN_*). Solo lectura. */
export interface CrmPlanQuote {
  pauOn: boolean;
  accountType: CrmAccountType;
  domain: string;
  currency: string;
  prices: { crm: number; pau: number; bundle: number; extraSeat: number };
  bundleSavings: number;
  seats: { used: number; included: number; extra: number };
  basePrice: number;
  monthlyTotal: number;
}

export type CrmDenyReason = "no_company" | "email" | "email_unverified" | "role" | "not_paid" | "unavailable";

/** Quién puede entrar al CRM y qué pagó la empresa. Lo decide ms-crm (correo permitido + pago). */
export interface CrmAccess {
  allowed: boolean;
  reason?: CrmDenyReason;
  level: string | null;
  crm: boolean;
  pau: boolean;
  until: string | null;
  source: string | null;
  /** MANUAL = activado por POWIP sin cobro; FLOW / MERCADOPAGO = pagado. */
  via?: string | null;
}

export interface ChannelAccount {
  id: string;
  channel: string;
  accountId: string;
  name: string | null;
  storeId: string | null;
  isActive: boolean;
  createdAt: string;
  /** Mensajes entrantes que el CRM no pudo guardar y nadie marcó como «Entendido». */
  inboundFailures?: { count: number; lastAt: string; lastReason: string } | null;
}

export interface UpdateChannelAccountInput {
  name?: string;
  storeId?: string | null;
}

export async function getCrmPlan(): Promise<CrmPlanQuote> {
  return (await axiosAuth.get<CrmPlanQuote>(PLAN)).data;
}

export async function getCrmAccess(): Promise<CrmAccess> {
  return (await axiosAuth.get<CrmAccess>(ACCESS)).data;
}

export async function listChannelAccounts(): Promise<ChannelAccount[]> {
  return (await axiosAuth.get<ChannelAccount[]>(CHANNELS)).data;
}

/** Alta o reconexión de una cuenta con su tienda (tras «Conectar con Facebook»). Solo admin. */
export async function connectChannelAccount(input: {
  channel: string;
  accountId: string;
  name?: string;
  storeId?: string | null;
}): Promise<ChannelAccount & { movedConversations?: number; created?: boolean }> {
  return (await axiosAuth.post(CHANNELS, input)).data;
}

export async function updateChannelAccount(
  id: string,
  input: UpdateChannelAccountInput,
): Promise<ChannelAccount & { movedConversations?: number }> {
  return (await axiosAuth.patch(`${CHANNELS}/${id}`, input)).data;
}

export async function disconnectChannelAccount(id: string): Promise<ChannelAccount> {
  return (await axiosAuth.post<ChannelAccount>(`${CHANNELS}/${id}/disconnect`)).data;
}

export async function dismissInboundFailures(id: string): Promise<{ dismissed: number }> {
  return (await axiosAuth.post<{ dismissed: number }>(`${CHANNELS}/${id}/inbound-failures/dismiss`)).data;
}

export async function reconnectChannelAccount(id: string): Promise<ChannelAccount> {
  return (await axiosAuth.post<ChannelAccount>(`${CHANNELS}/${id}/reconnect`)).data;
}

/** Lo que borró «Eliminar»: la cuenta, sus chats con mensajes y archivos, y su conexión. */
export interface DeletedChannelAccount {
  id: string;
  channel: string;
  accountId: string;
  deletedConversations: number;
  deletedMessages: number;
  deletedFiles: number;
  connection: string;
}

/** Solo el dueño o administrador de la empresa. No se puede deshacer. */
export async function deleteChannelAccount(id: string): Promise<DeletedChannelAccount> {
  return (await axiosAuth.delete<DeletedChannelAccount>(`${CHANNELS}/${id}`)).data;
}

/**
 * CRM v19 (U.6, Revisión 4): avisa una vez que la persona abrió el CRM. Si la empresa tiene
 * «Sumar al reparto a cada Asesora nueva», ms-crm la suma (solo nivel Asesora) con este nombre.
 */
export async function openCrm(userName?: string): Promise<{ enrolled: boolean }> {
  return (await axiosAuth.post<{ enrolled: boolean }>(`${API.crm}/crm/team/me/open`, userName ? { userName } : {})).data;
}

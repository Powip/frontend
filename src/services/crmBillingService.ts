import axios from "axios";
import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";
import type { CrmBilling, CrmPlanCode, CrmPurchase } from "@/types/crmBilling";

const BASE = `${GATEWAY.subscription}/subscriptions/billing/crm`;

export const fetchCrmBilling = async (): Promise<CrmBilling> => (await axiosAuth.get<CrmBilling>(BASE)).data;

/** Crea la compra y devuelve la página de pago de Flow (primer mes). El acceso nace cuando Flow confirma el pago. */
export const buyCrm = async (code: CrmPlanCode): Promise<CrmPurchase> =>
  (await axiosAuth.post<CrmPurchase>(`${BASE}/purchases`, { code })).data;

/** «Cambiar a…» el otro plan. Si hay diferencia que pagar devuelve la página de Flow; si no, ya quedó cambiado. */
export const changeCrm = async (code: CrmPlanCode): Promise<CrmPurchase> =>
  (await axiosAuth.post<CrmPurchase>(`${BASE}/change`, { code })).data;

export const fetchCrmPurchase = async (purchaseId: string): Promise<CrmPurchase> =>
  (await axiosAuth.get<CrmPurchase>(`${BASE}/purchases/${purchaseId}`)).data;

/** Quita el CRM: no se renueva y vale hasta el último día pagado. */
export const cancelCrm = async (purchaseId: string): Promise<CrmPurchase> =>
  (await axiosAuth.delete<CrmPurchase>(`${BASE}/purchases/${purchaseId}`)).data;

const MESSAGES: Record<string, string> = {
  CRM_NOT_ON_SALE: "El CRM todavía no está a la venta.",
  CRM_EXEMPT: "Tu cuenta ya tiene el CRM incluido: no se paga.",
  CRM_ALREADY_ACTIVE: "Tu empresa ya tiene el CRM. Usa «Cambiar a…» para pasar al otro plan.",
  CRM_NOT_RENEWING: "No tienes un plan del CRM que se renueve. Cómpralo directamente.",
  CRM_SAME_PLAN: "Ya tienes ese plan del CRM.",
  CRM_RENEWING_SOON: "Tu mes del CRM se cobra hoy o mañana. Haz el cambio cuando ese cobro ya esté hecho.",
  CRM_UNKNOWN_PLAN: "Plan del CRM desconocido.",
  NO_FLOW_PLAN: "Para contratar el CRM tu cuenta necesita un plan activo con cobro automático en Flow.",
  NOT_ADMIN: "Solo el dueño o un administrador de la cuenta puede contratar el CRM.",
  FLOW_UNAVAILABLE: "No pudimos comunicarnos con Flow. Intenta de nuevo en unos minutos.",
};

/** Mensaje en español para el `code` que devuelve ms-subscription. */
export function crmBillingErrorMessage(err: unknown): string {
  const code = axios.isAxiosError(err) ? (err.response?.data as { code?: string })?.code : undefined;
  return (code && MESSAGES[code]) || "No se pudo completar la operación. Intenta de nuevo.";
}

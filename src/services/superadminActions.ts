import axiosAuth from "@/lib/axiosAuth";
import type {
  AccessOverride,
  AdminAction,
  AdminClientAddOn,
  AdminOffer,
  AdminPayment,
  AdminSubscription,
  LimaDay,
  ManualPaymentMethod,
  OfferChannel,
  OfferDiscount,
} from "@/lib/superadmin/types";

// FEAT-37 tanda 2 — escrituras del superadmin (solo superadmin; el token interno no las hace). Cada una lleva un
// requestId: repetirlo devuelve el resultado sin aplicar el cambio de nuevo.

const base = () => `${process.env.NEXT_PUBLIC_API_SUBS || "http://localhost:8081/api/v1"}/subscriptions/admin`;
const id = (valor: string) => encodeURIComponent(valor);

export async function registrarPago(
  subscriptionId: string,
  body: {
    requestId: string;
    amount: number;
    paidOn: LimaDay;
    method: ManualPaymentMethod;
    operation: string | null;
    renew: boolean;
  },
): Promise<{ subscription: AdminSubscription; payment: AdminPayment | null }> {
  const { data } = await axiosAuth.post(`${base()}/subscriptions/${id(subscriptionId)}/payments`, body);
  return data;
}

export async function extender(
  subscriptionId: string,
  body: { requestId: string; newEndDate: LimaDay; reason: string },
): Promise<AdminSubscription> {
  const { data } = await axiosAuth.post(`${base()}/subscriptions/${id(subscriptionId)}/extend`, body);
  return data;
}

export async function agregarAddOn(
  subscriptionId: string,
  body: { requestId: string; code: string; amount: number | null; courtesy: boolean; until: LimaDay | null; reason: string },
): Promise<AdminClientAddOn[]> {
  const { data } = await axiosAuth.post(`${base()}/subscriptions/${id(subscriptionId)}/add-ons`, body);
  return data;
}

export async function quitarAddOn(
  subscriptionId: string,
  code: string,
  body: { requestId: string; reason: string },
): Promise<AdminClientAddOn[]> {
  const { data } = await axiosAuth.delete(`${base()}/subscriptions/${id(subscriptionId)}/add-ons/${id(code)}`, {
    data: body,
  });
  return data;
}

export async function eximir(
  companyId: string,
  body: { requestId: string; until: LimaDay | null; reason: string },
): Promise<AccessOverride[]> {
  const { data } = await axiosAuth.post(`${base()}/companies/${id(companyId)}/exemption`, body);
  return data;
}

export async function quitarExencion(companyId: string, body: { requestId: string; reason: string }): Promise<AccessOverride[]> {
  const { data } = await axiosAuth.delete(`${base()}/companies/${id(companyId)}/exemption`, { data: body });
  return data;
}

export async function suspender(companyId: string, body: { requestId: string; reason: string }): Promise<AccessOverride[]> {
  const { data } = await axiosAuth.post(`${base()}/companies/${id(companyId)}/suspension`, body);
  return data;
}

export async function levantarSuspension(
  companyId: string,
  body: { requestId: string; reason: string },
): Promise<AccessOverride[]> {
  const { data } = await axiosAuth.delete(`${base()}/companies/${id(companyId)}/suspension`, { data: body });
  return data;
}

export async function getAdminActions(filtro: { userId?: string; companyId?: string; limit?: number } = {}): Promise<AdminAction[]> {
  const { data } = await axiosAuth.get(`${base()}/actions`, { params: filtro });
  return (data as Omit<AdminAction, "source">[]).map((a) => ({ ...a, source: "suscripciones" as const }));
}

/** T4-2: anota que se le ofreció un add-on a un cliente (el descuento solo se anota, no se aplica). */
export async function ofrecerAddOn(
  userId: string,
  body: {
    requestId: string;
    companyId: string | null;
    addOnCode: string;
    channel: OfferChannel;
    responsible: string | null;
    message: string;
    discount: OfferDiscount;
  },
): Promise<AdminOffer> {
  const { data } = await axiosAuth.post(`${base()}/clients/${id(userId)}/offers`, body);
  return data;
}

/** T4-2: ofertas de los últimos `days` días (la más nueva primero). */
export async function getOfertas(days = 90): Promise<AdminOffer[]> {
  const { data } = await axiosAuth.get(`${base()}/offers`, { params: { days } });
  return data;
}

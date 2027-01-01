import axiosAuth from "@/lib/axiosAuth";
import { argsDePaso, configDePaso } from "@/lib/superadmin/tokenDePaso";
import type {
  AccessOverride,
  AdminAction,
  AdminClientAddOn,
  AdminOffer,
  AdminPayment,
  AdminSubscription,
  BajaDeshecha,
  CobroFlow,
  CobrosFlow,
  LimaDay,
  ManualPaymentMethod,
  OfferChannel,
  OfferDiscount,
  PlanPreview,
  ResultadoSuscripcion,
  TipoPago,
  VistaPreviaAddOn,
  VistaPreviaBaja,
  VistaPreviaNoCobrar,
  VistaPreviaPago,
  VistaPreviaQuitarAddOn,
} from "@/lib/superadmin/types";
import type { BackendAddOn } from "@/types/onboarding";

// FEAT-37 tanda 2 — escrituras del superadmin (solo superadmin; el token interno no las hace). Cada una lleva un
// requestId: repetirlo devuelve el resultado sin aplicar el cambio de nuevo.
//
// FEAT-37 T5-8 — las que mueven dinero (todas menos ofertas, historial y el preview) suman `X-Step-Up` si hay un token
// de paso vigente (`argsDePaso` / `configDePaso`). Con `MONEY_2FA_MODE=enforce` y sin token, ms-subscription responde
// 403 `STEP_UP_REQUIRED`: `useAccion` pide el código y reintenta con el mismo requestId.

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
    /** T5-3: RENEWAL (el de siempre) o EXTRA (una diferencia: no renueva; con `renew: true` da 422 EXTRA_CANNOT_RENEW). */
    kind: TipoPago;
  },
): Promise<{ subscription: AdminSubscription; payment: AdminPayment | null }> {
  const { data } = await axiosAuth.post(`${base()}/subscriptions/${id(subscriptionId)}/payments`, body, ...argsDePaso());
  return data;
}

export async function extender(
  subscriptionId: string,
  body: { requestId: string; newEndDate: LimaDay; reason: string },
): Promise<AdminSubscription> {
  const { data } = await axiosAuth.post(`${base()}/subscriptions/${id(subscriptionId)}/extend`, body, ...argsDePaso());
  return data;
}

export async function agregarAddOn(
  subscriptionId: string,
  body: { requestId: string; code: string; amount: number | null; courtesy: boolean; until: LimaDay | null; reason: string },
): Promise<AdminClientAddOn[]> {
  const { data } = await axiosAuth.post(`${base()}/subscriptions/${id(subscriptionId)}/add-ons`, body, ...argsDePaso());
  return data;
}

export async function quitarAddOn(
  subscriptionId: string,
  code: string,
  body: { requestId: string; reason: string },
): Promise<AdminClientAddOn[]> {
  const { data } = await axiosAuth.delete(`${base()}/subscriptions/${id(subscriptionId)}/add-ons/${id(code)}`, {
    data: body,
    ...configDePaso(),
  });
  return data;
}

export async function eximir(
  companyId: string,
  body: { requestId: string; until: LimaDay | null; reason: string },
): Promise<AccessOverride[]> {
  const { data } = await axiosAuth.post(`${base()}/companies/${id(companyId)}/exemption`, body, ...argsDePaso());
  return data;
}

export async function quitarExencion(companyId: string, body: { requestId: string; reason: string }): Promise<AccessOverride[]> {
  const { data } = await axiosAuth.delete(`${base()}/companies/${id(companyId)}/exemption`, { data: body, ...configDePaso() });
  return data;
}

export async function suspender(companyId: string, body: { requestId: string; reason: string }): Promise<AccessOverride[]> {
  const { data } = await axiosAuth.post(`${base()}/companies/${id(companyId)}/suspension`, body, ...argsDePaso());
  return data;
}

export async function levantarSuspension(
  companyId: string,
  body: { requestId: string; reason: string },
): Promise<AccessOverride[]> {
  const { data } = await axiosAuth.delete(`${base()}/companies/${id(companyId)}/suspension`, { data: body, ...configDePaso() });
  return data;
}

/**
 * Catálogo de add-ons del panel: trae también los que no están a la venta (`active: false`, como el CRM mientras
 * CRM_ADDONS_ACTIVE=false), que el superadmin solo puede dar de cortesía. El catálogo público (`fetchAddOns`) no cambia.
 */
export async function getCatalogoAddOnsAdmin(signal?: AbortSignal): Promise<BackendAddOn[]> {
  const { data } = await axiosAuth.get<BackendAddOn[]>(`${base()}/add-ons`, { signal });
  return Array.isArray(data) ? data : [];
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

// FEAT-37 E3 — cambiar el plan, bajas y cortar ahora. Mismas reglas que las de arriba: solo superadmin y un requestId
// por intento. Los errores suben tal cual (`mensajeError(e, "plan")` o `mensajeError(e, "baja")` los lee, según la acción).
// Con `FLOW_ERROR` y `FLOW_REVIEW_NEEDED` nunca se manda un requestId nuevo solo: lo decide la persona después de mirar Flow.

/** El preview llama a Flow: `axiosAuth` no trae tope de tiempo y un cálculo lento dejaría «Calculando…» para siempre. */
const TIMEOUT_PREVIEW_MS = 20_000;

/** Qué pasaría al cambiar a `planId`: lo que Flow cobra hoy y desde cuándo rige. No cambia nada. */
export async function previsualizarPlan(subscriptionId: string, planId: string): Promise<PlanPreview> {
  const { data } = await axiosAuth.get(`${base()}/subscriptions/${id(subscriptionId)}/plan-preview`, {
    params: { planId },
    timeout: TIMEOUT_PREVIEW_MS,
  });
  return data;
}

/** Cambia el plan. `difference` es solo de una manual (la diferencia que ya cobró el superadmin); en Flow da 422. */
export async function cambiarPlan(
  subscriptionId: string,
  body: {
    requestId: string;
    planId: string;
    difference?: { amount: number; paidOn: LimaDay; method: ManualPaymentMethod; operation?: string | null };
    reason: string;
  },
): Promise<ResultadoSuscripcion> {
  const { data } = await axiosAuth.post(`${base()}/subscriptions/${id(subscriptionId)}/plan`, body, ...argsDePaso());
  return data;
}

/** Deshace una bajada de plan programada en Flow. */
export async function deshacerCambioDePlan(
  subscriptionId: string,
  body: { requestId: string; reason: string },
): Promise<ResultadoSuscripcion> {
  const { data } = await axiosAuth.delete(`${base()}/subscriptions/${id(subscriptionId)}/plan-change`, { data: body, ...configDePaso() });
  return data;
}

/** Programa la baja al fin del período pagado. Repetirla con una baja ya programada también da 200. */
export async function programarBaja(
  subscriptionId: string,
  body: { requestId: string; reason: string },
): Promise<ResultadoSuscripcion> {
  const { data } = await axiosAuth.post(`${base()}/subscriptions/${id(subscriptionId)}/cancel`, body, ...argsDePaso());
  return data;
}

/**
 * Da de baja al fin del período pagado SOLO esta suscripción de Flow, cuando el dueño tiene otra de Flow que sigue cobrando
 * (una duplicada). No toca la otra ni los RUC. Sin otra que cobre da 409 `NO_OTHER_FLOW`. Repetirla con el mismo requestId
 * devuelve lo ya hecho. Flow no reactiva una suscripción cancelada: no se puede deshacer.
 */
export async function darDeBajaDuplicada(
  subscriptionId: string,
  body: { requestId: string; reason: string },
): Promise<ResultadoSuscripcion> {
  const { data } = await axiosAuth.post(`${base()}/subscriptions/${id(subscriptionId)}/cancel-duplicate`, body, ...argsDePaso());
  return data;
}

/** Deshace una baja programada (solo una manual: la de Flow da 409 `FLOW_CANNOT_UNDO`). */
export async function deshacerBaja(subscriptionId: string, body: { requestId: string; reason: string }): Promise<BajaDeshecha> {
  const { data } = await axiosAuth.delete(`${base()}/subscriptions/${id(subscriptionId)}/cancel`, { data: body, ...configDePaso() });
  return data;
}

/** Corta el acceso hoy. `confirmation` es el nombre de la empresa tal como lo escribió la persona. */
export async function cortarAhora(
  subscriptionId: string,
  body: { requestId: string; reason: string; companyId: string; confirmation: string },
): Promise<ResultadoSuscripcion> {
  const { data } = await axiosAuth.post(`${base()}/subscriptions/${id(subscriptionId)}/cancel-now`, body, ...argsDePaso());
  return data;
}

// FEAT-37 D5-6 — vistas previas de los diálogos: los montos y las fechas de plata los calcula el backend con las mismas
// funciones que la acción. Son POST (solo superadmin) y no escriben nada. No llaman a Flow: tope de 10 s.
const TIMEOUT_VISTA_PREVIA_MS = 10_000;

/** Registrar pago: monto sugerido (el próximo cobro) y lo que cubre si renueva. `amount` null = sin comparar. */
export async function previsualizarPago(
  subscriptionId: string,
  body: { amount: number | null; paidOn: LimaDay; kind: TipoPago; renew: boolean },
  signal?: AbortSignal,
): Promise<VistaPreviaPago> {
  const { data } = await axiosAuth.post(`${base()}/subscriptions/${id(subscriptionId)}/payments/preview`, body, {
    timeout: TIMEOUT_VISTA_PREVIA_MS,
    signal,
  });
  return data;
}

/** Agregar add-on: lo que se guardaría (pactado, de Flow o cortesía). `amount` null = el de catálogo del ciclo. */
export async function previsualizarAddOn(
  subscriptionId: string,
  body: { code: string; courtesy: boolean; amount: number | null },
  signal?: AbortSignal,
): Promise<VistaPreviaAddOn> {
  const { data } = await axiosAuth.post(`${base()}/subscriptions/${id(subscriptionId)}/add-ons/preview`, body, {
    timeout: TIMEOUT_VISTA_PREVIA_MS,
    signal,
  });
  return data;
}

/** Quitar add-on: hasta cuándo rige o si se quita hoy. */
export async function previsualizarQuitarAddOn(
  subscriptionId: string,
  code: string,
  signal?: AbortSignal,
): Promise<VistaPreviaQuitarAddOn> {
  const { data } = await axiosAuth.post(
    `${base()}/subscriptions/${id(subscriptionId)}/add-ons/${id(code)}/remove-preview`,
    undefined,
    { timeout: TIMEOUT_VISTA_PREVIA_MS, signal },
  );
  return data;
}

/** Baja y cortar ahora: si la baja rige hoy y cuántos días pagados se pierden al cortar. */
export async function previsualizarBaja(subscriptionId: string, signal?: AbortSignal): Promise<VistaPreviaBaja> {
  const { data } = await axiosAuth.post(`${base()}/subscriptions/${id(subscriptionId)}/cancel-preview`, undefined, {
    timeout: TIMEOUT_VISTA_PREVIA_MS,
    signal,
  });
  return data;
}

// «No cobrar el próximo mes» (29-dic-2026): solo suscripciones de Flow. Pone en Flow un cupón 100 % de un uso; el
// próximo cobro sale en 0, sin comprobante, y el período avanza como pagado.

/** Las suscripciones de Flow del dueño (todas, con o sin empresa) con su próximo cobro y si se puede marcar. */
export async function getCobrosFlow(userId: string, signal?: AbortSignal): Promise<CobrosFlow> {
  const { data } = await axiosAuth.get(`${base()}/clients/${id(userId)}/flow-charges`, { signal });
  return data;
}

/** Fecha y monto del próximo cobro leídos de Flow. No escribe nada. Llama a Flow: tope de 20 s. */
export async function previsualizarNoCobrar(subscriptionId: string, signal?: AbortSignal): Promise<VistaPreviaNoCobrar> {
  const { data } = await axiosAuth.post(`${base()}/subscriptions/${id(subscriptionId)}/skip-next-charge/preview`, undefined, {
    timeout: TIMEOUT_PREVIEW_MS,
    signal,
  });
  return data;
}

/** No cobra el próximo mes. Repetirla con el mismo requestId devuelve lo ya hecho; con otro, 409 si ya está marcado. */
export async function noCobrarProximoMes(subscriptionId: string, body: { requestId: string; reason: string }): Promise<CobroFlow> {
  const { data } = await axiosAuth.post(`${base()}/subscriptions/${id(subscriptionId)}/skip-next-charge`, body, ...argsDePaso());
  return data;
}

/** Deshace el «no cobrar» antes del día del cobro (quita el cupón en Flow). */
export async function deshacerNoCobrar(subscriptionId: string, body: { requestId: string; reason: string }): Promise<CobroFlow> {
  const { data } = await axiosAuth.delete(`${base()}/subscriptions/${id(subscriptionId)}/skip-next-charge`, {
    data: body,
    ...configDePaso(),
  });
  return data;
}

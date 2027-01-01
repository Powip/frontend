import axios from "axios";
import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";
import type {
  BackendAddOn,
  BackendPlan,
  FlowCheckoutResponse,
  SubscriptionMe,
} from "@/types/onboarding";

/**
 * Llamadas del onboarding (FEAT-11).
 *
 * - Registro va a ms-auth por NEXT_PUBLIC_API_USERS. Login usa el proxy de
 *   la aplicación, como LoginForm, para que la cookie HttpOnly de refresh sea
 *   del mismo origen y permita recuperar la sesión al volver de Flow en Safari.
 * - Todo lo de suscripción va por el gateway (/subscription/** → ms-subscription)
 *   con el JWT real; ms-subscription saca el usuario del token.
 */
const API_USERS = (process.env.NEXT_PUBLIC_API_USERS ?? "").replace(/\/$/, "");

export interface RegisterPayload {
  name: string;
  surname: string;
  email: string;
  password: string;
  phoneNumber: string;
  identityDocument: string;
  address: string;
  district: string;
}

export async function registerAccount(payload: RegisterPayload): Promise<{ userId: string }> {
  const { data } = await axios.post<{ userId: string }>(`${API_USERS}/auth/register`, payload);
  return data;
}

export async function loginAccount(
  email: string,
  password: string,
): Promise<{ accessToken: string }> {
  const { data } = await axios.post<{ accessToken: string }>(
    "/api/auth/login",
    { email, password },
    { withCredentials: true },
  );
  return data;
}

export async function fetchPlans(signal?: AbortSignal): Promise<BackendPlan[]> {
  const { data } = await axiosAuth.get<BackendPlan[]>(`${GATEWAY.subscription}/plans`, { signal });
  return Array.isArray(data) ? data : [];
}

/** Créditos POWIP de Pau: solo se compran desde la pantalla de Pau, nunca en el catálogo normal. */
export const ADDONS_SOLO_DESDE_PAU = ["pau_basico", "pau_pro"];

export async function fetchAddOns(signal?: AbortSignal): Promise<BackendAddOn[]> {
  const { data } = await axiosAuth.get<BackendAddOn[]>(`${GATEWAY.subscription}/add-ons`, {
    signal,
  });
  return Array.isArray(data) ? data.filter((a) => !ADDONS_SOLO_DESDE_PAU.includes(a.code)) : [];
}

/**
 * options.migrate: lo manda solo "Pasate a Flow" (FEAT-25); sin él, un plan no-Flow vigente da 409.
 * options.billingEmail: email corregido para Flow cuando rechazó el de la cuenta (FIX-flow-email-invalido).
 */
export async function startFlowCheckout(
  planId: string,
  addOnIds: string[],
  options?: { migrate?: boolean; billingEmail?: string },
): Promise<FlowCheckoutResponse> {
  const { data } = await axiosAuth.post<FlowCheckoutResponse>(
    `${GATEWAY.subscription}/subscriptions/flow/checkout`,
    {
      planId,
      addOnIds,
      ...(options?.migrate ? { migrate: true } : {}),
      ...(options?.billingEmail ? { billingEmail: options.billingEmail } : {}),
    },
  );
  return data;
}

/** 200 → suscripción; 202 (CARD_PENDING) → Flow todavía no asentó la tarjeta. */
export async function confirmFlowCheckout(
  token: string,
): Promise<{ pending: true } | { pending: false; subscription: SubscriptionMe }> {
  const res = await axiosAuth.post<SubscriptionMe>(
    `${GATEWAY.subscription}/subscriptions/flow/confirm`,
    { token },
    { validateStatus: (s) => s === 200 || s === 202 },
  );
  return res.status === 202 ? { pending: true } : { pending: false, subscription: res.data };
}

export async function fetchMySubscription(accessToken?: string): Promise<SubscriptionMe | null> {
  const { data } = await axiosAuth.get<SubscriptionMe | null>(
    `${GATEWAY.subscription}/subscriptions/me`,
    accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : undefined,
  );
  return data ?? null;
}

/** Mensaje legible a partir del { code, error } que devuelve ms-subscription. */
export function apiErrorCode(err: unknown): string | undefined {
  return axios.isAxiosError(err) ? (err.response?.data as { code?: string })?.code : undefined;
}

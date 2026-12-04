export type OnboardingStep =
  | "REGISTRATION"
  | "ADDONS"
  | "CARD_REDIRECT"
  | "CARD_WIDGET"
  | "CONFIRMING"
  | "PAYMENT_PENDING"
  /** El banco rechazó el primer cobro: se ofrece «Usar otra tarjeta» sobre la misma suscripción. */
  | "CARD_REJECTED"
  | "EXISTING_SUBSCRIPTION"
  /** Migración a Flow programada (FEAT-25): Flow cobra por primera vez al vencer lo ya pagado. */
  | "MIGRATION_SCHEDULED"
  /** Flow rechazó el email (FIX-flow-email-invalido): el cliente lo corrige en el mismo paso. */
  | "INVALID_EMAIL"
  | "DONE"
  | "ERROR";

/** Add-on del catálogo de ms-subscription (GET /subscription/add-ons). */
export interface BackendAddOn {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  /** Monto por mes (planes mensuales). */
  amount: number;
  /** Monto por año con un plan anual (12 × amount), lo calcula ms-subscription. */
  annualAmount?: number | null;
  currency: string;
  active?: boolean;
}

/** Precio del add-on en el ciclo del plan (mensual o anual). */
export function addOnPrice(
  addOn: Pick<BackendAddOn, "amount" | "annualAmount">,
  isAnnual: boolean,
): number {
  return isAnnual ? (addOn.annualAmount ?? addOn.amount * 12) : addOn.amount;
}

export interface SubscriptionSummary {
  /** Add-ons elegidos, en el orden del catálogo, con su precio en el ciclo del plan. */
  addOns: { addOn: BackendAddOn; price: number }[];
  addOnsTotal: number;
  /** Plan + add-ons. */
  total: number;
}

/**
 * Resumen único del pedido: lo usan el paso Plan, el paso Pago y el panel
 * lateral, para que los montos salgan siempre del catálogo de ms-subscription.
 */
export function summarizeSubscription(
  planPrice: number,
  catalog: BackendAddOn[],
  selectedIds: string[],
  isAnnual: boolean,
): SubscriptionSummary {
  const addOns = catalog
    .filter((a) => selectedIds.includes(a.id))
    .map((addOn) => ({ addOn, price: addOnPrice(addOn, isAnnual) }));
  const addOnsTotal = addOns.reduce((sum, a) => sum + a.price, 0);
  return { addOns, addOnsTotal, total: planPrice + addOnsTotal };
}

/** Plan de ms-subscription (GET /subscription/plans). */
export interface BackendPlan {
  id: string;
  name: string;
  description?: string | null;
  price: number;
  durationInDays: number;
}

/** GET /subscription/subscriptions/me — null si el usuario no tiene suscripción. */
export interface SubscriptionMe {
  id: string;
  status: "ACTIVE" | "PENDING_PAYMENT" | "PENDING_RENEWAL" | "EXPIRED" | "CANCELED";
  gateway: "FLOW" | "MERCADOPAGO" | "MANUAL" | "SHOPIFY";
  autoRenewal: boolean | null;
  startDate: string | null;
  endDate: string | null;
  plan: { id: string; name: string; price: number; durationInDays: number };
  addOns: { code: string; name: string; amount: number }[];
  /** Migración a Flow ya hecha que espera su primer cobro mientras sigue el plan actual (FEAT-25). */
  scheduledFlow?: {
    id: string;
    firstChargeDate: string;
    plan: { id: string; name: string; price: number; durationInDays: number };
    addOns: { code: string; name: string; amount: number }[];
  } | null;
}

/** POST /subscription/subscriptions/flow/checkout */
export interface FlowCheckoutResponse {
  subscriptionId: string;
  status: string;
  redirectUrl: string;
  cardToken: string;
}

export interface OnboardingState {
  step: OnboardingStep;
  planId: string;
  planName: string;
  price: number;
  addOnIds: string[];
  userId: string | null;
  cardToken: string | null;
  /** The subscription created by this checkout, never an unrelated /me result. */
  checkoutSubscriptionId?: string | null;
  redirectUrl: string | null;
  subscription: SubscriptionMe | null;
  error: string | null;
  isLoading: boolean;
  /** Pantalla "Pasate a Flow" (FEAT-25): el checkout manda migrate y el éxito puede ser programado. */
  migrate?: boolean;
  /** Primer cobro de la migración programada (yyyy-MM-dd). */
  firstChargeDate?: string | null;
  /** Email corregido para Flow tras un INVALID_EMAIL; no cambia el email de la cuenta. */
  billingEmail?: string | null;
  /** El email que Flow rechazó por última vez; null = el de la cuenta. */
  rejectedEmail?: string | null;
}

/** Lo que sobrevive a la redirección a Flow (localStorage). */
export interface StoredOnboardingState {
  planId: string;
  planName: string;
  price: number;
  addOnIds: string[];
  userId: string;
  cardToken: string;
  /** Older saved checkouts may only contain the card token. */
  subscriptionId?: string;
  /** Página de Flow del mismo checkout: ofrece tarjeta y Yape recurrente (el widget, solo tarjeta). */
  redirectUrl?: string;
  /** Checkout de la migración a Flow (FEAT-25). */
  migrate?: true;
}

"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { toast } from "sonner";
import { registrationErrorMessage } from "@/lib/authErrors";
import { notifyAuthError } from "@/lib/authToast";
import { goToExternalPage } from "@/lib/browserNavigation";
import { isScheduledMigration } from "@/lib/flowMigration";
import {
  clearOnboardingState,
  getStoredOnboardingState,
  saveOnboardingState,
  validateStoredOnboardingState,
} from "@/lib/onboardingStorage";
import { toInternationalPhone } from "@/lib/phone";
import {
  apiErrorCode,
  confirmFlowCheckout,
  fetchMySubscription,
  loginAccount,
  registerAccount,
  startFlowCheckout,
} from "@/services/onboardingService";
import type {
  OnboardingState,
  OnboardingStep,
  StoredOnboardingState,
  SubscriptionMe,
} from "@/types/onboarding";

type OnboardingAction =
  | { type: "SET_LOADING"; isLoading: boolean }
  | { type: "SET_STEP"; step: OnboardingStep }
  | { type: "SET_PLAN"; planId: string; planName: string; price: number }
  | { type: "SET_ADD_ONS"; addOnIds: string[] }
  | { type: "SET_USER"; userId: string }
  | { type: "SET_CHECKOUT"; cardToken: string; redirectUrl: string; subscriptionId: string }
  | { type: "SET_SUBSCRIPTION"; subscription: SubscriptionMe }
  | { type: "SET_ERROR"; error: string }
  | { type: "SET_INLINE_ERROR"; error: string }
  | { type: "SET_BILLING_EMAIL"; billingEmail: string }
  | { type: "SET_INVALID_EMAIL"; rejectedEmail: string | null }
  | { type: "RESTORE"; state: Partial<OnboardingState> };

export interface RegisterData {
  name: string;
  surname: string;
  email: string;
  password: string;
  phone: string;
  identityDocument: string;
  address: string;
  district: string;
}

/**
 * Reintentos de /flow/confirm mientras Flow asienta la tarjeta (202): 10 a 3 s y el resto a 5 s,
 * unos 3 minutos en total. Flow puede tardar varios minutos en confirmar un pago real.
 */
export const CONFIRM_MAX_ATTEMPTS = 40;
const CONFIRM_FAST_ATTEMPTS = 10;
export const CONFIRM_SLOW_DELAY_MS = 5000;
/** Reintentos de /subscriptions/me esperando que el primer cobro quede aplicado. */
export const PAYMENT_MAX_ATTEMPTS = 10;
export const POLL_DELAY_MS = 3000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const HAS_PLAN = new Set(["ACTIVE", "PENDING_RENEWAL"]);

/**
 * Dónde registra el cliente su medio de pago: el widget embebido de Flow (solo tarjeta) o la
 * página de Flow (tarjeta o Yape recurrente). Las dos vuelven por /onboarding/callback.
 */
export type CardRegistrationVia = "widget" | "redirect";

export interface UseOnboardingFlowReturn {
  state: OnboardingState;
  setPlan: (plan: { id: string; name: string; price: number }) => void;
  selectAddOns: (ids: string[]) => void;
  register: (data: RegisterData) => Promise<void>;
  resumeSession: (userId: string) => void;
  initiateCardRegistration: (via?: CardRegistrationVia, billingEmail?: string) => Promise<void>;
  /** Flow rechazó el email: reintenta el checkout con el email que corrigió el cliente. */
  submitBillingEmail: (email: string) => Promise<void>;
  confirmPayment: () => Promise<void>;
  checkPaymentAgain: () => Promise<void>;
  /** «Volver a verificar»: reconsulta /flow/confirm si nunca se confirmó la tarjeta; si no, la activación. */
  verifyPayment: () => Promise<void>;
  /** «Usar otra tarjeta»: nuevo registro de tarjeta sobre la misma suscripción pendiente. */
  retryWithAnotherCard: () => Promise<void>;
  restoreFromStorage: (stored: StoredOnboardingState) => void;
  retry: () => void;
  goBack: () => void;
  setError: (error: string) => void;
}

function reducer(state: OnboardingState, action: OnboardingAction): OnboardingState {
  switch (action.type) {
    case "SET_LOADING":
      return {
        ...state,
        isLoading: action.isLoading,
        error: action.isLoading ? null : state.error,
      };
    case "SET_STEP":
      return { ...state, step: action.step, isLoading: false, error: null };
    case "SET_PLAN":
      return { ...state, planId: action.planId, planName: action.planName, price: action.price };
    case "SET_ADD_ONS":
      return { ...state, addOnIds: action.addOnIds };
    case "SET_USER":
      return { ...state, userId: action.userId };
    case "SET_CHECKOUT":
      return {
        ...state,
        cardToken: action.cardToken,
        redirectUrl: action.redirectUrl,
        checkoutSubscriptionId: action.subscriptionId,
      };
    case "SET_SUBSCRIPTION":
      return { ...state, subscription: action.subscription };
    case "SET_ERROR":
      return { ...state, step: "ERROR", isLoading: false, error: action.error };
    case "SET_INLINE_ERROR":
      return { ...state, isLoading: false, error: action.error };
    case "SET_BILLING_EMAIL":
      return { ...state, billingEmail: action.billingEmail };
    case "SET_INVALID_EMAIL":
      return {
        ...state,
        step: "INVALID_EMAIL",
        rejectedEmail: action.rejectedEmail,
        isLoading: false,
        error: null,
      };
    case "RESTORE":
      return { ...state, ...action.state };
    default:
      return state;
  }
}

/** Checkout guardado del mismo flujo: el de la migración (FEAT-25) y el del onboarding no se mezclan. */
function storedCheckoutFor(userId: string, migrate: boolean): StoredOnboardingState | null {
  const stored = getStoredOnboardingState(userId);
  return stored && (stored.migrate === true) === migrate ? stored : null;
}

/**
 * Flujo del onboarding (FEAT-11):
 * REGISTRATION → ADDONS → CARD_REDIRECT → CARD_WIDGET → CONFIRMING → DONE.
 *
 * La cuenta se crea primero en ms-auth; el acceso al sistema lo habilita recién
 * la suscripción ACTIVE (AuthGuard). ms-subscription orquesta el cobro con Flow.
 *
 * @param loginFn   AuthContext.login: carga la sesión (y la suscripción) en el contexto.
 * @param onActivated se llama cuando la suscripción queda ACTIVE, para refrescar el contexto.
 */
export function useOnboardingFlow(
  initial: {
    planId: string;
    planName: string;
    price: number;
    initialUserId?: string | null;
    /** Pantalla "Pasate a Flow" (FEAT-25): checkout con migrate y éxito programado. */
    migrate?: boolean;
  },
  loginFn: (tokens: { accessToken: string }) => Promise<unknown>,
  onActivated?: () => Promise<boolean> | Promise<void> | boolean | void,
): UseOnboardingFlowReturn {
  const initialState: OnboardingState = {
    step: initial.initialUserId ? "ADDONS" : "REGISTRATION",
    planId: initial.planId,
    planName: initial.planName,
    price: initial.price,
    addOnIds: [],
    userId: initial.initialUserId ?? null,
    cardToken: null,
    checkoutSubscriptionId: null,
    redirectUrl: null,
    subscription: null,
    error: null,
    isLoading: false,
    migrate: initial.migrate === true,
    firstChargeDate: null,
    billingEmail: null,
    rejectedEmail: null,
  };

  const [state, dispatch] = useReducer(reducer, initialState, (value) => {
    const stored = value.userId ? storedCheckoutFor(value.userId, value.migrate === true) : null;
    return stored
      ? {
          ...value,
          ...stored,
          checkoutSubscriptionId: stored.subscriptionId ?? null,
          step: "CARD_WIDGET" as const,
        }
      : value;
  });

  const mountedRef = useRef(true);
  const stateRef = useRef(state);
  const onActivatedRef = useRef(onActivated);
  const ownerRef = useRef(initial.initialUserId ?? null);
  const registrationRevisionRef = useRef(0);
  const paymentRevisionRef = useRef(0);
  const paymentInFlightRef = useRef<number | null>(null);
  const verifyExistingPaymentRef = useRef(false);
  /** Cómo eligió registrar el medio de pago, para reintentar igual tras corregir el email. */
  const lastViaRef = useRef<CardRegistrationVia>("widget");
  const existingSubscriptionIdRef = useRef<string | null>(null);
  const registeredAccountsRef = useRef(new Map<string, string>());
  const registrationInFlightRef = useRef(false);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  useEffect(() => {
    onActivatedRef.current = onActivated;
  }, [onActivated]);
  const invalidatePayment = useCallback(() => {
    paymentRevisionRef.current += 1;
    paymentInFlightRef.current = null;
  }, []);
  const isCurrentPayment = useCallback(
    (revision: number) => mountedRef.current && paymentRevisionRef.current === revision,
    [],
  );
  const beginPayment = useCallback(() => {
    if (!mountedRef.current || paymentInFlightRef.current !== null) return null;
    const revision = ++paymentRevisionRef.current;
    paymentInFlightRef.current = revision;
    return revision;
  }, []);
  const endPayment = useCallback((revision: number) => {
    if (paymentInFlightRef.current === revision) paymentInFlightRef.current = null;
  }, []);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const nextOwner = initial.initialUserId ?? null;
    const previousOwner = ownerRef.current;
    ownerRef.current = nextOwner;
    if (!previousOwner || previousOwner === nextOwner) return;
    registrationRevisionRef.current += 1;
    registrationInFlightRef.current = false;
    registeredAccountsRef.current.clear();
    invalidatePayment();
    verifyExistingPaymentRef.current = false;
    existingSubscriptionIdRef.current = null;
    clearOnboardingState(previousOwner);
    dispatch({
      type: "RESTORE",
      state: {
        step: nextOwner ? "ADDONS" : "REGISTRATION",
        userId: nextOwner,
        cardToken: null,
        checkoutSubscriptionId: null,
        redirectUrl: null,
        subscription: null,
        addOnIds: [],
        error: null,
        isLoading: false,
      },
    });
  }, [initial.initialUserId, invalidatePayment]);

  const setPlan = useCallback(
    (plan: { id: string; name: string; price: number }) => {
      if (stateRef.current.planId !== plan.id) {
        invalidatePayment();
        verifyExistingPaymentRef.current = false;
        existingSubscriptionIdRef.current = null;
        clearOnboardingState(stateRef.current.userId ?? undefined);
        dispatch({
          type: "RESTORE",
          state: {
            cardToken: null,
            checkoutSubscriptionId: null,
            redirectUrl: null,
            subscription: null,
            isLoading: false,
          },
        });
      }
      dispatch({ type: "SET_PLAN", planId: plan.id, planName: plan.name, price: plan.price });
    },
    [invalidatePayment],
  );

  const selectAddOns = useCallback(
    (ids: string[]) => {
      invalidatePayment();
      verifyExistingPaymentRef.current = false;
      existingSubscriptionIdRef.current = null;
      clearOnboardingState(stateRef.current.userId ?? undefined);
      dispatch({
        type: "RESTORE",
        state: {
          cardToken: null,
          checkoutSubscriptionId: null,
          redirectUrl: null,
          subscription: null,
        },
      });
      dispatch({ type: "SET_ADD_ONS", addOnIds: ids });
      dispatch({ type: "SET_STEP", step: "CARD_REDIRECT" });
    },
    [invalidatePayment],
  );

  const register = useCallback(
    async (data: RegisterData) => {
      if (!mountedRef.current || registrationInFlightRef.current) return;
      registrationInFlightRef.current = true;
      const revision = registrationRevisionRef.current;
      const isCurrent = () => mountedRef.current && registrationRevisionRef.current === revision;
      dispatch({ type: "SET_LOADING", isLoading: true });
      const email = data.email.trim().toLowerCase();

      try {
        let userId = registeredAccountsRef.current.get(email);
        if (!userId) {
          try {
            const res = await registerAccount({
              name: data.name.trim(),
              surname: data.surname.trim(),
              email,
              password: data.password,
              phoneNumber: toInternationalPhone(data.phone),
              identityDocument: data.identityDocument.trim(),
              address: data.address.trim(),
              district: data.district.trim(),
            });
            if (!isCurrent()) return;
            userId = res.userId;
            // Only remember successful account creation in this mounted flow.
            // Credentials and tokens remain outside this ref and browser storage.
            registeredAccountsRef.current.set(email, userId);
          } catch (err: unknown) {
            if (!isCurrent()) return;
            const message = registrationErrorMessage(err, email);
            notifyAuthError("No pudimos completar el registro", message);
            dispatch({ type: "SET_INLINE_ERROR", error: message });
            return;
          }
        }

        try {
          // Login establishes the refresh cookie on the auth service's domain.
          // A retry for an account created here only retries this session step.
          const { accessToken } = await loginAccount(email, data.password);
          if (!isCurrent()) return;
          const session = await loginFn({ accessToken });
          if (!isCurrent()) return;
          if (session == null) {
            throw new Error("No se pudo cargar la sesión de la cuenta creada.");
          }
          dispatch({ type: "SET_USER", userId });
          dispatch({ type: "SET_STEP", step: "ADDONS" });
        } catch {
          if (!isCurrent()) return;
          const message =
            "Tu cuenta fue creada, pero no pudimos iniciar la sesión. Reintenta o inicia sesión para continuar.";
          notifyAuthError("Tu cuenta ya fue creada", message);
          dispatch({ type: "SET_INLINE_ERROR", error: message });
        }
      } finally {
        if (registrationRevisionRef.current === revision) registrationInFlightRef.current = false;
      }
    },
    [loginFn],
  );

  const resumeSession = useCallback(
    (userId: string) => {
      if (state.step !== "REGISTRATION" || state.isLoading || state.userId) return;
      const stored = storedCheckoutFor(userId, state.migrate === true);
      dispatch({
        type: "RESTORE",
        state: stored
          ? {
              ...stored,
              checkoutSubscriptionId: stored.subscriptionId ?? null,
              step: "CARD_WIDGET",
              error: null,
            }
          : { step: "ADDONS", userId, error: null },
      });
    },
    [state.step, state.isLoading, state.userId, state.migrate],
  );

  /** An existing entitlement is not evidence that this checkout was paid. */
  const showExistingSubscription = useCallback((subscription: SubscriptionMe) => {
    verifyExistingPaymentRef.current = true;
    existingSubscriptionIdRef.current = subscription.id;
    clearOnboardingState(stateRef.current.userId ?? undefined);
    dispatch({ type: "SET_SUBSCRIPTION", subscription });
    dispatch({ type: "SET_STEP", step: "EXISTING_SUBSCRIPTION" });
  }, []);

  /**
   * Migración programada (FEAT-25): Flow ya tiene la suscripción y cobra por primera vez al vencer
   * lo ya pagado. No hay cobro que esperar; solo se recarga la sesión (y con ella el acceso).
   */
  const completeScheduledMigration = useCallback(
    async (revision: number, firstChargeDate: string, subscription: SubscriptionMe | null) => {
      clearOnboardingState(stateRef.current.userId ?? undefined);
      if (subscription) dispatch({ type: "SET_SUBSCRIPTION", subscription });
      dispatch({ type: "RESTORE", state: { firstChargeDate } });
      try {
        await onActivatedRef.current?.();
      } catch {
        // La migración ya quedó hecha: el banner se va en la próxima recarga de la sesión.
      }
      if (isCurrentPayment(revision)) dispatch({ type: "SET_STEP", step: "MIGRATION_SCHEDULED" });
    },
    [isCurrentPayment],
  );

  /** Only the same Flow checkout may complete a new payment. */
  const waitForActivation = useCallback(
    async (
      first: SubscriptionMe | null,
      revision: number,
      subscriptionId: string | null,
      existing = false,
    ): Promise<boolean> => {
      let current = first;
      let expectedId = subscriptionId;
      const planId = stateRef.current.planId;
      for (let attempt = 0; attempt <= PAYMENT_MAX_ATTEMPTS; attempt++) {
        if (!isCurrentPayment(revision)) return false;
        if (existing && !expectedId && current) {
          expectedId = current.id;
          existingSubscriptionIdRef.current = current.id;
        }
        const matches =
          current &&
          (existing
            ? current.id === expectedId
            : Boolean(expectedId) &&
              current.id === expectedId &&
              current.gateway === "FLOW" &&
              (!planId || current.plan.id === planId));
        if (current && matches && HAS_PLAN.has(current.status)) {
          if (existing || current.status === "PENDING_RENEWAL") {
            showExistingSubscription(current);
            return true;
          }
          dispatch({ type: "SET_SUBSCRIPTION", subscription: current });
          try {
            const refreshed = await onActivatedRef.current?.();
            if (refreshed === false) throw new Error("No se pudo actualizar la sesión.");
          } catch {
            if (isCurrentPayment(revision)) {
              const error =
                "Tu plan está activo, pero no pudimos actualizar tu sesión. Vuelve a verificar o inicia sesión nuevamente.";
              toast.error(error);
              dispatch({ type: "SET_ERROR", error });
            }
            return true;
          }
          if (isCurrentPayment(revision)) {
            clearOnboardingState(stateRef.current.userId ?? undefined);
            dispatch({ type: "SET_STEP", step: "DONE" });
          }
          return true;
        }
        if (attempt === PAYMENT_MAX_ATTEMPTS) break;
        await sleep(POLL_DELAY_MS);
        if (!isCurrentPayment(revision)) return false;
        current = await fetchMySubscription().catch(() => current);
      }
      if (current && current.id === expectedId && isCurrentPayment(revision))
        dispatch({ type: "SET_SUBSCRIPTION", subscription: current });
      return false;
    },
    [isCurrentPayment, showExistingSubscription],
  );

  const initiateCardRegistration = useCallback(
    async (via: CardRegistrationVia = "widget", billingEmail?: string) => {
      const revision = beginPayment();
      if (revision === null) return;
      lastViaRef.current = via;
      const snapshot = stateRef.current;
      const emailForFlow = billingEmail ?? snapshot.billingEmail ?? undefined;
      dispatch({ type: "SET_LOADING", isLoading: true });
      try {
        if (!snapshot.userId || !snapshot.planId) {
          dispatch({ type: "SET_ERROR", error: "Inicia sesión y elige un plan para continuar." });
          return;
        }
        if (verifyExistingPaymentRef.current) {
          dispatch({
            type: "SET_STEP",
            step:
              snapshot.subscription && HAS_PLAN.has(snapshot.subscription.status)
                ? "EXISTING_SUBSCRIPTION"
                : "PAYMENT_PENDING",
          });
          return;
        }
        if (snapshot.cardToken) {
          if (via === "redirect" && snapshot.redirectUrl) {
            goToExternalPage(snapshot.redirectUrl);
            return;
          }
          dispatch({ type: "SET_STEP", step: "CARD_WIDGET" });
          return;
        }
        const checkoutOptions = {
          ...(snapshot.migrate ? { migrate: true } : {}),
          ...(emailForFlow ? { billingEmail: emailForFlow } : {}),
        };
        const checkout =
          Object.keys(checkoutOptions).length > 0
            ? await startFlowCheckout(snapshot.planId, snapshot.addOnIds, checkoutOptions)
            : await startFlowCheckout(snapshot.planId, snapshot.addOnIds);
        if (!isCurrentPayment(revision)) return;
        if (
          !checkout.cardToken ||
          typeof checkout.cardToken !== "string" ||
          !checkout.subscriptionId ||
          typeof checkout.subscriptionId !== "string"
        ) {
          throw new Error("Checkout sin registro de tarjeta.");
        }
        saveOnboardingState({
          planId: snapshot.planId,
          planName: snapshot.planName,
          price: snapshot.price,
          addOnIds: snapshot.addOnIds,
          userId: snapshot.userId,
          cardToken: checkout.cardToken,
          subscriptionId: checkout.subscriptionId,
          ...(checkout.redirectUrl ? { redirectUrl: checkout.redirectUrl } : {}),
          ...(snapshot.migrate ? { migrate: true as const } : {}),
        });
        dispatch({
          type: "SET_CHECKOUT",
          cardToken: checkout.cardToken,
          redirectUrl: checkout.redirectUrl,
          subscriptionId: checkout.subscriptionId,
        });
        if (via === "redirect" && checkout.redirectUrl) {
          goToExternalPage(checkout.redirectUrl);
          return;
        }
        dispatch({ type: "SET_STEP", step: "CARD_WIDGET" });
      } catch (err: unknown) {
        if (!isCurrentPayment(revision)) return;
        const code = apiErrorCode(err);
        if (code === "INVALID_EMAIL") {
          // FIX-flow-email-invalido: el cliente corrige el email en el mismo paso y reintenta.
          dispatch({ type: "SET_INVALID_EMAIL", rejectedEmail: emailForFlow ?? null });
          return;
        }
        if (code === "ALREADY_SUBSCRIBED" || code === "PAYMENT_IN_PROGRESS") {
          verifyExistingPaymentRef.current = true;
          const subscription = await fetchMySubscription().catch(() => null);
          if (!isCurrentPayment(revision)) return;
          if (snapshot.migrate && subscription?.scheduledFlow) {
            await completeScheduledMigration(
              revision,
              subscription.scheduledFlow.firstChargeDate,
              subscription,
            );
            return;
          }
          existingSubscriptionIdRef.current = subscription?.id ?? null;
          if (subscription && HAS_PLAN.has(subscription.status)) {
            showExistingSubscription(subscription);
            return;
          }
          if (subscription?.status === "PENDING_PAYMENT") {
            dispatch({ type: "SET_SUBSCRIPTION", subscription });
            dispatch({ type: "SET_STEP", step: "PAYMENT_PENDING" });
            return;
          }
        }
        const message =
          code === "PAYMENT_IN_PROGRESS"
            ? "Ya hay un pago en proceso para tu cuenta. Espera unos minutos y vuelve a verificar."
            : code === "PLAN_NOT_AVAILABLE_IN_FLOW"
              ? "Este plan todavía no está disponible para pago online. Contacta a soporte."
              : "No pudimos iniciar el registro del medio de pago. Intenta nuevamente.";
        toast.error(message);
        dispatch({ type: "SET_ERROR", error: message });
      } finally {
        endPayment(revision);
      }
    },
    [
      beginPayment,
      endPayment,
      isCurrentPayment,
      showExistingSubscription,
      completeScheduledMigration,
    ],
  );

  const submitBillingEmail = useCallback(
    async (email: string) => {
      const billingEmail = email.trim().toLowerCase();
      dispatch({ type: "SET_BILLING_EMAIL", billingEmail });
      await initiateCardRegistration(lastViaRef.current, billingEmail);
    },
    [initiateCardRegistration],
  );

  /** Olvida el checkout en curso (token, suscripción local, pago pendiente) para empezar uno nuevo. */
  const resetCheckout = useCallback(() => {
    verifyExistingPaymentRef.current = false;
    existingSubscriptionIdRef.current = null;
    clearOnboardingState(stateRef.current.userId ?? undefined);
    const cleared = {
      cardToken: null,
      checkoutSubscriptionId: null,
      redirectUrl: null,
      subscription: null,
    };
    stateRef.current = { ...stateRef.current, ...cleared };
    dispatch({ type: "RESTORE", state: cleared });
  }, []);

  const confirmPayment = useCallback(async () => {
    const revision = beginPayment();
    if (revision === null) return;
    const token = stateRef.current.cardToken;
    let subscriptionId = stateRef.current.checkoutSubscriptionId ?? null;
    if (!token) {
      dispatch({
        type: "SET_ERROR",
        error: "No encontramos el registro de tu medio de pago. Vuelve a intentarlo.",
      });
      endPayment(revision);
      return;
    }
    dispatch({ type: "SET_STEP", step: "CONFIRMING" });
    dispatch({ type: "SET_LOADING", isLoading: true });

    let recheckedRejection = false;
    try {
      for (let attempt = 0; attempt < CONFIRM_MAX_ATTEMPTS; attempt++) {
        if (!isCurrentPayment(revision)) return;
        try {
          const result = await confirmFlowCheckout(token);
          if (!isCurrentPayment(revision)) return;
          if (!result.pending) {
            // A successful confirm is scoped to the authenticated user's card token.
            // It can bind legacy storage, but may never replace an already bound ID.
            const subscription = result.subscription;
            if (
              !subscription?.id ||
              subscription.gateway !== "FLOW" ||
              (subscriptionId && subscription.id !== subscriptionId) ||
              (stateRef.current.planId && subscription.plan.id !== stateRef.current.planId)
            ) {
              dispatch({
                type: "SET_ERROR",
                error:
                  "No pudimos vincular la confirmación a este pago. Vuelve a verificar o contacta a soporte.",
              });
              return;
            }
            subscriptionId = subscription.id;
            dispatch({ type: "RESTORE", state: { checkoutSubscriptionId: subscriptionId } });
            const snapshot = stateRef.current;
            if (snapshot.userId)
              saveOnboardingState({
                planId: snapshot.planId,
                planName: snapshot.planName,
                price: snapshot.price,
                addOnIds: snapshot.addOnIds,
                userId: snapshot.userId,
                cardToken: token,
                subscriptionId,
                ...(snapshot.migrate ? { migrate: true as const } : {}),
              });
            if (snapshot.migrate && isScheduledMigration(subscription) && subscription.startDate) {
              await completeScheduledMigration(revision, subscription.startDate, subscription);
              return;
            }
            if (!recheckedRejection && subscription.status === "PENDING_PAYMENT") {
              // Primer cobro sin aplicar: tras esperar, se reconsulta /flow/confirm una vez más
              // (responde CARD_PAYMENT_REJECTED si el banco rechazó la tarjeta).
              const activated = await waitForActivation(subscription, revision, subscriptionId);
              if (activated || !isCurrentPayment(revision)) return;
              recheckedRejection = true;
              continue;
            }
            const activated = recheckedRejection
              ? false
              : await waitForActivation(subscription, revision, subscriptionId);
            if (!activated && isCurrentPayment(revision))
              dispatch({ type: "SET_STEP", step: "PAYMENT_PENDING" });
            return;
          }
        } catch (err: unknown) {
          if (!isCurrentPayment(revision)) return;
          const code = apiErrorCode(err);
          if (code === "CARD_PAYMENT_REJECTED") {
            // Flow registró la tarjeta pero el banco rechazó el cobro: el backend liberó la
            // suscripción, así que «Usar otra tarjeta» abre un registro nuevo sobre la misma.
            resetCheckout();
            dispatch({ type: "SET_STEP", step: "CARD_REJECTED" });
            return;
          }
          if (
            code === "CARD_REJECTED" ||
            code === "SUBSCRIPTION_NOT_FOUND" ||
            code === "CHECKOUT_NOT_PENDING"
          ) {
            if (code !== "CARD_REJECTED") {
              // A successful first confirm can lose its response, then return 404 on retry.
              const subscription = await fetchMySubscription().catch(() => null);
              if (!isCurrentPayment(revision)) return;
              if (
                stateRef.current.migrate &&
                subscriptionId &&
                subscription?.scheduledFlow?.id === subscriptionId
              ) {
                await completeScheduledMigration(
                  revision,
                  subscription.scheduledFlow.firstChargeDate,
                  subscription,
                );
                return;
              }
              const matches =
                subscription &&
                subscriptionId &&
                subscription.id === subscriptionId &&
                subscription.gateway === "FLOW" &&
                (!stateRef.current.planId || subscription.plan.id === stateRef.current.planId);
              if (subscription && matches && HAS_PLAN.has(subscription.status)) {
                await waitForActivation(subscription, revision, subscriptionId);
                return;
              }
              if (matches && subscription?.status === "PENDING_PAYMENT") {
                dispatch({ type: "SET_SUBSCRIPTION", subscription });
                dispatch({ type: "SET_STEP", step: "PAYMENT_PENDING" });
                return;
              }
            }
            clearOnboardingState(stateRef.current.userId ?? undefined);
            dispatch({
              type: "RESTORE",
              state: { cardToken: null, checkoutSubscriptionId: null, redirectUrl: null },
            });
            const message =
              code === "CARD_REJECTED"
                ? "Flow no pudo registrar tu medio de pago. Prueba con otra tarjeta o con Yape."
                : "Este registro del medio de pago ya no es válido. Vuelve a intentarlo.";
            toast.error(message);
            dispatch({ type: "SET_ERROR", error: message });
            return;
          }
          // Otros errores (red, 5xx): se reintenta.
        }
        if (attempt < CONFIRM_MAX_ATTEMPTS - 1)
          await sleep(attempt < CONFIRM_FAST_ATTEMPTS ? POLL_DELAY_MS : CONFIRM_SLOW_DELAY_MS);
      }

      // Flow no respondió a tiempo, pero el pago puede confirmarse después: no es un error.
      if (isCurrentPayment(revision)) dispatch({ type: "SET_STEP", step: "PAYMENT_PENDING" });
    } finally {
      endPayment(revision);
    }
  }, [
    beginPayment,
    endPayment,
    isCurrentPayment,
    waitForActivation,
    completeScheduledMigration,
    resetCheckout,
  ]);

  /**
   * «Usar otra tarjeta» (tarjeta rechazada, o espera sin respuesta de Flow): descarta el checkout y
   * pide uno nuevo. El backend reutiliza la MISMA suscripción local y solo crea la de Flow cuando la
   * tarjeta nueva queda registrada, así que no hay segunda suscripción ni doble cobro. Si Flow
   * todavía está cobrando, el backend responde PAYMENT_IN_PROGRESS y se vuelve a «en proceso».
   */
  const retryWithAnotherCard = useCallback(async () => {
    invalidatePayment();
    resetCheckout();
    await initiateCardRegistration(lastViaRef.current);
  }, [invalidatePayment, resetCheckout, initiateCardRegistration]);

  /** Desde PAYMENT_PENDING: vuelve a consultar si el cobro ya se aplicó. */
  const checkPaymentAgain = useCallback(async () => {
    const revision = beginPayment();
    if (revision === null) return;
    dispatch({ type: "SET_LOADING", isLoading: true });
    try {
      const current = await fetchMySubscription().catch(() => null);
      if (!isCurrentPayment(revision)) return;
      const checkoutId = stateRef.current.checkoutSubscriptionId ?? null;
      if (
        stateRef.current.migrate &&
        current?.scheduledFlow &&
        (!checkoutId || current.scheduledFlow.id === checkoutId)
      ) {
        await completeScheduledMigration(revision, current.scheduledFlow.firstChargeDate, current);
        return;
      }
      const existing = verifyExistingPaymentRef.current || !checkoutId;
      const subscriptionId = existing ? existingSubscriptionIdRef.current : checkoutId;
      // Bind a recovered pending payment before polling, even if the first /me
      // lookup after a conflict was temporarily unavailable.
      if (existing && !subscriptionId && current) existingSubscriptionIdRef.current = current.id;
      const activated = await waitForActivation(
        current,
        revision,
        subscriptionId ?? (existing ? (current?.id ?? null) : null),
        existing,
      );
      if (!activated && isCurrentPayment(revision)) {
        dispatch({ type: "SET_STEP", step: "PAYMENT_PENDING" });
      }
    } finally {
      endPayment(revision);
    }
  }, [beginPayment, endPayment, isCurrentPayment, waitForActivation, completeScheduledMigration]);

  /**
   * «Volver a verificar» desde PAYMENT_PENDING. Si Flow nunca llegó a confirmar la tarjeta (no hay
   * suscripción del checkout), se vuelve a consultar /flow/confirm; si ya la confirmó, solo se
   * espera la activación.
   */
  const verifyPayment = useCallback(async () => {
    const current = stateRef.current;
    if (
      current.cardToken &&
      (!current.subscription || current.subscription.status === "PENDING_PAYMENT") &&
      !verifyExistingPaymentRef.current
    ) {
      await confirmPayment();
      return;
    }
    await checkPaymentAgain();
  }, [confirmPayment, checkPaymentAgain]);

  const restoreFromStorage = useCallback(
    (stored: StoredOnboardingState) => {
      const safe = validateStoredOnboardingState(stored);
      const owner = ownerRef.current ?? stateRef.current.userId;
      if (!safe || !owner || safe.userId !== owner) return;
      invalidatePayment();
      verifyExistingPaymentRef.current = false;
      existingSubscriptionIdRef.current = null;
      dispatch({
        type: "RESTORE",
        state: {
          ...safe,
          checkoutSubscriptionId: safe.subscriptionId ?? null,
          migrate: safe.migrate === true,
          step: "CARD_WIDGET",
          error: null,
          isLoading: false,
        },
      });
    },
    [invalidatePayment],
  );

  const retry = useCallback(() => {
    invalidatePayment();
    dispatch({
      type: "SET_STEP",
      step:
        stateRef.current.subscription &&
        HAS_PLAN.has(stateRef.current.subscription.status) &&
        (verifyExistingPaymentRef.current ||
          stateRef.current.subscription.status === "PENDING_RENEWAL")
          ? "EXISTING_SUBSCRIPTION"
          : verifyExistingPaymentRef.current ||
              (stateRef.current.subscription &&
                (HAS_PLAN.has(stateRef.current.subscription.status) ||
                  stateRef.current.subscription.status === "PENDING_PAYMENT"))
            ? "PAYMENT_PENDING"
            : stateRef.current.cardToken
              ? "CARD_WIDGET"
              : "CARD_REDIRECT",
    });
  }, [invalidatePayment]);
  const goBack = useCallback(() => {
    invalidatePayment();
    verifyExistingPaymentRef.current = false;
    existingSubscriptionIdRef.current = null;
    clearOnboardingState(stateRef.current.userId ?? undefined);
    dispatch({
      type: "RESTORE",
      state: {
        cardToken: null,
        checkoutSubscriptionId: null,
        redirectUrl: null,
        subscription: null,
      },
    });
    dispatch({ type: "SET_STEP", step: "ADDONS" });
  }, [invalidatePayment]);
  const setError = useCallback(
    (error: string) => {
      invalidatePayment();
      dispatch({ type: "SET_ERROR", error });
    },
    [invalidatePayment],
  );

  return {
    state,
    setPlan,
    selectAddOns,
    register,
    resumeSession,
    initiateCardRegistration,
    submitBillingEmail,
    confirmPayment,
    checkPaymentAgain,
    verifyPayment,
    retryWithAnotherCard,
    restoreFromStorage,
    retry,
    goBack,
    setError,
  };
}

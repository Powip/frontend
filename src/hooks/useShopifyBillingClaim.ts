"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { clearLinkCode, linkErrorMessage } from "@/lib/shopifyLinkCode";
import { claimShopifyBilling } from "@/services/shopifyService";

export type ShopifyClaimState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "not_required" }
  | { kind: "needs_plan"; pricingUrl: string | null }
  | { kind: "activated" }
  | { kind: "error"; message: string; expired: boolean };

// Texto a revisar (Octa)
const GENERIC_MESSAGE = "No pudimos revisar tu plan de Shopify. Inténtalo de nuevo.";
// Texto a revisar (Octa)
const SESSION_MESSAGE = "No pudimos actualizar tu sesión. Recarga la página.";

const IDLE: ShopifyClaimState = { kind: "idle" };
const CHECKING: ShopifyClaimState = { kind: "checking" };
const NOT_REQUIRED: ShopifyClaimState = { kind: "not_required" };
const ACTIVATED: ShopifyClaimState = { kind: "activated" };
// Lo que `linkErrorMessage` devuelve cuando no tiene un texto mejor; aquí se cambia por el de este aviso.
const LINK_FALLBACK_MESSAGE = linkErrorMessage(null);

function forgetCode() {
  try {
    clearLinkCode(window.sessionStorage);
  } catch {
    // Sin almacenamiento no hay nada que borrar.
  }
}

function errorState(error: unknown): ShopifyClaimState {
  const status = (error as { response?: { status?: unknown } } | null)?.response?.status;
  if (status === 410) {
    forgetCode();
    return { kind: "error", message: linkErrorMessage(error), expired: true };
  }
  if (status === 409 || status === 503) {
    const message = linkErrorMessage(error);
    return { kind: "error", message: message === LINK_FALLBACK_MESSAGE ? GENERIC_MESSAGE : message, expired: false };
  }
  return { kind: "error", message: GENERIC_MESSAGE, expired: false };
}

interface Options {
  /** Código con el que la app de Shopify abrió el alta. No se muestra ni se guarda en el estado que se devuelve. */
  code: string | null;
  enabled: boolean;
  /** Se llama cuando el plan quedó asociado a la cuenta: refresca la sesión. `false` cuenta como fallo. */
  onActivated: () => Promise<unknown>;
}

/**
 * Pide que el plan que la tienda de Shopify contrató quede asociado a la cuenta que inició sesión, antes
 * de crear la empresa. Sin código o deshabilitado no hace nada (`idle`).
 *
 * Cada código se pide una sola vez por vez: si el efecto se repite (StrictMode, o quien lo usa lo
 * deshabilita y lo vuelve a habilitar) se sigue la consulta que ya va en camino, y un plan ya activado no se
 * vuelve a pedir ni a renovar la sesión. `retry` solo actúa desde un error o desde `needs_plan` (quien
 * eligió el plan en Shopify vuelve a pedir que se revise). Con `needs_plan` también se revisa de nuevo
 * solo cuando la pestaña vuelve a estar visible, sin mandar otra consulta si ya hay una en camino.
 */
export function useShopifyBillingClaim({ code, enabled, onActivated }: Options): {
  state: ShopifyClaimState;
  retry: () => void;
} {
  const [attempt, setAttempt] = useState(0);
  // Resultado de una consulta; solo vale para el código y el intento con los que se pidió.
  const [settled, setSettled] = useState<{ code: string; attempt: number; state: ShopifyClaimState } | null>(null);
  const onActivatedRef = useRef(onActivated);
  // Consulta en camino y para qué código e intento se pidió. Se suelta al terminar.
  const inFlightRef = useRef<{ key: string; promise: Promise<ShopifyClaimState> } | null>(null);
  // Código cuyo plan ya quedó activado y con la sesión renovada.
  const activatedCodeRef = useRef<string | null>(null);
  const kindRef = useRef<ShopifyClaimState["kind"]>("idle");
  const active = enabled && !!code;

  useEffect(() => {
    onActivatedRef.current = onActivated;
  });

  useEffect(() => {
    if (!active || !code) return;
    if (activatedCodeRef.current === code) {
      setSettled({ code, attempt, state: ACTIVATED });
      return;
    }
    setSettled(null);

    const key = `${code}|${attempt}`;
    if (inFlightRef.current?.key !== key) {
      const run = async (): Promise<ShopifyClaimState> => {
        let claim: Awaited<ReturnType<typeof claimShopifyBilling>>;
        try {
          claim = await claimShopifyBilling(code);
        } catch (error) {
          // Un 404 es que el servicio todavía no tiene el reclamo: el alta sigue como siempre.
          const status = (error as { response?: { status?: unknown } } | null)?.response?.status;
          return status === 404 ? NOT_REQUIRED : errorState(error);
        }
        // Una respuesta sin cuerpo no trae nada que cobrar: el alta sigue como siempre.
        if (!claim?.required) return NOT_REQUIRED;
        if (!claim.active) return { kind: "needs_plan", pricingUrl: claim.pricingUrl ?? null };
        let refreshed: unknown;
        try {
          refreshed = await onActivatedRef.current();
        } catch {
          refreshed = false;
        }
        if (refreshed === false) return { kind: "error", message: SESSION_MESSAGE, expired: false };
        activatedCodeRef.current = code;
        return ACTIVATED;
      };
      const promise = run().finally(() => {
        if (inFlightRef.current?.key === key) inFlightRef.current = null;
      });
      inFlightRef.current = { key, promise };
    }

    // Quien deshabilita el hook a medias no cancela la consulta: el plan ya se está asociando y la sesión
    // tiene que renovarse igual. Solo se descarta el resultado de un efecto que ya no está.
    let cancelled = false;
    void inFlightRef.current.promise.then((state) => {
      if (!cancelled) setSettled({ code, attempt, state });
    });
    return () => {
      cancelled = true;
    };
  }, [active, code, attempt]);

  // Derivado al renderizar, así la primera pantalla ya dice «revisando» y no pasa por un cuadro vacío.
  const state = !active
    ? IDLE
    : settled && settled.code === code && settled.attempt === attempt
      ? settled.state
      : CHECKING;

  useEffect(() => {
    kindRef.current = state.kind;
  });
  // Un reintento mientras revisa cancelaría la consulta que va en camino para mandar otra igual.
  const retry = useCallback(() => {
    if (kindRef.current !== "error" && kindRef.current !== "needs_plan") return;
    // El estado se actualiza al renderizar; hasta entonces un segundo aviso seguiría viendo el anterior.
    kindRef.current = "checking";
    setAttempt((n) => n + 1);
  }, []);

  // Quien eligió el plan en Shopify vuelve a esta pestaña: se revisa de nuevo sin que toque nada.
  useEffect(() => {
    if (!active) return;
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible" && kindRef.current === "needs_plan") retry();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [active, retry]);

  return { state, retry };
}

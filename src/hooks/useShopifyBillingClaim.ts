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
 */
export function useShopifyBillingClaim({ code, enabled, onActivated }: Options): {
  state: ShopifyClaimState;
  retry: () => void;
} {
  const [attempt, setAttempt] = useState(0);
  // Resultado de una consulta; solo vale para el código y el intento con los que se pidió.
  const [settled, setSettled] = useState<{ code: string; attempt: number; state: ShopifyClaimState } | null>(null);
  const onActivatedRef = useRef(onActivated);
  const active = enabled && !!code;

  useEffect(() => {
    onActivatedRef.current = onActivated;
  });

  useEffect(() => {
    setSettled(null);
    if (!active || !code) return;
    let cancelled = false;

    const run = async () => {
      let claim: Awaited<ReturnType<typeof claimShopifyBilling>>;
      try {
        claim = await claimShopifyBilling(code);
      } catch (error) {
        // Un 404 es que el servicio todavía no tiene el reclamo: el alta sigue como siempre.
        const status = (error as { response?: { status?: unknown } } | null)?.response?.status;
        if (!cancelled) setSettled({ code, attempt, state: status === 404 ? { kind: "not_required" } : errorState(error) });
        return;
      }
      if (cancelled) return;
      if (!claim.required) {
        setSettled({ code, attempt, state: { kind: "not_required" } });
      } else if (!claim.active) {
        setSettled({ code, attempt, state: { kind: "needs_plan", pricingUrl: claim.pricingUrl ?? null } });
      } else {
        let refreshed: unknown;
        try {
          refreshed = await onActivatedRef.current();
        } catch {
          refreshed = false;
        }
        if (cancelled) return;
        setSettled({
          code,
          attempt,
          state: refreshed === false ? { kind: "error", message: SESSION_MESSAGE, expired: false } : { kind: "activated" },
        });
      }
    };
    void run();

    return () => {
      cancelled = true;
    };
  }, [active, code, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  // Derivado al renderizar, así la primera pantalla ya dice «revisando» y no pasa por un cuadro vacío.
  const state = !active
    ? IDLE
    : settled && settled.code === code && settled.attempt === attempt
      ? settled.state
      : CHECKING;
  return { state, retry };
}

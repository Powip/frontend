"use client";

import { useEffect, useRef, useState } from "react";
import { getMerchantMercadoPagoAvailability } from "@/services/merchantMercadoPagoService";

export type MerchantMercadoPagoAvailability = "loading" | "available" | "unavailable";

/**
 * Ventas decides which companies see Mercado Pago (rollout list). Any error,
 * missing session or old backend counts as unavailable, so the option stays hidden.
 */
export function useMerchantMercadoPagoAvailability(
  token: string | undefined,
  companyId: string | undefined,
): MerchantMercadoPagoAvailability {
  const [state, setState] = useState<{ key: string; value: MerchantMercadoPagoAvailability }>({
    key: "",
    value: "loading",
  });
  // Keyed by company: a refreshed session token must not hide or remount the page.
  const key = token && companyId ? companyId : "";
  const tokenRef = useRef(token);
  tokenRef.current = token;

  useEffect(() => {
    const current = tokenRef.current;
    if (!current || !key) return;
    const controller = new AbortController();
    getMerchantMercadoPagoAvailability(current, controller.signal)
      .then((available) => {
        if (!controller.signal.aborted)
          setState({ key, value: available ? "available" : "unavailable" });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ key, value: "unavailable" });
      });
    return () => controller.abort();
  }, [key]);

  if (!key) return "unavailable";
  return state.key === key ? state.value : "loading";
}

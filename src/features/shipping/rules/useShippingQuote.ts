"use client";

import { useEffect, useState } from "react";
import { quoteShipping, shippingErrorMessage } from "../shippingService";
import type { ShippingQuote, ShippingQuoteInput } from "../types";
import { isShippingQuote } from "./saleShipping";

/** Espera antes de cotizar mientras se completa el formulario (ms). */
export const SALE_QUOTE_DEBOUNCE_MS = 400;

interface State {
  key: string | null;
  quote: ShippingQuote | null;
  error: string | null;
}

/**
 * FEAT-39 T3b — cotiza el envío de la venta con `POST shipping-rules/company/:id/quote` (sin borrador). Con `input` null no
 * cotiza. `fresh` dice si la cotización corresponde a los datos de ahora (si no, es la de antes de cambiarlos).
 */
export function useShippingQuote(companyId: string | undefined, input: ShippingQuoteInput | null) {
  const key = companyId && input ? JSON.stringify([companyId, input]) : null;
  const [state, setState] = useState<State>({ key: null, quote: null, error: null });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!key || !companyId || !input) {
      setState({ key: null, quote: null, error: null });
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      quoteShipping(companyId, input, controller.signal)
        .then((quote) => {
          if (controller.signal.aborted) return;
          if (!isShippingQuote(quote)) throw new Error("Respuesta inesperada");
          setState({ key, quote, error: null });
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          setState({ key, quote: null, error: shippingErrorMessage(err, "No se pudo calcular el envío") });
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, SALE_QUOTE_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // `key` resume companyId e input (el objeto cambia en cada render de la página).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const fresh = !!key && state.key === key;
  return { quote: fresh ? state.quote : null, error: fresh ? state.error : null, loading, fresh: fresh && !!state.quote };
}

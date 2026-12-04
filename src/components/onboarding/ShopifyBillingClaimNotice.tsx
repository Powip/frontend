"use client";

import { useRouter } from "next/navigation";
import type { ShopifyClaimState } from "@/hooks/useShopifyBillingClaim";

// Texto a revisar (Octa)
const CHECKING_TEXT = "Revisando tu plan de Shopify…";
// Texto a revisar (Octa)
const NEEDS_PLAN_TEXT =
  "Tu tienda todavía no tiene un plan de Powip. Elígelo en Shopify (tiene 14 días de prueba gratis) y vuelve a esta página.";
// Texto a revisar (Octa)
const CHOOSE_PLAN_LABEL = "Elegir plan en Shopify";
// Texto a revisar (Octa)
const ACTIVATED_TEXT = "Listo: tu plan está activo. Ahora crea tu empresa en Powip para vincular la tienda.";
// Texto a revisar (Octa)
const RECHECK_LABEL = "Ya lo elegí: revisar de nuevo";
// Texto a revisar (Octa)
const CREATE_COMPANY_LABEL = "Crear mi empresa";
// Texto a revisar (Octa)
const RETRY_LABEL = "Reintentar";

const PRIMARY_BUTTON_CLASS = "inline-block rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-white";
const SECONDARY_BUTTON_CLASS =
  "inline-block rounded-xl border border-gray-300 px-5 py-3 text-sm font-semibold text-gray-700";

/**
 * Aviso del plan de Shopify durante el alta. Con `idle` y `not_required` no muestra nada: quien lo usa
 * deja el alta como siempre.
 */
export default function ShopifyBillingClaimNotice({
  state,
  onRetry,
}: {
  state: ShopifyClaimState;
  onRetry: () => void;
}) {
  const router = useRouter();

  switch (state.kind) {
    case "checking":
      return (
        <p role="status" className="text-center text-sm text-gray-600">
          {CHECKING_TEXT}
        </p>
      );
    case "needs_plan":
      return (
        <section className="space-y-4 text-center">
          <p className="text-sm text-gray-700">{NEEDS_PLAN_TEXT}</p>
          {state.pricingUrl && (
            <a href={state.pricingUrl} target="_blank" rel="noopener noreferrer" className={PRIMARY_BUTTON_CLASS}>
              {CHOOSE_PLAN_LABEL}
            </a>
          )}
          {/* Al volver de Shopify la página no se entera sola: quien ya eligió el plan pide revisar de nuevo. */}
          <div>
            <button type="button" onClick={onRetry} className={SECONDARY_BUTTON_CLASS}>
              {RECHECK_LABEL}
            </button>
          </div>
        </section>
      );
    case "activated":
      return (
        <section className="space-y-4 text-center">
          <p className="text-sm text-gray-700">{ACTIVATED_TEXT}</p>
          <button type="button" onClick={() => router.push("/new-company")} className={PRIMARY_BUTTON_CLASS}>
            {CREATE_COMPANY_LABEL}
          </button>
        </section>
      );
    case "error":
      return (
        <section className="space-y-4 text-center">
          <p role="alert" className="text-sm text-red-700">
            {state.message}
          </p>
          <button type="button" onClick={onRetry} className={PRIMARY_BUTTON_CLASS}>
            {RETRY_LABEL}
          </button>
        </section>
      );
    default:
      return null;
  }
}

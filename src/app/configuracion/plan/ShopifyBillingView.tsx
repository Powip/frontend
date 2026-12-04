import { HeaderConfig } from "@/components/header/HeaderConfig";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatLimaDate } from "@/lib/flowMigration";
import type { PlanBilling } from "@/types/planBilling";

// Texto a revisar (Octa)
const SHOPIFY_LABEL = "Lo cobra Shopify";
// Texto a revisar (Octa)
const trialText = (date: string) => `Prueba gratis hasta el ${date}.`;
// Texto a revisar (Octa)
const nextChargeText = (date: string, amount: string) =>
  `Próximo cobro: ${date} · ${amount}, en tu factura de Shopify.`;
// Texto a revisar (Octa)
const endsText = (date: string) => `Tu plan termina el ${date}.`;
// Texto a revisar (Octa)
const pendingPlanText = (date: string, name: string, amount: string) => `El ${date} pasas a ${name} (${amount}).`;
// Texto a revisar (Octa)
const includesText = (names: string[]) => `Incluye: ${names.join(", ")}`;
// Texto a revisar (Octa)
const CHANGE_PLAN_LABEL = "Cambiar plan en Shopify";
// Texto a revisar (Octa)
const CHANGE_PLAN_FALLBACK = "Cambia tu plan desde la app de Powip en Shopify.";

/** Los montos de Shopify van en USD. */
const usd = (amount: number | null | undefined) => (amount == null ? "—" : `US$ ${amount.toFixed(2)}`);

const day = (iso: string | null | undefined) => (iso ? formatLimaDate(iso.slice(0, 10)) : "—");

/**
 * "Plan y facturación" de una cuenta cuyo plan cobra Shopify: solo se muestra. Los cambios se hacen en Shopify, así
 * que no hay botones de cambio ni de cobro propio.
 */
export default function ShopifyBillingView({ billing }: { billing: PlanBilling }) {
  const { plan, shopify, pendingPlan, payments } = billing;
  const canceling = billing.mode === "SHOPIFY_CANCELING";
  const price = shopify?.priceUsd ?? plan?.price ?? null;
  const includedNames = billing.addOns.map((a) => a.name);

  return (
    <main className="flex-1 space-y-8 p-8">
      <HeaderConfig title="Plan y facturación" description="Tu plan, add-ons y cobros" />

      <Card className="max-w-2xl">
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{SHOPIFY_LABEL}</p>
          <CardTitle className="mt-1 text-2xl">{plan ? `Plan ${plan.name}` : "Sin plan vigente"}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {plan && (
            <p className="text-base">
              <strong>{usd(price)}</strong>{" "}
              <span className="text-muted-foreground">/ {plan.durationInDays >= 365 ? "año" : "mes"}</span>
            </p>
          )}

          {canceling ? (
            <p>{endsText(day(billing.paidUntil ?? billing.nextChargeDate))}</p>
          ) : shopify?.inTrial ? (
            <p>{trialText(day(billing.nextChargeDate ?? billing.paidUntil))}</p>
          ) : (
            <p>{nextChargeText(day(billing.nextChargeDate ?? billing.paidUntil), usd(billing.nextChargeTotal))}</p>
          )}

          {pendingPlan && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
              {pendingPlanText(day(pendingPlan.startsOn), pendingPlan.name, usd(pendingPlan.price))}
            </p>
          )}

          {includedNames.length > 0 && <p className="text-muted-foreground">{includesText(includedNames)}</p>}

          <div className="border-t pt-3">
            {shopify?.pricingUrl ? (
              <Button asChild variant="outline">
                <a href={shopify.pricingUrl} target="_blank" rel="noopener noreferrer">
                  {CHANGE_PLAN_LABEL}
                </a>
              </Button>
            ) : (
              <p className="text-muted-foreground">{CHANGE_PLAN_FALLBACK}</p>
            )}
          </div>

          {payments.length > 0 && (
            <div className="space-y-2 pt-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Historial de pagos</p>
              <ul className="divide-y text-sm">
                {payments.map((p, index) => (
                  // La lista no cambia al renderizar y puede traer dos cobros iguales: el índice evita la clave repetida.
                  <li key={`${p.date}-${p.amount}-${p.status}-${index}`} className="flex justify-between py-2">
                    <span>{day(p.date)}</span>
                    <span>{usd(p.amount)}</span>
                    <span className={p.status === "PAID" ? "text-teal-700 dark:text-teal-400" : "text-red-600 dark:text-red-400"}>
                      {p.status === "PAID" ? "Pagado" : "Rechazado"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

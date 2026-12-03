"use client";

import { Button } from "@/components/ui/button";
import type { ShippingQuote } from "../types";

interface Props {
  /** Hay datos para cotizar (destino, tienda, entrega con envío). */
  enabled: boolean;
  /** Venta guardada sin «Recalcular»: se muestra la regla guardada. */
  editing: boolean;
  /** Hay datos para cotizar (para ofrecer «Recalcular»). */
  canRecalculate: boolean;
  /** «No envío» sin monto escrito: se avisa aunque el vendedor haya tocado el campo. */
  blocked: boolean;
  savedRule: string | null;
  manual: boolean;
  loading: boolean;
  error: string | null;
  quote: ShippingQuote | null;
  estimate: NonNullable<ShippingQuote["estimate"]> | null;
  /** Lo que está en el campo (para el margen cuando el monto es manual). */
  charged: number;
  moneyPrefix: string;
  onBackToQuote: () => void;
  onRecalculate: () => void;
}

const money = (prefix: string, value: number) => `${prefix} ${value.toFixed(2)}`;

/**
 * FEAT-39 T3b (spec §6.4) — debajo de «Envío cobrado al cliente»: qué regla lo calculó, «por coordinar» o «no envío», el
 * costo estimado y el margen (solo si ms-courier los manda: permiso de tarifas o Finanzas), y volver al calculado.
 */
export default function SaleShippingHint(props: Props) {
  const { enabled, editing, savedRule, manual, loading, error, quote, estimate, charged, moneyPrefix } = props;

  if (editing)
    return savedRule || props.canRecalculate ? (
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {savedRule && <span>Regla guardada: {savedRule}</span>}
        {props.canRecalculate && (
          <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={props.onRecalculate}>
            Recalcular con la regla de envío
          </Button>
        )}
      </div>
    ) : null;

  if (!enabled) return null;

  return (
    <div className="space-y-0.5 text-xs" aria-live="polite">
      {loading && !manual && <p className="text-muted-foreground">Calculando el envío…</p>}
      {!loading && error && !manual && (
        <p className="text-amber-700 dark:text-amber-400">{error}: escribe el monto a mano.</p>
      )}
      {quote && !manual && quote.status === "OK" && <p className="text-muted-foreground">Regla: {quote.rule.label}</p>}
      {quote && !manual && quote.status === "POR_COORDINAR" && (
        <p className="text-muted-foreground">{quote.rule.label}. Si ya lo acordaste, escribe el monto.</p>
      )}
      {quote && (!manual || props.blocked) && quote.status === "NO_ENVIO" && (
        <p role="alert" className="text-destructive">
          {quote.rule.label}. Elige otro courier o escribe el monto a mano.
        </p>
      )}
      {manual && (
        <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
          <span>Monto manual</span>
          {quote && (
            <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={props.onBackToQuote}>
              Volver al calculado ({quote.charged != null && quote.status === "OK" ? money(moneyPrefix, quote.charged) : quote.rule.label})
            </Button>
          )}
        </div>
      )}
      {quote && estimate?.cost != null && (
        <p className="text-muted-foreground">
          Costo estimado del courier: {money(moneyPrefix, estimate.cost)} · Margen: {money(moneyPrefix, charged - estimate.cost)}
        </p>
      )}
    </div>
  );
}

"use client";

import { AlertTriangle, Braces } from "lucide-react";
import { HAND_PRICE_WARNING, VARIABLES_HELP, hasHandPrice } from "./ContentLib";

/**
 * CRM v19 (cap. 37): ayuda de variables y aviso no bloqueante si el texto tiene un monto
 * «S/ número» escrito a mano. No impide guardar.
 */
export default function VariablesHint({
  text,
  showHelp = true,
  testId = "variables-hint",
}: {
  text: string | null | undefined;
  showHelp?: boolean;
  testId?: string;
}) {
  const handPrice = hasHandPrice(text);
  if (!showHelp && !handPrice) return null;
  return (
    <div className="space-y-1" data-testid={testId}>
      {showHelp && (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Braces className="mt-0.5 h-3 w-3 shrink-0" aria-hidden /> {VARIABLES_HELP}
        </p>
      )}
      {handPrice && (
        <p
          role="status"
          data-testid={`${testId}-hand-price`}
          className="flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-800"
        >
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden /> {HAND_PRICE_WARNING}
        </p>
      )}
    </div>
  );
}

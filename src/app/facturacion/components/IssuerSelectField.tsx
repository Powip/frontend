"use client";

import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { IssuerSelection } from "@/features/sunat/sunat-profile/hooks/use-issuer-selection";
import { ISSUER_BLOCK_MESSAGES } from "@/features/sunat/sunat-profile/utils/issuers";

interface IssuerSelectFieldProps {
  selection: IssuerSelection;
  /** Extra line under the select, e.g. the next document number. */
  hint?: React.ReactNode;
  disabled?: boolean;
  /** Why a locked RUC can't change. Default: it was chosen in the order. */
  lockedHint?: string;
}

/**
 * "Emisor (RUC)" field of the emission modals. Multi-RUC companies pick the
 * RUC; single-RUC companies just see which RUC will be used. When the order
 * already chose its RUC («Facturar con») or an anticipo ties it, the RUC is
 * shown and can't change.
 */
export function IssuerSelectField({
  selection,
  hint,
  disabled,
  lockedHint: lockedHintText = "Elegido en «Facturar con» del pedido.",
}: IssuerSelectFieldProps) {
  const { issuers, selected, selectIssuer, blockReason, isMultiRuc, locked } = selection;

  if (issuers.length === 0 && blockReason === null) {
    return null;
  }

  const lockedHint = locked && isMultiRuc && selected ? lockedHintText : null;

  return (
    <div className="grid gap-2">
      <Label htmlFor="issuer-select">Emisor (RUC)</Label>

      {isMultiRuc && !locked ? (
        <Select value={selected?.id ?? ""} onValueChange={selectIssuer} disabled={disabled}>
          <SelectTrigger id="issuer-select" aria-label="Emisor (RUC)">
            <SelectValue placeholder="Selecciona el RUC emisor" />
          </SelectTrigger>

          <SelectContent>
            {issuers.map((issuer) => (
              <SelectItem key={issuer.id} value={issuer.id}>
                {issuer.razonSocial} · RUC {issuer.ruc}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        selected && (
          <p className="text-sm font-medium">
            {selected.razonSocial} · RUC {selected.ruc}
          </p>
        )
      )}

      {blockReason ? (
        <p role="alert" className="text-xs font-medium text-red-600">
          {ISSUER_BLOCK_MESSAGES[blockReason]}
        </p>
      ) : (
        (lockedHint || hint) && (
          <p className="text-xs text-muted-foreground">
            {lockedHint}
            {lockedHint && hint ? " " : null}
            {hint}
          </p>
        )
      )}
    </div>
  );
}

"use client";

import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSunatProfiles } from "@/features/sunat/sunat-profile/hooks/use-sunat-profiles";
import {
  getActiveIssuers,
  getDefaultIssuer,
} from "@/features/sunat/sunat-profile/utils/issuers";

interface BillingIssuerFieldProps {
  /** RUC emisor chosen for the order; `null` means the default RUC. */
  value: string | null;
  onChange: (profileId: string | null) => void;
  disabled?: boolean;
}

/**
 * «Facturar con» of Registrar venta: which RUC emisor invoices the order.
 * Only shown when the company has 2 or more active RUCs. Picking the
 * default RUC stores `null`, the same as orders created before this field.
 */
export function BillingIssuerField({ value, onChange, disabled }: BillingIssuerFieldProps) {
  const { data: profiles = [] } = useSunatProfiles();
  const issuers = getActiveIssuers(profiles);

  if (issuers.length < 2) {
    return null;
  }

  const defaultIssuer = getDefaultIssuer(profiles);
  // An order may keep a RUC that was deactivated later: still show it.
  const current = value ? profiles.find((profile) => profile.id === value) : undefined;
  const options = current && !issuers.includes(current) ? [...issuers, current] : issuers;
  const selectedId = current?.id ?? defaultIssuer?.id ?? "";

  return (
    <div className="space-y-1">
      <Label htmlFor="billing-issuer-select">Facturar con</Label>
      <Select
        disabled={disabled}
        value={selectedId}
        onValueChange={(id) => onChange(id === defaultIssuer?.id ? null : id)}
      >
        <SelectTrigger id="billing-issuer-select" aria-label="Facturar con">
          <SelectValue placeholder="Seleccionar RUC emisor" />
        </SelectTrigger>
        <SelectContent>
          {options.map((issuer) => (
            <SelectItem key={issuer.id} value={issuer.id}>
              {issuer.razonSocial} · RUC {issuer.ruc}
              {issuer.id === defaultIssuer?.id ? " (predeterminado)" : ""}
              {issuer.isActive === false ? " (inactivo)" : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">
        El comprobante de esta venta se emitirá con este RUC.
      </p>
    </div>
  );
}

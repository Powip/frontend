"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { emptyPickupContact, type PickupContactForm } from "./pickupContact";

interface Props {
  value: PickupContactForm | null;
  onChange: (value: PickupContactForm | null) => void;
  disabled?: boolean;
  /** Con Shalom hay que aclarar que la guía sigue saliendo a nombre del titular. */
  shalom: boolean;
}

export function PickupContactField({ value, onChange, disabled, shalom }: Props) {
  const set = (patch: Partial<PickupContactForm>) => onChange({ ...(value ?? emptyPickupContact), ...patch });
  return (
    <div className="md:col-span-2 space-y-3" data-testid="persona-que-recoge">
      <div className="flex items-center gap-2">
        <Checkbox
          id="order-pickup-other"
          checked={!!value}
          disabled={disabled}
          onCheckedChange={(checked) => onChange(checked === true ? emptyPickupContact : null)}
        />
        <Label htmlFor="order-pickup-other">Recoge otra persona (no el titular)</Label>
      </div>
      {value && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="order-pickup-name">Nombre de quien recoge *</Label>
              <Input id="order-pickup-name" value={value.name} maxLength={120} disabled={disabled}
                onChange={(event) => set({ name: event.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="order-pickup-document">DNI (opcional)</Label>
              <Input id="order-pickup-document" value={value.documentNumber} maxLength={15} disabled={disabled}
                onChange={(event) => set({ documentNumber: event.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="order-pickup-phone">Teléfono (opcional)</Label>
              <Input id="order-pickup-phone" value={value.phoneNumber} maxLength={20} inputMode="tel" disabled={disabled}
                onChange={(event) => set({ phoneNumber: event.target.value })} />
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            {shalom
              ? "Solo queda en Powip: la guía de Shalom sigue saliendo a nombre del titular."
              : "Solo queda en Powip como dato de este pedido."}
          </p>
        </>
      )}
    </div>
  );
}

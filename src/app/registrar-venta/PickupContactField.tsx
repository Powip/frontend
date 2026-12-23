"use client";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { emptyPickupContact, type PickupContactForm } from "./pickupContact";

interface Props {
  value: PickupContactForm | null;
  onChange: (value: PickupContactForm | null) => void;
  disabled?: boolean;
  /** «Recojo en agencia»: si recibe el segundo contacto, su DNI es obligatorio. */
  agency: boolean;
}

export function PickupContactField({ value, onChange, disabled, agency }: Props) {
  const set = (patch: Partial<PickupContactForm>) =>
    onChange({ ...(value ?? emptyPickupContact), ...patch });
  const receives = !!value?.receives;
  return (
    <div className="space-y-3" data-testid="segundo-contacto">
      <div className="flex items-center gap-2">
        <Checkbox
          id="order-pickup-other"
          checked={!!value}
          disabled={disabled}
          onCheckedChange={(checked) => onChange(checked === true ? emptyPickupContact : null)}
        />
        <Label htmlFor="order-pickup-other">Agregar un segundo contacto (opcional)</Label>
      </div>
      {value && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="order-pickup-name">Nombre del segundo contacto *</Label>
              <Input
                id="order-pickup-name"
                value={value.name}
                maxLength={120}
                disabled={disabled}
                onChange={(event) => set({ name: event.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="order-pickup-document">
                {receives && agency ? "DNI *" : "DNI (opcional)"}
              </Label>
              <Input
                id="order-pickup-document"
                value={value.documentNumber}
                maxLength={15}
                disabled={disabled}
                onChange={(event) => set({ documentNumber: event.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="order-pickup-phone">
                {receives ? "Teléfono *" : "Teléfono (opcional)"}
              </Label>
              <Input
                id="order-pickup-phone"
                value={value.phoneNumber}
                maxLength={20}
                inputMode="tel"
                disabled={disabled}
                onChange={(event) => set({ phoneNumber: event.target.value })}
              />
            </div>
          </div>
          <fieldset
            className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"
            aria-label="Quién recibe el pedido"
          >
            <span>Recibe el pedido:</span>
            {[
              { second: false, label: "El titular" },
              { second: true, label: "El segundo contacto" },
            ].map((option) => (
              <Button
                key={option.label}
                type="button"
                size="sm"
                variant={receives === option.second ? "default" : "outline"}
                className="h-7 rounded-full px-3 text-xs"
                aria-pressed={receives === option.second}
                disabled={disabled}
                onClick={() => set({ receives: option.second })}
              >
                {option.label}
              </Button>
            ))}
          </fieldset>
          <p className="text-sm text-muted-foreground">
            {receives
              ? "La etiqueta y el courier salen a nombre del segundo contacto. El comprobante sigue a nombre del titular."
              : "El envío sale a nombre del titular. El segundo contacto queda anotado en el pedido."}
          </p>
        </>
      )}
    </div>
  );
}

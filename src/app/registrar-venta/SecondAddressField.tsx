"use client";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { districtLocalities } from "@/features/shipping/ubigeo";
import { extractLatLngFromGoogleMapsUrl } from "@/lib/googleMapsCoords";
import ubigeos from "@/utils/json/ubigeos.json";

import { type AddressForm, emptyAddressForm } from "./secondAddress";

type Department = { name: string; provinces: { name: string; districts: string[] }[] };
const departments = (ubigeos as unknown as { departments: Department[] }[])[0].departments;
const toOptions = (names: string[]) => names.map((name) => ({ value: name, label: name }));
/** Los distritos de la provincia y, en Lima, «Chosica» aparte: igual que en la primera dirección. */
const districtOptions = (department: string, province: string, districts: string[]) => {
  const localities = districtLocalities(department, province);
  return [...districts, ...localities]
    .sort((a, b) => a.localeCompare(b, "es"))
    .map((name) => ({ value: name, label: localities.includes(name) ? `${name} (Lurigancho)` : name }));
};

interface Props {
  value: AddressForm | null;
  onChange: (value: AddressForm | null) => void;
  secondChosen: boolean;
  onChosenChange: (secondChosen: boolean) => void;
  disabled?: boolean;
  /** «Recojo en agencia»: la calle es opcional. */
  agency: boolean;
}

export function SecondAddressField({
  value,
  onChange,
  secondChosen,
  onChosenChange,
  disabled,
  agency,
}: Props) {
  const set = (patch: Partial<AddressForm>) =>
    onChange({ ...(value ?? emptyAddressForm), ...patch });
  const department = departments.find((row) => row.name === value?.department);
  const province = department?.provinces.find((row) => row.name === value?.province);
  return (
    <div className="space-y-3" data-testid="segunda-direccion">
      <div className="flex items-center gap-2">
        <Checkbox
          id="order-second-address"
          checked={!!value}
          disabled={disabled}
          onCheckedChange={(checked) => {
            onChange(checked === true ? emptyAddressForm : null);
            if (checked !== true) onChosenChange(false);
          }}
        />
        <Label htmlFor="order-second-address">Agregar una segunda dirección (opcional)</Label>
      </div>
      {value && (
        <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Combobox
              disabled={disabled}
              value={value.department}
              onValueChange={(next) => set({ department: next, province: "", district: "" })}
              options={toOptions(departments.map((row) => row.name))}
              placeholder="Departamento (2.ª)"
              searchPlaceholder="Buscar departamento..."
            />
            <Combobox
              disabled={disabled || !value.department}
              value={value.province}
              onValueChange={(next) => set({ province: next, district: "" })}
              options={toOptions((department?.provinces ?? []).map((row) => row.name))}
              placeholder="Provincia (2.ª)"
              searchPlaceholder="Buscar provincia..."
            />
            <Combobox
              disabled={disabled || !value.province}
              value={value.district}
              onValueChange={(next) => set({ district: next })}
              options={districtOptions(value.department, value.province, province?.districts ?? [])}
              placeholder="Distrito (2.ª)"
              searchPlaceholder="Buscar distrito..."
            />
          </div>
          <Input
            aria-label="Segunda dirección exacta"
            placeholder={agency ? "Dirección exacta (opcional)" : "Dirección exacta"}
            value={value.address}
            maxLength={150}
            disabled={disabled}
            onChange={(event) => set({ address: event.target.value })}
          />
          <Input
            aria-label="Referencia de la segunda dirección"
            placeholder="Referencia (opcional)"
            value={value.reference}
            maxLength={150}
            disabled={disabled}
            onChange={(event) => set({ reference: event.target.value })}
          />
          <Input
            aria-label="Link de Google Maps de la segunda dirección"
            placeholder="Link de Google Maps (opcional)"
            value={value.googleMapsUrl}
            disabled={disabled}
            onChange={(event) => {
              const link = event.target.value;
              const coords = link.trim() ? extractLatLngFromGoogleMapsUrl(link) : null;
              set({
                googleMapsUrl: link,
                ...(coords ? { latitude: String(coords.lat), longitude: String(coords.lng) } : {}),
              });
            }}
          />
          <fieldset
            className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"
            aria-label="Dirección de envío"
          >
            <span>Se envía a:</span>
            {[
              { second: false, label: "La primera dirección" },
              { second: true, label: "La segunda dirección" },
            ].map((option) => (
              <Button
                key={option.label}
                type="button"
                size="sm"
                variant={secondChosen === option.second ? "default" : "outline"}
                className="h-7 rounded-full px-3 text-xs"
                aria-pressed={secondChosen === option.second}
                disabled={disabled}
                onClick={() => onChosenChange(option.second)}
              >
                {option.label}
              </Button>
            ))}
          </fieldset>
          <p className="text-sm text-muted-foreground">
            Despacho solo ve y envía a la dirección elegida aquí.
          </p>
        </>
      )}
    </div>
  );
}

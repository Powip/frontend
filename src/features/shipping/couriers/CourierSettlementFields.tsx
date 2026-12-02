"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ShalomAgencyField } from "@/components/shalom/ShalomAgencyField";
import { CHARGE_TYPE_INFO } from "@/components/liquidaciones-courier/liquidationFormat";
import DistrictPicker from "../DistrictPicker";
import type { ChargeTypeCode, CostCollection, CourierClass, Integration } from "../types";
import { Section, selectClass } from "./fields";
import { PRO_NUMBERS, type ProfileDraft } from "./profileDraft";

export type { ProfileDraft } from "./profileDraft";

const CLASSES: { value: CourierClass; label: string }[] = [
  { value: "EMPRESA", label: "Empresa courier" },
  { value: "INDEPENDIENTE", label: "Independiente (motorizado)" },
  { value: "OPERADOR_ALMACEN", label: "Operador de almacén" },
  { value: "MARKETPLACE", label: "Marketplace (no aparece en la lista)" },
];

/** FEAT-39 — «Cómo liquida»: valores por defecto para Liquidaciones y, para Shalom u Olva, el paquete y el origen. */
export default function CourierSettlementFields({
  draft,
  onDraft,
  integration,
  disabled,
}: {
  draft: ProfileDraft;
  onDraft: (draft: ProfileDraft) => void;
  integration: Integration | null;
  disabled: boolean;
}) {
  const set = <K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) => onDraft({ ...draft, [key]: value });
  const pro = draft.proDefaults;
  const setPro = (patch: Partial<ProfileDraft["proDefaults"]>) => set("proDefaults", { ...pro, ...patch });

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">Valores por defecto. Operaciones puede cambiarlos guía por guía.</p>

      <Section title="Tipo de cobro por defecto">
        <RadioGroup
          value={draft.defaultChargeType ?? "AUTO"}
          onValueChange={(value) => set("defaultChargeType", value === "AUTO" ? null : (value as ChargeTypeCode))}
          disabled={disabled}
          className="grid gap-2 sm:grid-cols-2"
        >
          {(["A", "B", "C"] as const).map((code) => (
            <label key={code} htmlFor={`charge-type-${code}`} className="flex cursor-pointer items-start gap-2 rounded-md border p-3">
              <RadioGroupItem id={`charge-type-${code}`} value={code} className="mt-0.5" />
              <span>
                <span className="block text-sm font-medium">{CHARGE_TYPE_INFO[code].label}</span>
                <span className="block text-xs text-muted-foreground">{CHARGE_TYPE_INFO[code].description}</span>
              </span>
            </label>
          ))}
          <label htmlFor="charge-type-AUTO" className="flex cursor-pointer items-start gap-2 rounded-md border p-3">
            <RadioGroupItem id="charge-type-AUTO" value="AUTO" className="mt-0.5" />
            <span>
              <span className="block text-sm font-medium">Según la guía</span>
              <span className="block text-xs text-muted-foreground">Contra entrega → A; prepagado → B o C según el courier.</span>
            </span>
          </label>
        </RadioGroup>
      </Section>

      <Section title="¿Cómo te cobra su tarifa?">
        <RadioGroup
          value={draft.costCollection}
          onValueChange={(value) => set("costCollection", value as CostCollection)}
          disabled={disabled}
          className="grid gap-2 sm:grid-cols-2"
        >
          {[
            ["DESCUENTA", "Lo descuenta de la cobranza", "Rinde lo cobrado menos su tarifa y cargos."],
            ["APARTE", "Lo cobra aparte", "Rinde todo lo cobrado y tú le pagas el flete por separado."],
          ].map(([value, label, description]) => (
            <label key={value} htmlFor={`cost-collection-${value}`} className="flex cursor-pointer items-start gap-2 rounded-md border p-3">
              <RadioGroupItem id={`cost-collection-${value}`} value={value} className="mt-0.5" />
              <span>
                <span className="block text-sm font-medium">{label}</span>
                <span className="block text-xs text-muted-foreground">{description}</span>
              </span>
            </label>
          ))}
        </RadioGroup>
      </Section>

      <label htmlFor="settlement-collect-difference" className="flex cursor-pointer items-start gap-2 rounded-md border p-3">
        <Checkbox
          id="settlement-collect-difference"
          className="mt-0.5"
          checked={draft.collectDifference}
          disabled={disabled}
          onCheckedChange={(checked) => set("collectDifference", checked === true)}
        />
        <span>
          <span className="block text-sm font-medium">Cobra solo la diferencia (descontando adelantos)</span>
          <span className="block text-xs text-muted-foreground">
            En contra entrega con adelanto, el courier cobra solo lo que falta. Si no, cobra el total y te rinde también el adelanto.
            Se puede cambiar en cada liquidación.
          </span>
        </span>
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="settlement-term">Plazo para rendir (días)</Label>
          <Input
            id="settlement-term"
            inputMode="numeric"
            autoComplete="off"
            value={draft.paymentTermDays}
            disabled={disabled}
            onChange={(event) => set("paymentTermDays", event.target.value.replace(/\D/g, ""))}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="settlement-class">Tipo de courier</Label>
          <select
            id="settlement-class"
            className={selectClass}
            value={draft.courierClass}
            disabled={disabled}
            onChange={(event) => set("courierClass", event.target.value as CourierClass)}
          >
            {CLASSES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {integration && (
        <Section
          title={integration === "SHALOM" ? "Shalom Pro" : "Olva"}
          hint={
            integration === "SHALOM"
              ? "Se precargan en «Enviar a Shalom Pro» y se usan para cotizar las tarifas de la API."
              : "Se usan para cotizar las tarifas de Olva por distrito."
          }
        >
          {integration === "SHALOM" ? (
            <ShalomAgencyField
              label="Agencia de origen (tu tienda)"
              selectedAgency={pro.originAgencyName ?? ""}
              disabled={disabled}
              onSelect={(agency) => setPro({ originAgencyId: agency.id_agencia, originAgencyName: agency.api_name })}
              onClear={() => setPro({ originAgencyId: undefined, originAgencyName: undefined })}
            />
          ) : (
            <div className="max-w-md">
              <DistrictPicker
                id="pro-origin-district"
                label="Distrito de origen"
                value={pro.originDistrictKey ?? null}
                disabled={disabled}
                onChange={(district) => setPro({ originDistrictKey: district?.key })}
              />
            </div>
          )}
          {integration === "SHALOM" && (
            <div className="space-y-1.5">
              <Label htmlFor="pro-content">Mercadería</Label>
              <Input
                id="pro-content"
                autoComplete="off"
                maxLength={100}
                value={pro.content ?? ""}
                disabled={disabled}
                onChange={(event) => setPro({ content: event.target.value || undefined })}
              />
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-4">
            {PRO_NUMBERS.map(({ key, label }) => (
              <div key={key} className="space-y-1.5">
                <Label htmlFor={`pro-${key}`}>{label}</Label>
                <Input
                  id={`pro-${key}`}
                  inputMode="decimal"
                  autoComplete="off"
                  value={draft.proNumbers[key]}
                  disabled={disabled}
                  onChange={(event) => set("proNumbers", { ...draft.proNumbers, [key]: event.target.value })}
                />
              </div>
            ))}
          </div>
          {integration === "SHALOM" && (
            <div className="flex flex-wrap gap-6">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={!!pro.aereo} disabled={disabled} onCheckedChange={(checked) => setPro({ aereo: checked === true })} />
                Envío aéreo
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={!!pro.declaracionJurada}
                  disabled={disabled}
                  onCheckedChange={(checked) => setPro({ declaracionJurada: checked === true })}
                />
                Declaración jurada
              </label>
            </div>
          )}
        </Section>
      )}
    </div>
  );
}

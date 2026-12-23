"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ShalomAgencyField } from "@/components/shalom/ShalomAgencyField";
import { cardContentChoice, cardDeclaracionChoice } from "@/components/shalom/shalomCardDefaults";
import { DECLARACION_JURADA_OPTIONS, SHALOM_PACKAGE_TYPES } from "@/components/shalom/shalomPackageTypes";
import { CHARGE_TYPE_INFO } from "@/components/liquidaciones-courier/liquidationFormat";
import { useOlvaHeadquarters } from "@/features/olva/olva-catalog/hooks/use-olva-headquarters";
import DistrictPicker from "../DistrictPicker";
import type { ChargeTypeCode, CostCollection, CourierClass, Integration, ShalomDeclaracionTipo } from "../types";
import { Section, selectClass } from "./fields";
import { PRO_NUMBERS, type ProfileDraft } from "./profileDraft";

export type { ProfileDraft } from "./profileDraft";

type ProDraft = ProfileDraft["proDefaults"];

// Valores de los <select> que no se guardan tal cual: el texto libre de una ficha vieja y el «sí» sin tipo.
const LEGACY_CONTENT = "LEGACY";
const CHOOSE_DECLARACION = "ELEGIR";

/** FEAT-39 T6 (6.11) — «Mercadería» y «Declaración jurada» con los valores que acepta Shalom; «Modalidad» como el mockup. */
function ShalomProSelects({ pro, setPro, disabled }: { pro: ProDraft; setPro: (patch: Partial<ProDraft>) => void; disabled: boolean }) {
  const content = cardContentChoice(pro.content);
  const declaracion = cardDeclaracionChoice(pro);
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="space-y-1.5">
        <Label htmlFor="pro-content">Mercadería</Label>
        <select
          id="pro-content"
          className={selectClass}
          value={content}
          disabled={disabled}
          onChange={(event) => {
            const value = event.target.value;
            if (value !== LEGACY_CONTENT) setPro({ content: value || undefined });
          }}
        >
          <option value="">Sin definir</option>
          {content === LEGACY_CONTENT && <option value={LEGACY_CONTENT}>{`${pro.content?.trim()} (no es un tipo de Shalom)`}</option>}
          {SHALOM_PACKAGE_TYPES.map((pkg) => (
            <option key={pkg.value} value={pkg.value}>
              {pkg.label}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pro-aereo">Modalidad</Label>
        <select
          id="pro-aereo"
          className={selectClass}
          value={pro.aereo ? "AEREO" : "TERRESTRE"}
          disabled={disabled}
          onChange={(event) => setPro({ aereo: event.target.value === "AEREO" })}
        >
          <option value="TERRESTRE">Terrestre</option>
          <option value="AEREO">Aéreo</option>
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pro-declaracion">Declaración jurada</Label>
        <select
          id="pro-declaracion"
          className={selectClass}
          value={declaracion}
          disabled={disabled}
          onChange={(event) => {
            const value = event.target.value;
            // Elegido un tipo, el sí/no de la ficha vieja deja de mandarse: manda el tipo.
            if (value !== CHOOSE_DECLARACION) setPro({ declaracionTipo: value as ShalomDeclaracionTipo, declaracionJurada: undefined });
          }}
        >
          {declaracion === CHOOSE_DECLARACION && (
            <option value={CHOOSE_DECLARACION} disabled>
              Elegir tipo
            </option>
          )}
          {DECLARACION_JURADA_OPTIONS.map((option, index) => (
            <option key={option.value} value={index === 0 ? "" : option.value}>
              {option.label}
            </option>
          ))}
        </select>
        {declaracion === CHOOSE_DECLARACION && <p className="text-xs text-amber-700 dark:text-amber-400">La ficha decía sí; elige cuál.</p>}
      </div>
    </div>
  );
}

/** FEAT-39 T6 (6.12) — sede de origen de Olva por defecto (la precarga «Registrar en Olva»). */
function OlvaHeadquarterField({ value, onChange, disabled }: { value: string; onChange: (id: string | undefined) => void; disabled: boolean }) {
  const headquarters = useOlvaHeadquarters();
  const list = headquarters.data ?? [];
  const known = !value || list.some((item) => item.id === value);
  return (
    <div className="space-y-1.5">
      <Label htmlFor="pro-origin-headquarter">Sede de origen (Olva)</Label>
      <select
        id="pro-origin-headquarter"
        className={selectClass}
        value={value}
        disabled={disabled || headquarters.isPending}
        onChange={(event) => onChange(event.target.value || undefined)}
      >
        <option value="">{headquarters.isPending ? "Cargando sedes…" : "Sin definir"}</option>
        {!known && <option value={value}>{headquarters.isSuccess ? `Sede ${value} (ya no está en Olva)` : `Sede ${value}`}</option>}
        {list.map((item) => (
          <option key={item.id} value={item.id}>
            {item.headquarterName}
          </option>
        ))}
      </select>
      {headquarters.isError && <p className="text-xs text-amber-700 dark:text-amber-400">No se pudieron cargar las sedes de Olva.</p>}
    </div>
  );
}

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
              : "La sede y el paquete se precargan en «Registrar en Olva»; el distrito se usa para cotizar las tarifas de Olva."
          }
        >
          {integration === "SHALOM" ? (
            <>
              <ShalomAgencyField
                label="Agencia de origen (tu tienda)"
                selectedAgency={pro.originAgencyName ?? ""}
                disabled={disabled}
                onSelect={(agency) => setPro({ originAgencyId: agency.id_agencia, originAgencyName: agency.api_name })}
                onClear={() => setPro({ originAgencyId: undefined, originAgencyName: undefined })}
              />
              <ShalomProSelects pro={pro} setPro={setPro} disabled={disabled} />
            </>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <DistrictPicker
                id="pro-origin-district"
                label="Distrito de origen"
                value={pro.originDistrictKey ?? null}
                disabled={disabled}
                onChange={(district) => setPro({ originDistrictKey: district?.key })}
              />
              <OlvaHeadquarterField
                value={pro.originHeadquarterId ?? ""}
                disabled={disabled}
                onChange={(originHeadquarterId) => setPro({ originHeadquarterId })}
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
        </Section>
      )}
    </div>
  );
}

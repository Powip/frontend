"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ShalomAgencyField } from "@/components/shalom/ShalomAgencyField";
import { cardContentChoice, cardDeclaracionChoice } from "@/components/shalom/shalomCardDefaults";
import { DECLARACION_JURADA_OPTIONS, SHALOM_PACKAGE_TYPES } from "@/components/shalom/shalomPackageTypes";
import { CHARGE_TYPE_INFO } from "@/components/liquidaciones-courier/liquidationFormat";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { useOlvaHeadquarters } from "@/features/olva/olva-catalog/hooks/use-olva-headquarters";
import DistrictPicker from "../DistrictPicker";
import type { ChargeTypeCode, CostCollection, CourierClass, Integration, ShalomDeclaracionTipo } from "../types";
import { Section, selectClass } from "./fields";
import { NO_RECOGIDO_LABELS, PRO_NUMBERS, type ProfileDraft } from "./profileDraft";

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

const PAGO_FLETE = [
  ["dejar", "Al dejar el paquete", "Lo pagas al registrar. En Shalom va pagado."],
  ["saldo", "Cuando el cliente paga su saldo", "Va por pagar. Lo pagas en Shalom Pro después de validar el saldo."],
  ["descuenta", "El cliente lo paga y lo descuenta", "El cliente paga el flete al recoger y te paga su saldo menos ese monto."],
] as const;

/** FEAT-43 T2 — el ejemplo del diseño: saldo de S/ 100, envío gratis y flete de S/ 8. */
function EjemploFlete({ descuenta }: { descuenta: boolean }) {
  const montos: [string, number][] = [
    ["Cliente te paga", descuenta ? 92 : 100],
    ["Cliente paga a Shalom", descuenta ? 8 : 0],
    ["Tú pagas a Shalom", descuenta ? 0 : 8],
    ["Te queda", 92],
  ];
  return (
    <div className="space-y-1.5">
      <dl className="grid grid-cols-2 gap-3 rounded-md bg-muted/50 p-3 sm:grid-cols-4">
        {montos.map(([label, monto]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-sm font-semibold">S/ {monto.toFixed(2)}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        Ejemplo: saldo de S/ 100, envío gratis y flete de S/ 8. El costo de envío es S/ 8 en las tres formas.
      </p>
    </div>
  );
}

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
  const guiasV23 = useGuiasV23();
  const conAgencia = guiasV23 && (integration !== null || (draft.deliveryMode !== null && draft.deliveryMode !== "DOMICILIO"));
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

      {conAgencia && (
        <Section title="Si el negocio asume el envío, ¿cuándo lo paga?">
          <RadioGroup
            value={pro.pagoFlete ?? "dejar"}
            onValueChange={(value) => setPro({ pagoFlete: value as ProDraft["pagoFlete"] })}
            disabled={disabled}
            className="grid gap-2 sm:grid-cols-3"
          >
            {PAGO_FLETE.map(([value, label, description]) => (
              <label key={value} htmlFor={`pago-flete-${value}`} className="flex cursor-pointer items-start gap-2 rounded-md border p-3">
                <RadioGroupItem id={`pago-flete-${value}`} value={value} className="mt-0.5" />
                <span>
                  <span className="block text-sm font-medium">{label}</span>
                  <span className="block text-xs text-muted-foreground">{description}</span>
                </span>
              </label>
            ))}
          </RadioGroup>
          {integration === "SHALOM" && <EjemploFlete descuenta={pro.pagoFlete === "descuenta"} />}
        </Section>
      )}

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

      {guiasV23 && (
        <label htmlFor="settlement-customer-pays" className="flex cursor-pointer items-start gap-2 rounded-md border p-3">
          <Checkbox
            id="settlement-customer-pays"
            className="mt-0.5"
            checked={pro.aceptaClientePaga !== false}
            disabled={disabled}
            onCheckedChange={(checked) => setPro({ aceptaClientePaga: checked === true })}
          />
          <span>
            <span className="block text-sm font-medium">Acepta que el cliente pague el envío</span>
            <span className="block text-xs text-muted-foreground">
              Si está apagado, no se puede usar «Cliente paga al recibir» con este courier.
            </span>
          </span>
        </label>
      )}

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

      {conAgencia && (
        <Section title="Alerta de pedidos no recogidos" hint="Días desde que el paquete llega a la agencia de destino.">
          <div className="grid gap-3 sm:grid-cols-3">
            {NO_RECOGIDO_LABELS.map((label, index) => (
              <div key={label} className="space-y-1.5">
                <Label htmlFor={`no-recogido-${index}`}>{label}</Label>
                <Input
                  id={`no-recogido-${index}`}
                  inputMode="numeric"
                  autoComplete="off"
                  value={draft.noRecogido[index] ?? ""}
                  disabled={disabled}
                  onChange={(event) =>
                    set("noRecogido", draft.noRecogido.map((d, i) => (i === index ? event.target.value.replace(/\D/g, "") : d)))
                  }
                />
              </div>
            ))}
            <div className="space-y-1.5">
              <Label htmlFor="reclamo-retorno">Reclamar un retorno que no llega</Label>
              <Input id="reclamo-retorno" inputMode="numeric" autoComplete="off" value={draft.reclamoRetorno} disabled={disabled}
                onChange={(event) => set("reclamoRetorno", event.target.value.replace(/\D/g, ""))} />
              <p className="text-xs text-muted-foreground">Días desde que se pidió.</p>
            </div>
          </div>
        </Section>
      )}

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

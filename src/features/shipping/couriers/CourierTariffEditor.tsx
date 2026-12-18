"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import DistrictPicker from "../DistrictPicker";
import { estimateCourierCost, shippingErrorMessage } from "../shippingService";
import type { CostEstimate, CourierCardDetail, ShippingZone, TariffModel } from "../types";
import type { DistrictRef } from "../ubigeo";
import CourierApiDestinations from "./CourierApiDestinations";
import { MoneyField, Section } from "./fields";
import { soles } from "./format";
import { FIRST_TARIFF_BACK_DAYS, validFromRange, type TariffDraft } from "./tariffDraft";

/** FEAT-39 — «Tarifa que te cobra»: el modelo, sus montos y desde cuándo rige. */
const MODELS: { value: TariffModel; label: string; description: string }[] = [
  { value: "API", label: "Desde la API", description: "POWIP trae el precio de cada destino; tú pones descuento o ajustes." },
  { value: "FLAT", label: "Tarifa plana", description: "El mismo monto a cualquier destino." },
  { value: "REGION", label: "Lima / Callao / Provincia", description: "Un monto para cada uno." },
  { value: "ZONES", label: "Por zonas", description: "Un monto por cada zona de envío del negocio." },
  { value: "VARIABLE", label: "Monto variable por viaje", description: "Lo pones en cada guía y se reparte entre sus pedidos." },
];

export default function CourierTariffEditor({
  companyId,
  card,
  draft,
  onDraft,
  zones,
  canManage,
  onCardChange,
  zonesHref,
  onGoToZones,
}: {
  companyId: string;
  card: CourierCardDetail;
  draft: TariffDraft;
  onDraft: (draft: TariffDraft) => void;
  zones: ShippingZone[];
  canManage: boolean;
  onCardChange: (card: CourierCardDetail) => void;
  zonesHref?: string;
  onGoToZones?: () => void;
}) {
  const disabled = !canManage;
  const integration = card.profile.integration;
  const provider = integration === "OLVA" ? "Olva" : "Shalom";
  const set = <K extends keyof TariffDraft>(key: K, value: TariffDraft[K]) => onDraft({ ...draft, [key]: value });
  const models = MODELS.filter((model) => model.value !== "API" || integration);
  const usesUnit = draft.model === "FLAT" || draft.model === "REGION" || draft.model === "ZONES";
  const minDay = validFromRange(card.history).min;

  return (
    <div className="space-y-6">
      <Section title="¿Cómo te cobra?">
        <RadioGroup
          value={draft.model}
          onValueChange={(value) => set("model", value as TariffModel)}
          disabled={disabled}
          className="grid gap-2 sm:grid-cols-2"
        >
          {models.map((model) => (
            <label
              key={model.value}
              htmlFor={`tariff-model-${model.value}`}
              className={`flex cursor-pointer items-start gap-2 rounded-md border p-3 ${draft.model === model.value ? "border-primary bg-primary/5" : ""}`}
            >
              <RadioGroupItem id={`tariff-model-${model.value}`} value={model.value} className="mt-0.5" />
              <span>
                <span className="block text-sm font-medium">
                  {model.value === "API" ? `${model.label} de ${provider}` : model.label}
                </span>
                <span className="block text-xs text-muted-foreground">{model.description}</span>
              </span>
            </label>
          ))}
        </RadioGroup>
        {usesUnit && (
          <RadioGroup
            value={draft.perUnit}
            onValueChange={(value) => set("perUnit", value as TariffDraft["perUnit"])}
            disabled={disabled}
            className="flex gap-4"
          >
            {[
              ["PACKAGE", "Por paquete"],
              ["TRIP", "Por viaje (se reparte entre los pedidos de la guía)"],
            ].map(([value, label]) => (
              <label key={value} htmlFor={`tariff-unit-${value}`} className="flex items-center gap-2 text-sm">
                <RadioGroupItem id={`tariff-unit-${value}`} value={value} />
                {label}
              </label>
            ))}
          </RadioGroup>
        )}
      </Section>

      {draft.model === "FLAT" && (
        <div className="max-w-48">
          <MoneyField id="tariff-flat" label="Monto (S/)" value={draft.flat} onChange={(v) => set("flat", v)} disabled={disabled} />
        </div>
      )}

      {draft.model === "REGION" && (
        <div className="grid gap-3 sm:grid-cols-3">
          <MoneyField id="tariff-lima" label="Lima (S/)" value={draft.lima} onChange={(v) => set("lima", v)} disabled={disabled} />
          <MoneyField
            id="tariff-callao"
            label="Callao (S/)"
            value={draft.callao}
            onChange={(v) => set("callao", v)}
            disabled={disabled}
            placeholder="Igual que Lima"
          />
          <MoneyField
            id="tariff-province"
            label="Provincia (S/)"
            value={draft.province}
            onChange={(v) => set("province", v)}
            disabled={disabled}
            placeholder="No atiende"
          />
        </div>
      )}

      {draft.model === "ZONES" && (
        <Section title="Monto por zona">
          {zones.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay zonas de envío.</p>
          ) : (
            <table className="w-full max-w-md text-sm">
              <tbody>
                {zones.map((zone) => (
                  <tr key={zone.id} className="border-b last:border-b-0">
                    <td className="py-1.5">
                      <label htmlFor={`tariff-zone-${zone.id}`}>{zone.name}</label>
                      <span className="block text-xs text-muted-foreground">{zone.districts.length} distritos</span>
                    </td>
                    <td className="py-1.5 text-right">
                      <Input
                        id={`tariff-zone-${zone.id}`}
                        aria-label={`${zone.name} (S/)`}
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="No atiende"
                        value={draft.zonePrices[zone.id] ?? ""}
                        disabled={disabled}
                        onChange={(event) => set("zonePrices", { ...draft.zonePrices, [zone.id]: event.target.value })}
                        className="ml-auto h-8 w-28 text-right"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {onGoToZones ? (
            <Button variant="link" className="h-auto p-0" onClick={onGoToZones}>
              Crear o editar zonas →
            </Button>
          ) : (
            <a className="text-sm text-primary underline-offset-4 hover:underline" href={zonesHref ?? "/configuracion/tiendas?tab=zonas"}>
              Crear o editar zonas →
            </a>
          )}
          <RadioGroup
            value={draft.outsideMode}
            onValueChange={(value) => set("outsideMode", value as TariffDraft["outsideMode"])}
            disabled={disabled}
            className="gap-2"
          >
            <span className="text-sm font-medium">Distritos fuera de estas zonas</span>
            <label htmlFor="tariff-outside-none" className="flex items-center gap-2 text-sm">
              <RadioGroupItem id="tariff-outside-none" value="NONE" /> No atiende
            </label>
            <label htmlFor="tariff-outside-amount" className="flex items-center gap-2 text-sm">
              <RadioGroupItem id="tariff-outside-amount" value="AMOUNT" /> Un monto
            </label>
          </RadioGroup>
          {draft.outsideMode === "AMOUNT" && (
            <div className="max-w-48">
              <MoneyField
                id="tariff-outside"
                label="Fuera de zonas (S/)"
                value={draft.outside}
                onChange={(v) => set("outside", v)}
                disabled={disabled}
              />
            </div>
          )}
        </Section>
      )}

      {draft.model === "VARIABLE" && (
        <p className="rounded-md bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
          El monto del viaje se pone en cada guía y POWIP lo reparte entre sus pedidos.
        </p>
      )}

      {draft.model === "API" && (
        <Section title={`Precios de ${provider}`}>
          <div className="max-w-48">
            <MoneyField
              id="tariff-discount"
              label="Descuento general (%)"
              value={draft.discountPct}
              onChange={(v) => set("discountPct", v)}
              disabled={disabled}
              placeholder="0"
            />
          </div>
          <CourierApiDestinations companyId={companyId} card={card} canManage={canManage} onCardChange={onCardChange} />
        </Section>
      )}

      <div className="max-w-sm space-y-1.5">
        <Label htmlFor="tariff-valid-from">Rige desde</Label>
        <Input
          id="tariff-valid-from"
          type="date"
          value={draft.validFrom}
          min={minDay}
          className="w-48"
          disabled={disabled}
          onChange={(event) => set("validFrom", event.target.value)}
        />
        {card.history.length === 0 && (
          <p className="text-xs text-muted-foreground">
            La primera tarifa puede regir desde hace {FIRST_TARIFF_BACK_DAYS} días, para que las guías que siguen abiertas tengan costo.
          </p>
        )}
      </div>

      {card.tariff && !(draft.model === "API" && integration === "SHALOM") && (
        <DestinationTest companyId={companyId} courierId={card.id} />
      )}
    </div>
  );
}

/** Prueba con la tarifa GUARDADA: cuánto te cobra a un distrito. */
function DestinationTest({ companyId, courierId }: { companyId: string; courierId: string }) {
  const [district, setDistrict] = useState<DistrictRef | null>(null);
  const [result, setResult] = useState<CostEstimate | null>(null);
  const [error, setError] = useState<string | null>(null);

  const estimate = async (target: DistrictRef | null) => {
    setDistrict(target);
    setResult(null);
    setError(null);
    if (!target) return;
    try {
      setResult(
        await estimateCourierCost(companyId, courierId, {
          department: target.department,
          province: target.province,
          district: target.district,
        }),
      );
    } catch (err) {
      setError(shippingErrorMessage(err, "No se pudo calcular"));
    }
  };

  return (
    <Section title="Probar un destino" hint="Con la tarifa guardada.">
      <div className="max-w-md">
        <DistrictPicker id="tariff-test-district" label="Distrito de destino" value={district?.key ?? null} onChange={(d) => void estimate(d)} />
      </div>
      {result && (
        <p className="text-sm" role="status">
          {result.status === "OK" && result.cents != null ? <b>{soles(result.cents)}</b> : null} {result.label}
        </p>
      )}
      {error && (
        <p className="text-sm text-red-700 dark:text-red-400" role="alert">
          {error}
        </p>
      )}
    </Section>
  );
}

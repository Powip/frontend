"use client";

import { useEffect } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { FormField, FormItem, FormLabel } from "@/components/ui/form";
import { Switch } from "@/components/ui/switch";
import { useOlvaArticleCategories } from "@/features/olva/olva-catalog/hooks/use-olva-article-categories";
import { useOlvaStandardSizes } from "@/features/olva/olva-catalog/hooks/use-olva-standard-sizes";
import type { OlvaHeadquarter } from "@/features/olva/olva-catalog/models/olva-headquarter";
import type { OlvaStandardSize } from "@/features/olva/olva-catalog/models/olva-standard-size";
import { mayBeOlvaEnvelope } from "@/features/olva/olva-shipment/utils/olva-package-category.util";
import { useOlvaCardMarks } from "../hooks/use-olva-card-defaults";
import { toDecimalText } from "../utils/to-decimal-text";
import type { SendToOlvaFormValues } from "./fields/olva-form-types";
import { OlvaSelectField } from "./fields/olva-select-field";
import { OlvaTextField } from "./fields/olva-text-field";
import { OlvaCategoryForAllButton } from "./OlvaCategoryForAllButton";
import { OlvaFromCardPill } from "./OlvaFromCardPill";

interface OlvaPackageFieldsProps {
  index: number;
  headquarter: OlvaHeadquarter | undefined;
  /** Off where the lot already has its own field for the category of every order. */
  showCategoryForAll?: boolean;
}

/** "M · 40×30×20 cm · hasta 5 kg": what the user needs to pick a size without a tape measure. */
const formatOlvaSizeLabel = (size: OlvaStandardSize) => {
  const { lengthCm, widthCm, heightCm } = size;
  const measures =
    lengthCm !== null && widthCm !== null && heightCm !== null
      ? `${lengthCm}×${widthCm}×${heightCm} cm · `
      : "";

  return `${size.label} · ${measures}hasta ${size.maxWeightKg} kg`;
};

/** What goes in the box: weight, size, declared value and content. */
export function OlvaPackageFields({
  index,
  headquarter,
  showCategoryForAll = true,
}: OlvaPackageFieldsProps) {
  const { clearErrors, control, trigger } = useFormContext<SendToOlvaFormValues>();
  const sizes = useOlvaStandardSizes();
  const categories = useOlvaArticleCategories();
  const base = `items.${index}.package` as const;
  const [weightKg, sizeId, itemKey] = useWatch({
    control,
    name: [`${base}.weightKg`, `${base}.sizeId`, `items.${index}.itemKey`],
  });
  const isEnvelope = mayBeOlvaEnvelope({ sizeId, weightKg: Number(weightKg) });
  // FEAT-39 T6: the pill stays while the value is still the one the card put
  const fromCard = useOlvaCardMarks().packages.get(itemKey);
  const weightFromCard = fromCard?.weightKg !== undefined && String(weightKg) === fromCard.weightKg;
  const sizeFromCard = fromCard?.sizeId !== undefined && sizeId === fromCard.sizeId;

  // A category asked for before may not be needed anymore once the weight or the size changes
  useEffect(() => {
    if (isEnvelope) clearErrors(`${base}.articleId`);
  }, [isEnvelope, base, clearErrors]);

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <OlvaTextField
        name={`${base}.weightKg`}
        label="Peso (kg)"
        badge={weightFromCard ? <OlvaFromCardPill /> : undefined}
        inputMode="decimal"
        transform={toDecimalText}
      />
      <OlvaSelectField
        name={`${base}.sizeId`}
        label="Tamaño"
        badge={sizeFromCard ? <OlvaFromCardPill /> : undefined}
        emptyLabel="Automático (según peso)"
        placeholder="Automático (según peso)"
        options={(sizes.data ?? []).map((size) => ({
          value: size.id,
          label: formatOlvaSizeLabel(size),
        }))}
        // The weight has to fit the size, so changing the size re-checks the weight
        onValueChange={() => void trigger(`${base}.weightKg`)}
      />
      <OlvaTextField
        name={`${base}.declaredValue`}
        label="Valor declarado (S/)"
        inputMode="decimal"
        transform={toDecimalText}
      />
      <div className="grid min-w-0 content-start gap-1">
        <OlvaSelectField
          name={`${base}.articleId`}
          label="Categoría del artículo"
          // Only an envelope can go without one: Olva files it as «Documentos»
          emptyLabel={isEnvelope ? "Sin categoría" : undefined}
          placeholder="Elige una categoría"
          hint="Es obligatoria para cajas. «Documentos» (la que Olva usa si no eliges ninguna) solo es válida con la talla Sobre, hasta 0.2 kg."
          options={(categories.data ?? []).map((category) => ({
            value: String(category.id),
            label: category.name,
          }))}
        />
        {showCategoryForAll ? <OlvaCategoryForAllButton index={index} /> : null}
      </div>
      <div className="sm:col-span-2 lg:col-span-3">
        <OlvaTextField name={`${base}.description`} label="Contenido" />
      </div>
      {headquarter?.showInsuranceOption ? (
        <FormField
          control={control}
          name={`${base}.insuranceAccepted`}
          render={({ field }) => (
            <FormItem className="flex items-center gap-2 self-end pb-2">
              <Switch checked={field.value === true} onCheckedChange={field.onChange} />
              <FormLabel>Asegurar envío</FormLabel>
            </FormItem>
          )}
        />
      ) : null}
    </div>
  );
}

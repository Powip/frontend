"use client";

import { Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import {
  type Control,
  useController,
  useFieldArray,
  useFormContext,
  useFormState,
  useWatch,
} from "react-hook-form";

import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { IGV_RATE } from "@/features/sunat/shared/constants/sunat.constants";
import {
  SUNAT_TAX_AFFECTATION_TYPES,
  UNIT_CODES,
} from "@/features/sunat/sunat-document/enums/sunat-document.enums";
import type { CreateSunatDocumentsFormValues } from "@/features/sunat/sunat-document/schemas/create-sunat-documents.schema";
import {
  calculateSunatDocumentTotals,
  roundCurrency,
} from "@/features/sunat/sunat-document/utils/calculate-sunat-document-totals";
import { isGiftTaxType } from "@/features/sunat/sunat-document/utils/gift-lines";
import { NUEVO_RUS_TAX_TYPE } from "@/features/sunat/sunat-document/utils/nuevo-rus";
import { isNuevoRus } from "@/features/sunat/sunat-profile/utils/tax-regime";

/**
 * `unitPrice` is deliberately stored at full (unrounded) precision when it
 * comes from a gross → net conversion.
 *
 * Example:
 *
 *   gross unit price = 100
 *   net unit price   = 100 / 1.18
 *                    = 84.745762...
 *
 * We must NOT store 84.75 as the unit price because multiplying that rounded
 * value back by the quantity can introduce a cent discrepancy.
 *
 * The input therefore displays 2 decimal places when it is not being edited,
 * while the underlying form value keeps its full precision.
 *
 * The line discount needs the same treatment: a discount charged with IGV
 * included is converted to net (10 / 1.18 = 8.474576...). Shown raw in a
 * `step="0.01"` number input, the browser refuses to submit the form ("Please
 * enter a valid value"), so no sale with a discount could be issued.
 */
function AmountInput({
  name,
  control,
  label,
}: {
  name: `documents.0.items.${number}.unitPrice` | `documents.0.items.${number}.discountAmount`;
  control: Control<CreateSunatDocumentsFormValues>;
  label: string;
}) {
  const { field } = useController({ name, control });

  const [displayValue, setDisplayValue] = useState(() => formatPrice(field.value));

  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setDisplayValue(formatPrice(field.value));
    }
  }, [field.value, isFocused]);

  return (
    <Input
      type="number"
      min={0}
      step="0.01"
      aria-label={label}
      value={displayValue}
      onFocus={() => setIsFocused(true)}
      onChange={(event) => {
        const raw = event.target.value;

        setDisplayValue(raw);

        const parsed = Number(raw);

        field.onChange(raw === "" || Number.isNaN(parsed) ? 0 : parsed);
      }}
      onBlur={() => {
        setIsFocused(false);
        field.onBlur();
        setDisplayValue(formatPrice(field.value));
      }}
      className="h-8 text-xs"
    />
  );
}

function formatPrice(value: unknown): string {
  const num = Number(value) || 0;

  return roundCurrency(num).toFixed(2);
}

export function ItemsEditTable({ taxRegime }: { taxRegime?: string } = {}) {
  // Nuevo RUS: prices carry no IGV and new lines use its tax type.
  const nuevoRus = isNuevoRus(taxRegime);

  const { control, register, setValue, getValues } =
    useFormContext<CreateSunatDocumentsFormValues>();

  const { fields, append, remove } = useFieldArray({
    control,
    name: "documents.0.items",
  });

  const items = useWatch({
    control,
    name: "documents.0.items",
  });

  useEffect(() => {
    if (!items || items.length === 0) {
      return;
    }

    /*
     * Keep subtotal at full precision.
     *
     * This is important for prices that were converted from gross → net.
     * If we round subtotal here, the later IGV calculation can be off by
     * S/ 0.01.
     */
    const recalculatedItems = items.map((item) => {
      const quantity = Number(item.quantity) || 0;
      const unitPrice = Number(item.unitPrice) || 0;
      const discountAmount = Number(item.discountAmount) || 0;

      const subtotal = Math.max(0, quantity * unitPrice);

      return {
        ...item,
        quantity,
        unitPrice,
        discountAmount,
        subtotal,
      };
    });

    recalculatedItems.forEach((item, index) => {
      if (items[index]?.subtotal !== item.subtotal) {
        setValue(`documents.0.items.${index}.subtotal`, item.subtotal, {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
    });

    /*
     * Totals are calculated from the full-precision item amounts.
     * `calculateSunatDocumentTotals` is responsible for currency rounding.
     */
    const totals = calculateSunatDocumentTotals(recalculatedItems);
    const currentTotals = getValues("documents.0.totals");

    (Object.keys(totals) as (keyof typeof totals)[]).forEach((key) => {
      if (currentTotals?.[key] !== totals[key]) {
        setValue(`documents.0.totals.${key}`, totals[key], {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
    });
  }, [items, setValue, getValues]);

  function addItem() {
    append({
      sku: "PROD001",
      productName: "Nuevo ítem",
      quantity: 1,
      unitPrice: 0,
      subtotal: 0,
      discountAmount: 0,
      unitCode: UNIT_CODES.UNIT,
      taxType: nuevoRus ? NUEVO_RUS_TAX_TYPE : SUNAT_TAX_AFFECTATION_TYPES.GRAVADO,
    });
  }

  return (
    <div className="space-y-2">
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Descripción</TableHead>

              <TableHead className="w-20">Cant.</TableHead>

              <TableHead className="w-28">
                P. Unit.{" "}
                {!nuevoRus && <span className="font-normal text-muted-foreground">(sin IGV)</span>}
              </TableHead>

              <TableHead className="w-24">
                Descuento{" "}
                <span className="block font-normal text-muted-foreground">
                  {nuevoRus ? "(S/)" : "(S/ sin IGV)"}
                </span>
              </TableHead>

              <TableHead className="w-28 text-right">
                Importe{" "}
                {!nuevoRus && <span className="font-normal text-muted-foreground">(con IGV)</span>}
              </TableHead>

              <TableHead className="w-8" />
            </TableRow>
          </TableHeader>

          <TableBody>
            {fields.map((field, index) => {
              const item = items?.[index] ?? field;

              /*
               * IMPORTANT:
               *
               * Do not use `item.subtotal` here because it may already have
               * been rounded elsewhere.
               *
               * Reconstruct the raw net line amount from the full-precision
               * unit price.
               */
              const quantity = Number(item.quantity) || 0;
              const unitPrice = Number(item.unitPrice) || 0;

              const rawSubtotal = Math.max(0, quantity * unitPrice);

              const rawDiscount = Math.max(0, Number(item.discountAmount) || 0);

              /*
               * Discount is applied before IGV.
               */
              const taxableBase = Math.max(0, rawSubtotal - rawDiscount);

              /*
               * Calculate IGV from the FULL-PRECISION taxable base.
               *
               * Do not round taxableBase before calculating IGV.
               *
               * Example:
               *
               *   taxableBase = 84.745762...
               *   IGV         = 15.254237...
               *   rounded IGV = 15.25
               *
               * Instead of:
               *
               *   rounded base = 84.75
               *   IGV          = 15.26
               */
              const lineTax =
                item.taxType === SUNAT_TAX_AFFECTATION_TYPES.GRAVADO
                  ? roundCurrency(taxableBase * IGV_RATE)
                  : 0;

              /*
               * Display the net line amount rounded to currency precision,
               * then add the already-rounded tax.
               *
               * This keeps the displayed importe consistent with the
               * document total calculation.
               */
              const lineImporte = roundCurrency(roundCurrency(taxableBase) + lineTax);

              // A gift (13/31) is charged S/ 0.00: its price is set in the
              // gift panel, not here.
              const isGift = isGiftTaxType(item.taxType);

              return (
                <TableRow key={field.id}>
                  <TableCell>
                    <Input
                      {...register(`documents.0.items.${index}.productName`)}
                      className="h-8 text-xs"
                    />
                    {isGift && (
                      <span className="mt-1 inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                        {item.taxType === SUNAT_TAX_AFFECTATION_TYPES.REGALO_APARTE
                          ? "Regalo aparte"
                          : "Regalo de promoción"}
                      </span>
                    )}
                  </TableCell>

                  <TableCell>
                    <Input
                      type="number"
                      min={1}
                      {...register(`documents.0.items.${index}.quantity`, {
                        valueAsNumber: true,
                        setValueAs: (v) => (v === "" || Number.isNaN(v) ? 0 : Number(v)),
                      })}
                      className="h-8 text-xs"
                    />
                  </TableCell>

                  <TableCell>
                    {isGift ? (
                      <span className="text-xs text-muted-foreground">0.00</span>
                    ) : (
                      <AmountInput
                        name={`documents.0.items.${index}.unitPrice`}
                        control={control}
                        label={`Precio unitario de ${item.productName}`}
                      />
                    )}
                  </TableCell>

                  <TableCell>
                    {isGift ? (
                      <span className="text-xs text-muted-foreground">0.00</span>
                    ) : (
                      <AmountInput
                        name={`documents.0.items.${index}.discountAmount`}
                        control={control}
                        label={`Descuento de ${item.productName}`}
                      />
                    )}
                  </TableCell>

                  <TableCell className="text-right text-xs font-medium">
                    S/ {lineImporte.toFixed(2)}
                  </TableCell>

                  <TableCell>
                    <button
                      type="button"
                      onClick={() => remove(index)}
                      disabled={fields.length <= 1}
                      className="text-red-500 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                      title="Quitar ítem"
                      aria-label={`Quitar ${item.productName}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <button
        type="button"
        onClick={addItem}
        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
      >
        <Plus className="h-3.5 w-3.5" />
        Agregar ítem
      </button>
    </div>
  );
}

const ITEM_FIELD_LABELS: Record<string, string> = {
  sku: "código",
  productName: "descripción",
  quantity: "cantidad",
  unitPrice: "precio unitario",
  subtotal: "subtotal",
  discountAmount: "descuento",
  unitCode: "unidad",
  taxType: "tipo de IGV",
};

/**
 * Line errors of "documents.0.items", in words. FormMessage only shows the
 * array's own message: with a wrong line it showed nothing and only the label
 * turned red, so nobody knew what to fix.
 */
export function ItemsErrorsList() {
  const { control } = useFormContext<CreateSunatDocumentsFormValues>();
  const { errors } = useFormState({ control, name: "documents.0.items" });
  const itemErrors = errors.documents?.[0]?.items;

  if (!Array.isArray(itemErrors)) {
    return null;
  }

  const lines = itemErrors.flatMap((lineErrors, index) => {
    if (!lineErrors) {
      return [];
    }

    return Object.entries(lineErrors as Record<string, { message?: unknown }>)
      .filter(([, error]) => typeof error?.message === "string" && error.message)
      .map(([field, error]) => ({
        key: `${index}-${field}`,
        text: `Ítem ${index + 1} (${ITEM_FIELD_LABELS[field] ?? field}): ${String(error.message)}`,
      }));
  });

  if (lines.length === 0) {
    return null;
  }

  return (
    <ul role="alert" className="space-y-0.5 text-sm text-destructive">
      {lines.map((line) => (
        <li key={line.key}>{line.text}</li>
      ))}
    </ul>
  );
}

"use client";

import { Loader2, Truck } from "lucide-react";
import { useFormContext, useWatch } from "react-hook-form";
import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import { Button } from "@/components/ui/button";
import { useOlvaStandardSizes } from "@/features/olva/olva-catalog/hooks/use-olva-standard-sizes";
import { findOlvaPaymentModality } from "@/features/olva/olva-catalog/utils/find-olva-payment-modality";
import type { BulkCreateOlvaShipmentsFormValues } from "@/features/olva/olva-shipment/schemas/olva-bulk-shipments.schema";
import { OLVA_WHO_PAYS_OPTIONS } from "@/features/olva/shared/constants/olva-enums.constants";
import type { OlvaBulkProgress } from "../hooks/use-olva-bulk-submit";
import { useSelectedOlvaHeadquarter } from "../hooks/use-selected-olva-headquarter";
import { buildSendToOlvaSchema } from "../utils/build-send-to-olva-schema";
import { splitOlvaReadyItems } from "../utils/split-olva-ready-items";
import type { SendToOlvaFormValues } from "./fields/olva-form-types";
import { OlvaBulkCommonFields } from "./OlvaBulkCommonFields";
import { OlvaBulkRow } from "./OlvaBulkRow";

interface OlvaBulkFormProps {
  /** One entry per row of the lot, in form order. */
  itemKeys: readonly string[];
  ordersById: ReadonlyMap<string, OrderDetail>;
  previousErrors: ReadonlyMap<string, string>;
  progress: OlvaBulkProgress | null;
  onRemove: (index: number) => void;
  onCancel: () => void;
  onSubmit: (ready: BulkCreateOlvaShipmentsFormValues) => void;
}

/** The editable bulk registration: what is common on top, one line per order, send bar below. */
export function OlvaBulkForm({
  itemKeys,
  ordersById,
  previousErrors,
  progress,
  onRemove,
  onCancel,
  onSubmit,
}: OlvaBulkFormProps) {
  const { control } = useFormContext<SendToOlvaFormValues>();
  const { headquarter } = useSelectedOlvaHeadquarter();
  const sizes = useOlvaStandardSizes();
  const senderProfileId = useWatch({ control, name: "senderProfileId" });
  const items = useWatch({ control, name: "items" });
  const { ready, missing } = splitOlvaReadyItems(buildSendToOlvaSchema(sizes.data ?? []), {
    senderProfileId,
    items: items ?? [],
  });
  const isSending = progress !== null;
  const acceptsDestination =
    headquarter !== undefined &&
    findOlvaPaymentModality(headquarter, OLVA_WHO_PAYS_OPTIONS.DESTINATION) !== undefined;

  return (
    <div className="grid gap-4">
      {/* A lot in flight must not change under the request */}
      <fieldset disabled={isSending} className="grid gap-4">
        <OlvaBulkCommonFields />
        <ul className="grid gap-2">
          {itemKeys.map((itemKey, index) => {
            const order = ordersById.get(itemKey);

            return order ? (
              <OlvaBulkRow
                key={itemKey}
                index={index}
                order={order}
                headquarter={headquarter}
                missing={missing.get(itemKey)}
                previousError={previousErrors.get(itemKey)}
                canRemove={itemKeys.length > 1}
                onRemove={onRemove}
              />
            ) : null;
          })}
        </ul>
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-sm" aria-live="polite">
          {progress ? (
            `Registrando ${progress.done} de ${progress.total}. No cierres esta ventana.`
          ) : (
            <>
              Listos <span className="font-semibold">{ready.length}</span>
              {missing.size > 0 ? ` · Falta completar ${missing.size}` : ""}
            </>
          )}
        </p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onCancel} disabled={isSending}>
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={isSending || ready.length === 0 || !acceptsDestination}
            onClick={() =>
              onSubmit({ senderProfileId: senderProfileId || undefined, items: ready })
            }
          >
            {isSending ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : (
              <Truck className="mr-2 size-4" />
            )}
            {isSending
              ? "Registrando…"
              : `Registrar ${ready.length} ${ready.length === 1 ? "envío" : "envíos"} en Olva`}
          </Button>
        </div>
      </div>
    </div>
  );
}

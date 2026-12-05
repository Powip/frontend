"use client";

import { ChevronDown, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { OlvaHeadquarter } from "@/features/olva/olva-catalog/models/olva-headquarter";
import { formatOlvaAmount } from "@/features/olva/olva-quote/utils/format-olva-amount";
import { useOlvaAgencySuggestion } from "../hooks/use-olva-agency-suggestion";
import { useOlvaCardMarks } from "../hooks/use-olva-card-defaults";
import { useOlvaItemQuote } from "../hooks/use-olva-item-quote";
import type { SendToOlvaFormValues } from "./fields/olva-form-types";
import { OlvaAgencyPicker } from "./OlvaAgencyPicker";
import { OlvaFromCardPill } from "./OlvaFromCardPill";
import { OlvaPackageFields } from "./OlvaPackageFields";
import { OlvaQuoteSummary } from "./OlvaQuoteSummary";
import { OlvaRecipientFields } from "./OlvaRecipientFields";

interface OlvaBulkRowProps {
  index: number;
  order: OrderDetail;
  headquarter: OlvaHeadquarter | undefined;
  /** What this order lacks to be registered; nothing when it is ready. */
  missing?: string;
  /** Why the last attempt for this order failed, when it is being retried. */
  previousError?: string;
  canRemove: boolean;
  onRemove: (index: number) => void;
}

/** One order of the bulk registration: a line to read at a glance that opens to be corrected. */
export function OlvaBulkRow({
  index,
  order,
  headquarter,
  missing,
  previousError,
  canRemove,
  onRemove,
}: OlvaBulkRowProps) {
  const { control, trigger } = useFormContext<SendToOlvaFormValues>();
  const { isSuggested } = useOlvaAgencySuggestion(index, order.customer);
  const [isOpen, setIsOpen] = useState(false);
  // Once opened it stays mounted: closing the row must not lose where its agency picker was
  const [wasOpened, setWasOpened] = useState(false);
  // The badge says what is missing; once the row is opened the fields also say where
  const [showsErrors, setShowsErrors] = useState(false);
  const item = useWatch({ control, name: `items.${index}` });
  const itemSnapshot = JSON.stringify(item);
  const agencyCode = item?.destination.agencyCode;
  // FEAT-39 T6: the package still holds what the card put (weight and/or size)
  const fromCard = useOlvaCardMarks().packages.get(order.id);
  const packageFromCard =
    fromCard !== undefined &&
    (fromCard.weightKg === undefined ||
      String(item?.package.weightKg ?? "") === fromCard.weightKg) &&
    (fromCard.sizeId === undefined || item?.package.sizeId === fromCard.sizeId);
  const { quote } = useOlvaItemQuote({
    headquarter,
    agencyCode,
    ubigeoCode: undefined,
    deliveryType: item?.deliveryType,
    weightKg: item?.package.weightKg,
    sizeId: item?.package.sizeId,
  });

  // There is no submit to start re-validating, and a row also changes from «Para todos»
  // biome-ignore lint/correctness/useExhaustiveDependencies: it runs again when the row's values change
  useEffect(() => {
    if (showsErrors) void trigger(`items.${index}`);
  }, [showsErrors, itemSnapshot, index, trigger]);

  const toggle = () => {
    if (!isOpen && missing) setShowsErrors(true);
    setIsOpen((open) => !open);
    setWasOpened(true);
  };

  return (
    <li className="rounded-lg border">
      <div className="grid items-center gap-2 p-3 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_11rem_9.5rem]">
        <div className="min-w-0">
          <p className="font-semibold">Pedido {order.orderNumber}</p>
          <p className="truncate text-muted-foreground">{order.customer?.fullName}</p>
        </div>
        <div className="min-w-0">
          <p className="break-words">
            {agencyCode ? item?.destination.agencyLabel : "Sin agencia"}
            {isSuggested ? <span className="text-muted-foreground"> (sugerida)</span> : null}
          </p>
          <div className="flex flex-wrap items-center gap-x-2">
            <p className="text-muted-foreground">
              {String(item?.package.weightKg ?? "")} kg
              {quote.data ? ` · ${formatOlvaAmount(quote.data.amount, quote.data.currency)}` : ""}
            </p>
            {packageFromCard ? <OlvaFromCardPill /> : null}
          </div>
        </div>
        <Badge className="sm:justify-self-end" variant={missing ? "outline" : "secondary"}>
          {missing ?? "Listo"}
        </Badge>
        <div className="flex justify-end gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={isOpen}
            aria-label={`${isOpen ? "Ocultar" : "Editar"} el pedido ${order.orderNumber}`}
            onClick={toggle}
          >
            {isOpen ? "Ocultar" : "Editar"}
            <ChevronDown className={`ml-1 size-4 ${isOpen ? "rotate-180" : ""}`} />
          </Button>
          {canRemove ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Quitar el pedido ${order.orderNumber}`}
              onClick={() => onRemove(index)}
            >
              <Trash2 className="size-4" />
            </Button>
          ) : null}
        </div>
      </div>

      {previousError ? (
        <Alert variant="destructive" className="mx-3 mb-3 w-auto">
          <AlertDescription>{previousError}</AlertDescription>
        </Alert>
      ) : null}

      {wasOpened ? (
        <div hidden={!isOpen} className="border-t p-3">
          <div className="grid gap-4">
            <OlvaRecipientFields index={index} />
            <OlvaAgencyPicker index={index} customer={order.customer} />
            <OlvaPackageFields index={index} headquarter={headquarter} showCategoryForAll={false} />
            <OlvaQuoteSummary index={index} headquarter={headquarter} />
          </div>
        </div>
      ) : null}
    </li>
  );
}

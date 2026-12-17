"use client";

import { Loader2, Printer } from "lucide-react";
import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import { Button } from "@/components/ui/button";
import { formatOlvaAmount } from "@/features/olva/olva-quote/utils/format-olva-amount";
import type { OlvaBulkShipmentResult } from "@/features/olva/olva-shipment/models/olva-bulk-shipment-result";
import { splitOlvaBulkResults } from "@/features/olva/olva-shipment/utils/split-olva-bulk-results";
import { OLVA_CURRENCIES } from "@/features/olva/shared/constants/olva-enums.constants";
import { getOlvaResultsCost } from "../utils/get-olva-results-cost";
import { OlvaResultRow } from "./OlvaResultRow";

interface OlvaResultsPanelProps {
  results: readonly OlvaBulkShipmentResult[];
  ordersById: ReadonlyMap<string, OrderDetail>;
  retryableCount: number;
  isPrinting: boolean;
  isPrintingOlvaLabels: boolean;
  /** FEAT-40 F5: with the new labels modal on, the button says «de despacho» (decision 1); off, the old text. */
  labelsEnabled?: boolean;
  onRetry: () => void;
  onClose: () => void;
  onPrintLabels: (orders: OrderDetail[]) => void;
  /** Omitted in bulk: the departure guide is printed for ONE guide. */
  onPrintGuide?: (orders: OrderDetail[]) => void;
  retryLabel?: string;
  onPrintOlvaLabels: () => void;
  onShareWhatsApp: (order: OrderDetail, trackingNumber: string | null) => void;
}

/** The outcome of the lot: one row per order, the real cost, and the follow-up actions. */
export function OlvaResultsPanel({
  results,
  ordersById,
  retryableCount,
  retryLabel = "Corregir y reintentar",
  isPrinting,
  isPrintingOlvaLabels,
  labelsEnabled = false,
  onRetry,
  onClose,
  onPrintLabels,
  onPrintGuide,
  onPrintOlvaLabels,
  onShareWhatsApp,
}: OlvaResultsPanelProps) {
  const { created, unknown, failed } = splitOlvaBulkResults(results);
  const createdOrders = created.flatMap((result) => {
    const order = ordersById.get(result.itemKey);

    return order ? [order] : [];
  });

  const olvaLabelCount = created.length;

  return (
    <div className="grid gap-4">
      <p className="text-sm" aria-live="polite">
        <span className="font-semibold">{created.length}</span> creados
        {unknown.length > 0 ? `, ${unknown.length} verificándose con Olva` : ""}
        {failed.length > 0 ? `, ${failed.length} con error` : ""}. Costo total:{" "}
        <span className="font-semibold">
          {formatOlvaAmount(getOlvaResultsCost(results), OLVA_CURRENCIES.PEN)}
        </span>
      </p>

      <ul className="grid gap-2">
        {results.map((result) => (
          <OlvaResultRow
            key={result.itemKey}
            result={result}
            order={ordersById.get(result.itemKey)}
            onShareWhatsApp={onShareWhatsApp}
          />
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={isPrinting || createdOrders.length === 0}
            onClick={() => onPrintLabels(createdOrders)}
          >
            {isPrinting ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : (
              <Printer className="mr-2 size-4" />
            )}
            {labelsEnabled ? "Imprimir etiquetas de despacho" : "Imprimir etiquetas"}
          </Button>
          {onPrintGuide ? (
            <Button
              type="button"
              variant="outline"
              disabled={isPrinting || createdOrders.length === 0}
              onClick={() => onPrintGuide(createdOrders)}
            >
              <Printer className="mr-2 size-4" />
              Imprimir guía de salida
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            disabled={isPrintingOlvaLabels || olvaLabelCount === 0}
            onClick={onPrintOlvaLabels}
          >
            {isPrintingOlvaLabels ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : (
              <Printer className="mr-2 size-4" />
            )}
            Imprimir rótulos Olva ({olvaLabelCount})
          </Button>
        </div>
        <div className="flex gap-2">
          {retryableCount > 0 ? (
            <Button type="button" variant="outline" onClick={onRetry}>
              {retryLabel} ({retryableCount})
            </Button>
          ) : null}
          <Button type="button" onClick={onClose}>
            Cerrar
          </Button>
        </div>
      </div>
    </div>
  );
}

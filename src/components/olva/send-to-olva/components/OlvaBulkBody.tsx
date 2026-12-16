"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Form } from "@/components/ui/form";
import { OLVA_SHIPMENT_ERROR_MESSAGES } from "@/features/olva/olva-shipment/utils/olva-shipment-error.util";
import { SEND_TO_OLVA_VIEWS } from "../constants/send-to-olva.constants";
import { useOlvaBulkSubmit } from "../hooks/use-olva-bulk-submit";
import { OlvaCardMarksContext, useOlvaCardDefaults } from "../hooks/use-olva-card-defaults";
import { useOlvaPrintOrders } from "../hooks/use-olva-print-orders";
import { useOlvaWhatsappShare } from "../hooks/use-olva-whatsapp-share";
import { usePrintOlvaLabels } from "../hooks/use-print-olva-labels";
import { useSendToOlvaForm } from "../hooks/use-send-to-olva-form";
import { useSendToOlvaPhase } from "../hooks/use-send-to-olva-phase";
import { applyOlvaBulkOrigin } from "../utils/apply-olva-origin";
import { buildOlvaBulkDefaults } from "../utils/build-olva-bulk-defaults";
import { getOlvaUnresolvedItemKeys } from "../utils/get-olva-unresolved-item-keys";
import type { OlvaBulkInterruption } from "../utils/send-olva-in-groups";
import { OlvaBulkForm } from "./OlvaBulkForm";
import { OlvaResultsPanel } from "./OlvaResultsPanel";

interface OlvaBulkBodyProps {
  /** The orders that can be sent, at most one lot. */
  orders: readonly OrderDetail[];
  guideIdByOrder: ReadonlyMap<string, string>;
  /** FEAT-39 T6: order id → the courier of its guide, to preload what its card says. */
  courierIdByOrder?: ReadonlyMap<string, string>;
  companyId?: string;
  onClose: () => void;
  onSuccess?: () => void;
  onBusyChange: (isBusy: boolean) => void;
}

const NO_COURIERS: ReadonlyMap<string, string> = new Map();

const describeInterruption = ({ error, notSent }: OlvaBulkInterruption) => {
  const pending =
    notSent === 1 ? "Quedó 1 pedido sin registrar" : `Quedaron ${notSent} pedidos sin registrar`;

  return error
    ? `El envío se cortó. ${pending} o sin confirmar. Puedes reintentar: un pedido que ya quedó en Olva no se registra dos veces.`
    : `Olva está saturado y se detuvo el envío. ${pending}. Espera un minuto y reintenta.`;
};

/**
 * The working part of the bulk modal. It is mounted once the orders are known and unmounted on
 * close, so its form always starts from the orders that are still to be sent.
 */
export function OlvaBulkBody({
  orders,
  guideIdByOrder,
  courierIdByOrder = NO_COURIERS,
  companyId,
  onClose,
  onSuccess,
  onBusyChange,
}: OlvaBulkBodyProps) {
  // Frozen at mount: the guides refetch after sending, but the rows are the form's now
  const [defaultValues] = useState(() => buildOlvaBulkDefaults(orders, guideIdByOrder));
  const [interruption, setInterruption] = useState<OlvaBulkInterruption | null>(null);
  const { form, fields, keepOnly } = useSendToOlvaForm(defaultValues);
  // FEAT-39 T6 (6.12): the card of each guide's courier preloads the package and the origin
  const applyOrigin = useCallback((id: string) => applyOlvaBulkOrigin(form, id), [form]);
  const cardMarks = useOlvaCardDefaults({
    companyId,
    courierIdByItemKey: courierIdByOrder,
    form,
    applyOrigin,
  });
  const phase = useSendToOlvaPhase();
  const { submit, progress } = useOlvaBulkSubmit(({ results, interrupted }) => {
    setInterruption(interrupted);
    if (results.length > 0) phase.showResults(results);
    // A shipment being verified already holds its order too; a cut group may have registered some
    if (interrupted?.error || results.some(({ status }) => status !== "failed")) onSuccess?.();
  });
  const printing = useOlvaPrintOrders({
    open: true,
    companyId,
    guideId: undefined,
    guide: undefined,
    orders,
    courierIdByOrder,
  });
  const shareWhatsApp = useOlvaWhatsappShare();
  const olvaLabels = usePrintOlvaLabels();
  const isSending = progress !== null;

  useEffect(() => {
    onBusyChange(isSending);
  }, [isSending, onBusyChange]);

  const ordersById = useMemo(() => new Map(orders.map((order) => [order.id, order])), [orders]);
  const itemKeys = fields.map((field) => field.itemKey);
  const retryKeys = getOlvaUnresolvedItemKeys(itemKeys, phase.results);
  const previousErrors = new Map(
    phase.results.flatMap((result) =>
      result.status === "failed"
        ? [
            [
              result.itemKey,
              OLVA_SHIPMENT_ERROR_MESSAGES[result.error.code] ?? result.error.message,
            ] as const,
          ]
        : [],
    ),
  );

  const retry = () => {
    keepOnly(retryKeys);
    setInterruption(null);
    phase.backToEdit();
  };

  return (
    <div className="grid gap-4">
      {interruption ? (
        <Alert variant="destructive">
          <AlertDescription>{describeInterruption(interruption)}</AlertDescription>
        </Alert>
      ) : null}
      {phase.view === SEND_TO_OLVA_VIEWS.RESULTS ? (
        <OlvaResultsPanel
          results={phase.results}
          ordersById={ordersById}
          retryableCount={retryKeys.length}
          // Besides the rejected ones, the incomplete orders that were not sent
          retryLabel="Seguir con los que faltan"
          isPrinting={printing.isPrinting}
          isPrintingOlvaLabels={olvaLabels.isPrinting}
          labelsEnabled={printing.labelsEnabled}
          onRetry={retry}
          onClose={onClose}
          onPrintLabels={printing.printLabels}
          onPrintOlvaLabels={() => olvaLabels.print(phase.results)}
          onShareWhatsApp={shareWhatsApp}
        />
      ) : (
        <Form {...form}>
          <OlvaCardMarksContext.Provider value={cardMarks}>
            <OlvaBulkForm
              itemKeys={itemKeys}
              ordersById={ordersById}
              previousErrors={previousErrors}
              progress={progress}
              onRemove={(index) => keepOnly(itemKeys.filter((_, position) => position !== index))}
              onCancel={onClose}
              onSubmit={(ready) => {
                setInterruption(null);
                void submit(ready);
              }}
            />
          </OlvaCardMarksContext.Provider>
        </Form>
      )}
      {/* FEAT-40 F5: outside the results/form swap, so the labels modal survives a retry */}
      {printing.labelsDialog}
    </div>
  );
}

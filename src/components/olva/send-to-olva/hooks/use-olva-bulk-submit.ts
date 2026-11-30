import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { olvaShipmentKeys } from "@/features/olva/olva-shipment/keys/olva-shipment.keys";
import type { OlvaBulkShipmentResult } from "@/features/olva/olva-shipment/models/olva-bulk-shipment-result";
import type { BulkCreateOlvaShipmentsFormValues } from "@/features/olva/olva-shipment/schemas/olva-bulk-shipments.schema";
import { bulkCreateOlvaShipments } from "@/features/olva/olva-shipment/services/olva-shipment.service";
import { getOlvaBulkSummaryMessage } from "@/features/olva/olva-shipment/utils/get-olva-bulk-summary-message";
import { getOlvaShipmentErrorMessage } from "@/features/olva/olva-shipment/utils/olva-shipment-error.util";
import { type OlvaBulkInterruption, sendOlvaInGroups } from "../utils/send-olva-in-groups";
import { toOlvaBulkInput } from "../utils/to-olva-bulk-input";

export interface OlvaBulkProgress {
  done: number;
  total: number;
}

export interface OlvaBulkOutcome {
  results: OlvaBulkShipmentResult[];
  interrupted: OlvaBulkInterruption | null;
}

function notify({ results, interrupted }: OlvaBulkOutcome) {
  if (results.length === 0) {
    if (interrupted?.error) toast.error(getOlvaShipmentErrorMessage(interrupted.error));
    return;
  }

  const count = (status: OlvaBulkShipmentResult["status"]) =>
    results.filter((result) => result.status === status).length;
  const { tone, message } = getOlvaBulkSummaryMessage({
    total: results.length,
    created: count("created"),
    unknown: count("unknown"),
    failed: count("failed"),
  });

  if (tone === "error") toast.error(message);
  else if (tone === "warning" || interrupted) toast.warning(message);
  else toast.success(message);
}

/** Registers the ready rows group by group; one message at the end, whatever happened. */
export function useOlvaBulkSubmit(onOutcome: (outcome: OlvaBulkOutcome) => void) {
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState<OlvaBulkProgress | null>(null);

  const submit = async ({ senderProfileId, items }: BulkCreateOlvaShipmentsFormValues) => {
    try {
      const outcome = await sendOlvaInGroups({
        items,
        send: (group) =>
          bulkCreateOlvaShipments(toOlvaBulkInput({ senderProfileId, items: [...group] })),
        onProgress: (done, total) => setProgress({ done, total }),
      });

      // Even a group without an answer may have registered something
      void queryClient.invalidateQueries({ queryKey: olvaShipmentKeys.lists() });
      notify(outcome);
      onOutcome(outcome);
    } finally {
      setProgress(null);
    }
  };

  return { submit, progress };
}

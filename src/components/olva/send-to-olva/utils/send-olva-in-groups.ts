import type {
  OlvaBulkCreateShipmentsResult,
  OlvaBulkShipmentResult,
} from "@/features/olva/olva-shipment/models/olva-bulk-shipment-result";
import { OLVA_ERROR_CODES } from "@/features/olva/shared/constants/olva-error-codes.constants";

/** A registration takes 8-10 s: small groups show progress and never hold one long request. */
export const OLVA_BULK_GROUP_SIZE = 5;

export interface OlvaBulkInterruption {
  /** Why the group that was cut got no answer; null when it was Olva asking to slow down. */
  error: Error | null;
  /**
   * Shipments left to register: the ones after the group where it stopped, plus those of that
   * group that got no answer (their outcome is not known) or that Olva refused for being busy.
   */
  notSent: number;
}

interface SendOlvaInGroupsOptions<Item> {
  items: readonly Item[];
  send: (group: readonly Item[]) => Promise<OlvaBulkCreateShipmentsResult>;
  onProgress?: (done: number, total: number) => void;
}

const isBusy = (result: OlvaBulkShipmentResult) =>
  result.status === "failed" && result.error.code === OLVA_ERROR_CODES.RATE_LIMITED;

/**
 * Registers the lot group by group and stops at the first one that gets no answer or that Olva
 * refuses for being busy, keeping what was done. Never retries: the backend holds one active
 * shipment per order, so sending the rest again later cannot duplicate a guide.
 */
export async function sendOlvaInGroups<Item>({
  items,
  send,
  onProgress,
}: SendOlvaInGroupsOptions<Item>): Promise<{
  results: OlvaBulkShipmentResult[];
  interrupted: OlvaBulkInterruption | null;
}> {
  const results: OlvaBulkShipmentResult[] = [];

  onProgress?.(0, items.length);

  for (let start = 0; start < items.length; start += OLVA_BULK_GROUP_SIZE) {
    const group = items.slice(start, start + OLVA_BULK_GROUP_SIZE);
    const done = start + group.length;

    try {
      const response = await send(group);

      results.push(...response.results);
      onProgress?.(done, items.length);

      const refused = response.results.filter(isBusy).length;

      if (refused > 0 && done < items.length) {
        return { results, interrupted: { error: null, notSent: items.length - done + refused } };
      }
    } catch (error) {
      return {
        results,
        interrupted: {
          error: error instanceof Error ? error : new Error(String(error)),
          notSent: items.length - start,
        },
      };
    }
  }

  return { results, interrupted: null };
}

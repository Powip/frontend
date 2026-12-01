import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import { OLVA_BULK_SHIPMENTS_MAX_SIZE } from "@/features/olva/olva-shipment/constants/olva-shipment.constants";
import type { BulkCreateOlvaShipmentsFormInput } from "@/features/olva/olva-shipment/schemas/olva-bulk-shipments.schema";
import { OLVA_WHO_PAYS_OPTIONS } from "@/features/olva/shared/constants/olva-enums.constants";
import { orderToOlvaFormItem } from "./order-to-olva-form-item";

/**
 * Form values for the orders of several guides. In bulk the recipient always pays, so every row is
 * a store pickup and there is no payment link to expire.
 */
export function buildOlvaBulkDefaults(
  orders: readonly OrderDetail[],
  guideIdByOrder: ReadonlyMap<string, string>,
): BulkCreateOlvaShipmentsFormInput {
  return {
    items: orders.slice(0, OLVA_BULK_SHIPMENTS_MAX_SIZE).map((order) => ({
      ...orderToOlvaFormItem(order, { guideId: guideIdByOrder.get(order.id) }),
      whoPays: OLVA_WHO_PAYS_OPTIONS.DESTINATION,
    })),
  };
}

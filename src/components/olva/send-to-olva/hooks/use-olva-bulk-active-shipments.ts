import { useQueries } from "@tanstack/react-query";
import { olvaShipmentQueries } from "@/features/olva/olva-shipment/queries/olva-shipment.queries";
import { SEND_TO_OLVA_GUIDE_SHIPMENTS_LIMIT } from "../constants/send-to-olva.constants";
import { getOlvaActiveShipmentsByOrder } from "../utils/get-olva-active-shipments-by-order";

/** The Olva shipments that already hold an order of any of the guides. */
export function useOlvaBulkActiveShipments(guideIds: readonly string[], enabled: boolean) {
  const queries = useQueries({
    queries: guideIds.map((guideId) => ({
      ...olvaShipmentQueries.list({ guideId, limit: SEND_TO_OLVA_GUIDE_SHIPMENTS_LIMIT }),
      enabled,
    })),
  });

  return {
    activeByOrder: getOlvaActiveShipmentsByOrder(queries.flatMap(({ data }) => data?.items ?? [])),
    // A failed lookup does not block sending: the backend still refuses duplicate orders
    isSettled: queries.every(
      ({ isSuccess, isFetching, isError }) => (isSuccess && !isFetching) || isError,
    ),
  };
}

import { useQuery } from "@tanstack/react-query";
import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import { useAuth } from "@/contexts/AuthContext";
import { API } from "@/lib/api";
import axiosAuth from "@/lib/axiosAuth";

const READ_CONCURRENCY = 5;
const MISMATCH_MESSAGE = "El comprobante no corresponde al pedido solicitado";

interface UseOlvaBulkOrdersParams {
  open: boolean;
  companyId: string | undefined;
  orderIds: readonly string[];
}

/**
 * The full orders of the guides chosen for a bulk registration, read the same way the guide's
 * detail does (the list does not carry the customer's document nor the items). They are read once
 * per opening: a refetch behind the form must not change the rows being edited.
 */
export function useOlvaBulkOrders({ open, companyId, orderIds }: UseOlvaBulkOrdersParams) {
  const { auth } = useAuth();
  const token = auth?.accessToken;

  return useQuery({
    queryKey: ["olva-bulk-orders", companyId, auth?.user?.id, orderIds],
    enabled: open && Boolean(companyId && token) && orderIds.length > 0,
    gcTime: 0,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    queryFn: async ({ signal }) => {
      const readOrder = async (id: string): Promise<OrderDetail> => {
        const { data } = await axiosAuth.get<OrderDetail>(
          `${API.ventas}/order-header/manual/${id}/receipt`,
          { signal, headers: { Authorization: `Bearer ${token}` } },
        );

        if (data.orderId !== id || (data.companyId && data.companyId !== companyId)) {
          throw new Error(MISMATCH_MESSAGE);
        }

        // The receipt has the total only inside `totals`; the declared value starts from it
        return { ...data, id, grandTotal: data.totals?.grandTotal ?? data.grandTotal };
      };

      const orders: OrderDetail[] = [];

      for (let start = 0; start < orderIds.length; start += READ_CONCURRENCY) {
        const group = orderIds.slice(start, start + READ_CONCURRENCY);

        orders.push(...(await Promise.all(group.map(readOrder))));
      }

      return orders;
    },
  });
}

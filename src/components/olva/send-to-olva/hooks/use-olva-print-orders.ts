import { useEffect } from "react";
import { toast } from "sonner";
import { useOrderLabelPrint } from "@/components/order-labels/useOrderLabelPrint";
import { useAuth } from "@/contexts/AuthContext";
import { printOrderLabelsBatch } from "@/utils/printOrderLabel";
import { printShippingGuide } from "@/utils/printShippingGuide";
import {
  asOrderHeader,
  fetchOrderReceipt,
  loadPrintableGuideOrders,
  type PrintableOrder,
} from "../utils/fetch-order-receipts";
import { usePrintScopeGuard } from "./use-print-scope-guard";

type UseOlvaPrintOrdersParams = Parameters<typeof usePrintScopeGuard>[0] & {
  /** Several guides at once (no single `guide`): order id → the courier of the guide it goes out with. */
  courierIdByOrder?: ReadonlyMap<string, string>;
};

/** The two documents the team prints once orders are registered: dispatch labels and the departure guide. */
export function useOlvaPrintOrders(params: UseOlvaPrintOrdersParams) {
  const { auth } = useAuth();
  const { guide, open, companyId, guideId, courierIdByOrder } = params;
  const { isPrinting, run } = usePrintScopeGuard(params);
  // FEAT-40 F5: with the flag on, the dispatch labels go through the shared preview/print modal.
  const labels = useOrderLabelPrint();
  const closeLabels = labels.close;

  // P2(c): the labels modal does not outlive this one. Closing it (or unmounting the body, which is how the Olva
  // modal closes), or a different guide or company or user, closes the labels too. The cleanup does it: it runs
  // when this key changes and on unmount. A reload of the orders or the guide is not in the key, so it stays open.
  const hostKey = JSON.stringify([open, companyId, guideId, auth?.company?.id, auth?.user?.id]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: hostKey alone decides when the labels close
  useEffect(() => closeLabels, [hostKey, closeLabels]);

  const printGuide = (orders: readonly PrintableOrder[]) =>
    run(
      orders,
      {
        requireGuide: true,
        errorMessage: "No se pudieron cargar los datos de los pedidos para imprimir la guía",
      },
      async (context) => {
        const printable = await loadPrintableGuideOrders(orders, context);

        if (!context.isCurrent() || !guide) return;

        await printShippingGuide(guide, printable, auth?.company, {
          isCurrent: context.isCurrent,
          signal: context.signal,
        });
      },
    );

  const printLabels = (orders: readonly PrintableOrder[]) =>
    run(
      orders,
      { errorMessage: "No se pudieron cargar los datos de los pedidos para imprimir" },
      async (context) => {
        if (labels.enabled) {
          // Same guards as before (nothing to print, session or company changed) and the same messages; the modal
          // loads the orders and the templates itself, so no receipts here. Dispatch has no status hooks.
          // P6: the guide's courier is only a hint, for an order added to the guide without a courier of its own
          // (it would otherwise print with the General template); an order that has one keeps it.
          labels.open({
            initialTab: "despacho",
            orders: orders.map(({ id, orderNumber }) => ({
              id,
              orderNumber,
              courierId: courierIdByOrder?.get(id) ?? guide?.courierId ?? null,
              courier: guide?.courierName ?? null,
            })),
          });
          return;
        }

        const receipts = await Promise.all(
          orders.map((order) => fetchOrderReceipt(order, context)),
        );

        if (!context.isCurrent()) return;

        await printOrderLabelsBatch(
          orders.map((order, index) => ({
            receipt: receipts[index],
            orderHeader: asOrderHeader(order),
          })),
          auth?.company,
          context.isCurrent,
          context.signal,
        );

        if (context.isCurrent()) toast.success(`${orders.length} etiqueta(s) enviadas a imprimir`);
      },
    );

  return {
    isPrinting,
    printGuide,
    printLabels,
    labelsDialog: labels.dialog,
    // The results button says «de despacho» only when the new modal is the one that opens
    labelsEnabled: labels.enabled,
  };
}

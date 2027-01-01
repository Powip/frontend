import axiosAuth from "@/lib/axiosAuth";
import { rememberTrackingTokens, trackingTokenFor } from "@/lib/trackingToken";
import { getOperationsPedidosPage, OPERATIONS_MAX_PAGE_SIZE, type OperationsServerTab } from "@/services/operationsPedidosService";

const PESTANAS: OperationsServerTab[] = ["en-camino", "despachados", "atencion"];

/**
 * Consigue el token del link de rastreo de estos pedidos. Las listas de ms-courier no lo traen: se pide a ms-ventas al
 * enviar, en lotes y solo para los que faltan. Devuelve los números que quedaron sin token: a esos no se les manda link,
 * porque el cliente no vería su clave.
 */
export async function ensureTrackingTokens(
  orders: ReadonlyArray<{ orderId: string; orderNumber: string }>,
  storeIds: readonly string[],
): Promise<string[]> {
  const faltan = () => orders.filter((o) => !trackingTokenFor(o.orderNumber));
  if (orders.length === 1 && faltan().length) {
    await axiosAuth
      .get(`${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/${orders[0].orderId}`)
      .then((r) => rememberTrackingTokens(r.data))
      .catch(() => undefined);
  } else {
    for (const tab of PESTANAS) {
      const ids = faltan().map((o) => o.orderId);
      for (let i = 0; i < ids.length; i += OPERATIONS_MAX_PAGE_SIZE) {
        const lote = ids.slice(i, i + OPERATIONS_MAX_PAGE_SIZE);
        await getOperationsPedidosPage(storeIds, { tab, ids: lote, page: 1, limit: OPERATIONS_MAX_PAGE_SIZE, filters: {}, includeSummary: false })
          .then((r) => rememberTrackingTokens(r))
          .catch(() => undefined);
      }
    }
  }
  return faltan().map((o) => o.orderNumber);
}

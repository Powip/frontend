import type { OrderStatus } from "@/interfaces/IOrder";
import {
  getOperationsPedidosPage,
  type OperationsOrder,
  type OperationsServerTab,
} from "@/services/operationsPedidosService";
import { getStatusLabel } from "@/utils/domain/orders-status-flow";
import { sameOrderNumber } from "./pickingLabelCode";
import type { PickingListRow } from "./warehouseMode";

// Picking en el celular: de un número de pedido (sacado de la etiqueta) a la fila que se abre.
// La búsqueda del servidor es "contiene" y solo por las tiendas del usuario, así que aquí se exige
// el número EXACTO: "VT-1" no puede abrir "VT-10". Un pedido de otra empresa nunca aparece.

/** Pestañas donde el picking sí se puede hacer. */
const PICKING_TABS: readonly OperationsServerTab[] = ["en-camino", "preparados"];
/** Pestañas donde el pedido existe pero ya no se prepara; sirven solo para explicar por qué no abre. */
const OTHER_TABS: readonly OperationsServerTab[] = ["despachados", "atencion", "historial"];

export type PickingLabelLookup =
  | { kind: "found"; order: { id: string; orderNumber: string } }
  | { kind: "not-pickable"; orderNumber: string; message: string }
  | { kind: "not-found"; orderNumber: string };

async function findInTab(
  storeIds: readonly string[],
  tab: OperationsServerTab,
  orderNumber: string,
  signal?: AbortSignal,
): Promise<OperationsOrder | null> {
  const page = await getOperationsPedidosPage(
    storeIds,
    { tab, page: 1, limit: 100, includeSummary: false, filters: { search: orderNumber } },
    signal,
  );
  return page.data.find((order) => sameOrderNumber(order.orderNumber, orderNumber)) ?? null;
}

export function notPickableMessage(orderNumber: string, status: string): string {
  const label = getStatusLabel(status as OrderStatus);
  return `El pedido ${orderNumber} está en «${label}»: ya no se prepara desde Picking.`;
}

/** Busca en la lista local (sin señal) el pedido de la etiqueta. */
export function findInPickingRows(rows: readonly PickingListRow[], orderNumber: string): PickingListRow | null {
  return rows.find((row) => sameOrderNumber(row.orderNumber, orderNumber)) ?? null;
}

export async function findPickingOrderByLabel(
  storeIds: readonly string[],
  orderNumber: string,
  signal?: AbortSignal,
): Promise<PickingLabelLookup> {
  const wanted = orderNumber.trim();
  for (const tab of PICKING_TABS) {
    const order = await findInTab(storeIds, tab, wanted, signal);
    if (order) return { kind: "found", order: { id: order.id, orderNumber: order.orderNumber } };
  }
  for (const tab of OTHER_TABS) {
    const order = await findInTab(storeIds, tab, wanted, signal);
    if (order) return { kind: "not-pickable", orderNumber: order.orderNumber, message: notPickableMessage(order.orderNumber, order.status) };
  }
  return { kind: "not-found", orderNumber: wanted };
}

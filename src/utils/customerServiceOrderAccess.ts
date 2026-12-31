import type { OrderHeader } from "@/interfaces/IOrder";

/**
 * Contraentrega que Atención al Cliente confirma antes de despachar: la de Shopify y la de Flujos Inteligentes.
 * Misma semántica que `isCcConfirmableCod` de ms-ventas. El pedido anticipado de Flujos (`flujos`) entra directo
 * como venta y no pasa por aquí.
 */
export function isCcConfirmableCod(canalOrigen?: string | null): boolean {
  return canalOrigen === "shopify_cod" || canalOrigen === "flujos_cod";
}

type CcOrderSource = Pick<OrderHeader, "externalSource" | "commercialStage">;

/**
 * Compra de Shopify que espera en la cola de CC aunque no sea contraentrega (depósito, Yape, Plin…):
 * ms-ventas la importa sin `canalOrigen`.
 */
function isPendingShopifyPurchase(order?: CcOrderSource | null): boolean {
  return order?.externalSource === "shopify" && order.commercialStage === "LEAD";
}

/**
 * Quien confirma compras también gestiona en CC (contactado, no contesta, anular) la contraentrega web
 * (Shopify y Flujos) y cualquier compra de Shopify pendiente. Los demás canales piden MANAGE_CUSTOMER_SERVICE.
 */
export function canManageCustomerServiceOrder(
  hasPermission: (permission: string) => boolean,
  canalOrigen?: string | null,
  order?: CcOrderSource | null,
): boolean {
  return (
    hasPermission("MANAGE_CUSTOMER_SERVICE") ||
    ((isCcConfirmableCod(canalOrigen) || isPendingShopifyPurchase(order)) && hasPermission("CONFIRM_SALE"))
  );
}

/** Commercial confirmation keeps its own authority, including for manual orders. */
export function canConfirmCustomerServicePurchase(
  hasPermission: (permission: string) => boolean,
  canalOrigen?: string | null,
): boolean {
  return isCcConfirmableCod(canalOrigen)
    ? canManageCustomerServiceOrder(hasPermission, canalOrigen)
    : hasPermission("CONFIRM_SALE");
}

function hasConfirmedOrClosedPurchase(order: Partial<OrderHeader>): boolean {
  return Boolean(order.commercialStage === "SALE" || order.commercialCommittedAt || order.ccConfirmadoAt ||
    order.commercialLead?.confirmedAt || ["PERDIDO", "CONVERTIDO"].includes(order.commercialLead?.status ?? "") ||
    ["PREPARADO", "LLAMADO", "ASIGNADO_A_GUIA", "EN_ENVIO", "DESPACHADO", "EN_RETORNO", "DEVUELTO_POR_RESOLVER", "ENTREGADO", "ANULADO"].includes(order.status ?? ""));
}

/** Historical manual CC records also need a purchase confirmation before dispatch. */
export function isCustomerServicePurchasePending(order: Partial<OrderHeader>): boolean {
  return order.commercialStage === "LEAD" || (!hasConfirmedOrClosedPurchase(order) && order.externalSource == null &&
    order.subEstadoCc != null && !["confirmado", "anulado_cc", "carrito_recuperado"].includes(order.subEstadoCc));
}

export function canCompleteCustomerServicePurchaseData(order: Partial<OrderHeader>): boolean {
  return !hasConfirmedOrClosedPurchase(order) && isCustomerServicePurchasePending(order) &&
    order.subEstadoCc !== "anulado_cc";
}

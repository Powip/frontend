export type CommercialReportOrder = {
  commercialStage?: "LEAD" | "SALE" | null;
};

/** Explicit Leads never enter sales/dispatch aggregates. NULL preserves historical coverage. */
export function isCommercialSale(order: unknown): boolean {
  return (
    order !== null &&
    typeof order === "object" &&
    (order as CommercialReportOrder).commercialStage !== "LEAD"
  );
}

/**
 * FEAT-44: el pedido vinculado (faltante, cambio o recojo de otra venta) se prepara y se cobra, pero no es una venta.
 * Misma regla que `esVentaPropiaSql` en ms-ventas: se mira el pedido de origen, no el tipo.
 */
export function esVentaPropia(order: unknown): boolean {
  return isCommercialSale(order) && !(order as { parentOrderId?: string | null }).parentOrderId;
}

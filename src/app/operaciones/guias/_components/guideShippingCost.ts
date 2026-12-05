type CostOrder = {
  carrierShippingCost?: number | string | null;
  shippingCostReal?: number | string | null;
  /** FEAT-39 T2: de dónde sale el estimado (ms-ventas `shipping_cost_source`); con fuente, un 0 es un costo de 0. */
  shippingCostSource?: string | null;
};

export type GuideCostKind = "real" | "cotizado" | "estimado" | "parcial" | "sin_tarifa";

export interface GuideShippingCost {
  amount: number | null;
  /**
   * - `real`: todos sus pedidos tienen costo real (se guarda al registrar el pago en Liquidaciones).
   * - `cotizado`: lo cotizado por el courier al registrar la guía (Shalom/EVA, `quotedAmount`).
   * - `estimado`: todos tienen costo (estimado de la ficha o escrito), alguno todavía sin real.
   * - `parcial`: a algunos pedidos les falta el costo (`missing`): la suma se queda corta.
   * - `sin_tarifa`: ningún pedido tiene costo.
   */
  kind: GuideCostKind;
  missing: number;
}

const num = (raw: number | string | null | undefined) => (raw === null || raw === undefined || raw === "" ? NaN : Number(raw));

/**
 * FEAT-39 T2/T6 — costo de un pedido: el real si ya se liquidó, si no el estimado; `null` = sin dato. Un estimado en 0
 * es conocido solo si tiene fuente (tarifa 0 válida, D12; MANUAL 0, T5); sin fuente, un 0 es «falta el costo». Los
 * decimales pueden llegar como string.
 */
export function orderShippingCost(order: CostOrder): number | null {
  const real = num(order.shippingCostReal);
  if (Number.isFinite(real)) return real;
  const estimated = num(order.carrierShippingCost);
  if (!Number.isFinite(estimated)) return null;
  return estimated > 0 || order.shippingCostSource ? estimated : null;
}

/**
 * Costo de envío de una guía (spec §3): real si todos sus pedidos ya lo tienen; si no, lo cotizado por el courier
 * (`quotedAmount` de Shalom/EVA) o la suma de real ?? estimado de sus pedidos.
 */
export function guideShippingCost(
  guide: { quotedAmount?: number | string | null; orderIds?: string[] },
  ordersById: Map<string, CostOrder>,
): GuideShippingCost {
  const ids = guide.orderIds ?? [];
  const rows = ids.map((id) => ordersById.get(id));
  const round = (value: number) => Math.round(value * 100) / 100;
  if (ids.length && rows.every((o) => o && Number.isFinite(num(o.shippingCostReal))))
    return { amount: round(rows.reduce((sum, o) => sum + num(o!.shippingCostReal), 0)), kind: "real", missing: 0 };

  const quoted = num(guide.quotedAmount);
  if (Number.isFinite(quoted) && quoted > 0) return { amount: quoted, kind: "cotizado", missing: 0 };

  let sum = 0;
  let known = 0;
  let missing = 0;
  for (const order of rows) {
    const cost = order ? orderShippingCost(order) : null;
    if (cost === null) missing += 1;
    else {
      sum += cost;
      known += 1;
    }
  }
  if (known === 0) return { amount: null, kind: "sin_tarifa", missing };
  return { amount: round(sum), kind: missing ? "parcial" : "estimado", missing };
}

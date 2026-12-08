import type { CardAmount, LiquidationOverview } from "@/services/courierLiquidationsService";

// Cada tarjeta de montos es un filtro: ms-courier manda qué guías forman el monto y con cuánto aporta cada una.
export type KpiKey =
  | "codPendiente"
  | "costosPendientes"
  | "netoPorCobrar"
  | "enAgencia"
  | "vencido"
  | "liquidadoMes"
  | "reasignados"
  | "fletePorPagar";
export type CourierMetric = "codPendiente" | "enAgencia" | "fletePorPagar";
export type CardKey = { kind: "kpi"; kpi: KpiKey } | { kind: "courier"; courierKey: string; metric: CourierMetric };

export const KPI_CARDS: Record<KpiKey, { label: string; formula: string; unit: "soles" | "pedidos" }> = {
  codPendiente: { label: "COD pendiente", formula: "Cobrado al cliente − costos del courier (si los descuenta) − pagos ya hechos", unit: "soles" },
  costosPendientes: { label: "Costos courier (pendientes)", formula: "Entregas + fallos + retornos + comisión + almacenaje y otros, en guías sin liquidar", unit: "soles" },
  netoPorCobrar: { label: "Neto por cobrar", formula: "Suma de los saldos a tu favor, de cualquier tipo de guía", unit: "soles" },
  enAgencia: { label: "En agencia (recojo)", formula: "Total del pedido − lo ya pagado, de pedidos sin recoger", unit: "soles" },
  vencido: { label: "Vencido", formula: "Saldo de las guías que pasaron su plazo de pago", unit: "soles" },
  liquidadoMes: { label: "Liquidado este mes", formula: "Pagos del courier aprobados en el mes", unit: "soles" },
  reasignados: { label: "Reasignados activos", formula: "Pedidos reasignados que aún no se entregan", unit: "pedidos" },
  fletePorPagar: { label: "Flete por pagar", formula: "Saldo a favor del courier en tus guías", unit: "soles" },
};
export const COURIER_METRICS: Record<CourierMetric, { label: string; unit: "soles" | "pedidos" }> = {
  codPendiente: { label: "COD pendiente", unit: "soles" },
  enAgencia: { label: "En agencia", unit: "pedidos" },
  fletePorPagar: { label: "Flete por pagar", unit: "soles" },
};

export interface CardSelection {
  label: string;
  unit: "soles" | "pedidos";
  amounts: Map<string, number>;
}

export const sameCard = (a: CardKey | null, b: CardKey): boolean =>
  !!a &&
  (a.kind === "kpi"
    ? b.kind === "kpi" && a.kpi === b.kpi
    : b.kind === "courier" && a.courierKey === b.courierKey && a.metric === b.metric);

/** null si la tarjeta ya no existe o ms-courier todavía no manda el detalle. */
export function cardSelection(data: LiquidationOverview, card: CardKey): CardSelection | null {
  const build = (label: string, unit: CardSelection["unit"], detail: CardAmount[] | undefined) =>
    detail ? { label, unit, amounts: new Map(detail.map((d) => [d.guideId, d.amount])) } : null;
  if (card.kind === "kpi") {
    const info = KPI_CARDS[card.kpi];
    return build(info.label, info.unit, data.kpis[card.kpi]?.detalle);
  }
  const courier = data.couriers.find((c) => c.courierKey === card.courierKey);
  if (!courier) return null;
  const info = COURIER_METRICS[card.metric];
  return build(`${info.label} · ${courier.courierName}`, info.unit, courier.detalle?.[card.metric]);
}

/** Suma en céntimos para no arrastrar decimales de más. */
export const cardTotal = (selection: CardSelection, guideIds: string[]): number =>
  guideIds.reduce((sum, id) => sum + Math.round((selection.amounts.get(id) ?? 0) * 100), 0) / 100;

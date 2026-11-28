import type {
  CourierSummary,
  GuideLiquidation,
  LiquidationDetail,
  LiquidationOrder,
  LiquidationOverview,
} from "@/services/courierLiquidationsService";

const counts = (over: Partial<GuideLiquidation["counts"]> = {}): GuideLiquidation["counts"] => ({
  entregado: 0,
  en_agencia: 0,
  en_envio: 0,
  fallido: 0,
  reasignado: 0,
  retorno: 0,
  anulado: 0,
  pendiente: 0,
  total: 0,
  ...over,
});

export function guide(over: Partial<GuideLiquidation> = {}): GuideLiquidation {
  return {
    guideId: "g1",
    guideNumber: "GU-001",
    createdAt: "2026-11-20T15:00:00.000Z",
    dispatchDate: "2026-11-20",
    courierKey: "c1",
    courierId: "c1",
    courierName: "Motorizado Juan",
    courierPhone: "987654321",
    score: "ok",
    chargeType: "A",
    chargeTypeSource: "saved",
    codSubtype: "todo",
    collectDifference: true,
    zones: ["LIMA_CENTRO"],
    counts: counts({ entregado: 2, total: 2 }),
    codBruto: 100,
    adelantos: 0,
    codNeto: 100,
    costs: { entregas: 8, entregaReasignada: 0, fallos: 0, comision: 0, almacenaje: 0, retorno: 0, otros: 0, total: 8 },
    neto: 92,
    cobrado: 0,
    saldo: 92,
    pendingPayments: 0,
    status: "pendiente",
    sending: false,
    firstDeliveryAt: "2026-11-21T15:00:00.000Z",
    dueDate: "2026-11-24",
    daysSinceFirstDelivery: 1,
    overdueDays: 0,
    liquidatedAt: null,
    maxAgencyDays: null,
    agencyExpiringSoon: 0,
    manualStatusNotes: null,
    costsConfirmedAt: null,
    version: 1,
    ...over,
  };
}

export function courier(over: Partial<CourierSummary> = {}): CourierSummary {
  return {
    courierKey: "c1",
    courierId: "c1",
    courierName: "Motorizado Juan",
    phone: "987654321",
    score: "ok",
    avgDiasRendicion: 1.5,
    pctLiquidacionesOk: 100,
    vecesVencido: 0,
    sample: 4,
    codPendiente: 92,
    fletePorPagar: 0,
    overdueAmount: 0,
    maxOverdueDays: 0,
    guiasActivas: 1,
    guiasPeriodo: 1,
    enAgencia: 0,
    guiasMes: 1,
    estadoGeneral: "pendiente",
    historialSemanal: [],
    ...over,
  };
}

export function overview(guides: GuideLiquidation[], couriers: CourierSummary[] = [courier()]): LiquidationOverview {
  return {
    capabilities: { canApprove: true, canManageRates: true },
    period: { from: "2026-09-29", to: "2026-11-27", today: "2026-11-27" },
    kpis: {
      codPendiente: { amount: 92, guides: 1, couriers: 1 },
      enAgencia: { orders: 0, amount: 0, expiringSoon: 0, guides: 0 },
      vencido: { amount: 0, guides: 0, maxDays: 0 },
      liquidadoMes: { amount: 250, month: "2026-11" },
      fletePorPagar: { amount: 0, guides: 0 },
      reasignados: { count: 0, delivered: 0 },
    },
    couriers,
    guides,
  };
}

export function order(over: Partial<LiquidationOrder> = {}): LiquidationOrder {
  return {
    orderId: "o1",
    orderNumber: "ORD-1",
    status: "ENTREGADO",
    bucket: "entregado",
    customerName: "Ana Pérez",
    customerPhone: "912345678",
    department: "Lima",
    province: "Lima",
    district: "Miraflores",
    zone: "LIMA_CENTRO",
    address: "Av. Larco 123",
    agencyName: null,
    total: 50,
    shippingTotal: 0,
    paidToBusiness: 0,
    cobrar: 50,
    bruto: 50,
    adelanto: 0,
    deliveryCost: 4,
    deliveryCostSource: "tarifa",
    failedCost: 0,
    returnCost: 0,
    commission: 0,
    deliveredAt: "2026-11-21T15:00:00.000Z",
    rejectedAt: null,
    cancellationReason: null,
    shalomStatus: null,
    olvaStatus: null,
    agency: null,
    returnStatus: null,
    reassignedTo: null,
    reassignedFrom: null,
    hasShippingKey: false,
    shippingKey: null,
    pickupKeySentAt: null,
    ...over,
  };
}

export function detail(g: GuideLiquidation = guide(), over: Partial<LiquidationDetail> = {}): LiquidationDetail {
  return {
    capabilities: { canApprove: true, canManageRates: true },
    liquidation: { ...g, notes: null, paymentTermDays: 3, courierRegistered: true, hasRates: true, costLines: [] },
    orders: [order(), order({ orderId: "o2", orderNumber: "ORD-2" })],
    payments: [],
    charges: [],
    reassignments: [],
    returns: [],
    events: [],
    ...over,
  };
}

import type { PdfDocSpec } from "@/lib/pdf/document";
import type { SheetSpec, WorkbookSpec } from "@/lib/reports/excel";
import type { CourierSummary, GuideLiquidation, LiquidationDetail, LiquidationOrder } from "@/services/courierLiquidationsService";
import type { CardSelection } from "./cardFilter";
import {
  CHARGE_KIND_LABEL,
  CHARGE_TYPE_INFO,
  COD_SUBTYPE_LABEL,
  dayLabel,
  daysBadge,
  limaDay,
  orderBucketInfo,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_INFO,
  signedSoles,
  soles,
  STATUS_INFO,
} from "./liquidationFormat";

// FEAT-36 v3 (D14) — Excel de la tabla y PDF (resumen y estado de cuenta de una guía), armados en el navegador.

const MONEY = '"S/" #,##0.00';
const r2 = (value: number) => Math.round(value * 100) / 100;

/** FEAT-39 T5: el margen del envío se exporta (solo en el Excel interno) con Finanzas o VIEW_SHIPPING_COSTS. */
export interface ShippingExportOptions {
  canSeeShippingCosts?: boolean;
}
/** Costo del pedido en el estado de cuenta: el de T5 si lo manda ms-courier (marcado estimado o sin tarifa); si no, la suma de siempre. */
// La suma de siempre: sin la parte del viaje (tiene su línea «Viaje») ni lo estimado de pedidos en camino.
const orderCostText = (o: LiquidationOrder) => {
  if (o.deliveryCostSource === "sin_tarifa") return "Sin tarifa";
  const total = soles((o.deliveryCost ?? 0) + o.failedCost + o.returnCost + o.commission);
  return o.returnCostEstimated ? `${total} (estimado)` : total;
};

/** Excel: una fila por guía con el desglose de costos (spec §10.2). */
export function guidesWorkbookSpec(
  guides: GuideLiquidation[],
  filters: Array<[string, string]>,
  generatedBy: string,
  { canSeeShippingCosts = false, card = null }: ShippingExportOptions & { card?: CardSelection | null } = {},
): WorkbookSpec {
  // FEAT-39 T5: solo si ms-courier ya los manda.
  const withCharged = guides.some((g) => g.envioCobradoClientes !== undefined);
  const withMargin = canSeeShippingCosts && guides.some((g) => g.margenEnvio !== undefined);
  const sheet: SheetSpec = {
    name: "Liquidaciones",
    columns: [
      { header: "Nº guía", key: "guia", width: 16 },
      { header: "Courier", key: "courier", width: 22 },
      { header: "Tipo", key: "tipo", width: 16 },
      { header: "Subtipo", key: "subtipo", width: 14 },
      { header: "Fecha", key: "fecha", width: 12 },
      { header: "Pedidos", key: "pedidos", width: 9 },
      { header: "Entregados", key: "entregados", width: 11 },
      { header: "En agencia", key: "agencia", width: 11 },
      { header: "Rechazados", key: "rechazados", width: 11 },
      { header: "COD bruto", key: "cod_bruto", width: 13, numFmt: MONEY },
      { header: "Adelantos", key: "adelantos", width: 13, numFmt: MONEY },
      { header: "COD neto", key: "cod_neto", width: 13, numFmt: MONEY },
      { header: "Costo entregas", key: "costos_entregas", width: 14, numFmt: MONEY },
      { header: "Entregas reasignadas", key: "costos_reasignadas", width: 14, numFmt: MONEY },
      { header: "Costo fallos", key: "costos_fallos", width: 13, numFmt: MONEY },
      { header: "Comisión COD", key: "costos_comision", width: 13, numFmt: MONEY },
      { header: "Almacenaje", key: "costos_almacenaje", width: 13, numFmt: MONEY },
      { header: "Retorno", key: "costos_retorno", width: 13, numFmt: MONEY },
      { header: "Otros", key: "costos_otros", width: 13, numFmt: MONEY },
      { header: "Costos total", key: "costos_total", width: 13, numFmt: MONEY },
      { header: "Neto", key: "neto", width: 13, numFmt: MONEY },
      { header: "Cobrado", key: "cobrado", width: 13, numFmt: MONEY },
      { header: "Saldo", key: "saldo", width: 13, numFmt: MONEY },
      ...(withCharged ? [{ header: "Envío cobrado a clientes", key: "envio_cobrado", width: 14, numFmt: MONEY }] : []),
      ...(withMargin ? [{ header: "Margen envío", key: "margen_envio", width: 13, numFmt: MONEY }] : []),
      { header: "Estado", key: "estado", width: 14 },
      { header: "Días", key: "dias", width: 9 },
      { header: "Vence", key: "vence", width: 12 },
      { header: "Liquidado el", key: "liquidado", width: 12 },
      // Con una tarjeta filtrando, cuánto aporta cada guía: la columna suma el monto de la tarjeta.
      ...(card ? [{ header: `${card.label}${card.unit === "pedidos" ? " (pedidos)" : ""}`, key: "tarjeta", width: 26, ...(card.unit === "soles" ? { numFmt: MONEY } : {}) }] : []),
    ],
    rows: guides.map((g) => ({
      ...(card ? { tarjeta: card.amounts.get(g.guideId) ?? 0 } : {}),
      guia: g.guideNumber,
      courier: g.courierName,
      tipo: CHARGE_TYPE_INFO[g.chargeType].short,
      subtipo: g.chargeType === "A" ? COD_SUBTYPE_LABEL[g.codSubtype] : "—",
      fecha: dayLabel(g.dispatchDate),
      pedidos: g.counts.total,
      entregados: g.counts.entregado,
      agencia: g.counts.en_agencia,
      rechazados: g.counts.fallido + g.counts.reasignado,
      cod_bruto: r2(g.codBruto),
      adelantos: r2(g.adelantos),
      cod_neto: r2(g.codNeto),
      costos_entregas: r2(g.costs.entregas),
      costos_reasignadas: r2(g.costs.entregaReasignada),
      costos_fallos: r2(g.costs.fallos),
      costos_comision: r2(g.costs.comision),
      costos_almacenaje: r2(g.costs.almacenaje),
      costos_retorno: r2(g.costs.retorno),
      costos_otros: r2(g.costs.otros),
      costos_total: r2(g.costs.total),
      neto: r2(g.neto),
      cobrado: r2(g.cobrado),
      saldo: r2(g.saldo),
      ...(withCharged ? { envio_cobrado: g.envioCobradoClientes === undefined ? null : r2(g.envioCobradoClientes) } : {}),
      ...(withMargin ? { margen_envio: g.margenEnvio === null || g.margenEnvio === undefined ? null : r2(g.margenEnvio) } : {}),
      estado: STATUS_INFO[g.status].label,
      dias: daysBadge(g).text,
      vence: dayLabel(g.dueDate),
      liquidado: dayLabel(g.liquidatedAt),
    })),
  };
  return { title: "Liquidaciones COD por courier", filters, generatedBy, sheets: [sheet] };
}

/** PDF resumen de la tabla: totales por courier y las guías del período (spec §10.2). */
export function guidesSummaryPdfSpec(guides: GuideLiquidation[], couriers: CourierSummary[], period: { from: string; to: string }): PdfDocSpec {
  const byCourier = new Map<string, GuideLiquidation[]>();
  for (const g of guides) byCourier.set(g.courierName, [...(byCourier.get(g.courierName) ?? []), g]);
  const totals = [...byCourier.entries()].map(([name, list]) => {
    const score = couriers.find((c) => c.courierName === name)?.score;
    return [
      name,
      score ? { ok: "Confiable", var: "Variable", bad: "Problemático" }[score] : "—",
      list.length,
      soles(list.reduce((s, g) => s + g.codNeto, 0)),
      soles(list.reduce((s, g) => s + g.costs.total, 0)),
      signedSoles(list.reduce((s, g) => s + g.neto, 0)),
      signedSoles(list.reduce((s, g) => s + g.cobrado, 0)),
      signedSoles(list.filter((g) => g.status !== "incobrable").reduce((s, g) => s + g.saldo, 0)),
    ];
  });
  return {
    title: "Liquidaciones COD por courier",
    number: `${dayLabel(period.from)} – ${dayLabel(period.to)}`,
    meta: [
      ["Período", `${dayLabel(period.from)} al ${dayLabel(period.to)}`],
      ["Guías", String(guides.length)],
      ["Saldo a favor del negocio", soles(guides.filter((g) => g.saldo > 0 && g.status !== "incobrable").reduce((s, g) => s + g.saldo, 0))],
      ["Flete por pagar a couriers", soles(guides.filter((g) => g.saldo < 0 && g.status !== "incobrable").reduce((s, g) => s - g.saldo, 0))],
    ],
    tables: [
      {
        title: "Totales por courier",
        head: ["Courier", "Score", "Guías", "COD neto", "Costos", "Neto", "Cobrado", "Saldo"],
        rows: totals,
        align: ["left", "left", "right", "right", "right", "right", "right", "right"],
      },
      {
        title: "Guías",
        head: ["Guía", "Fecha", "Courier", "Tipo", "Pedidos", "COD neto", "Costos", "Neto", "Saldo", "Estado"],
        rows: guides.map((g) => [
          g.guideNumber,
          dayLabel(g.dispatchDate),
          g.courierName,
          CHARGE_TYPE_INFO[g.chargeType].short,
          g.counts.total,
          g.chargeType === "A" ? soles(g.codNeto) : "—",
          soles(g.costs.total),
          signedSoles(g.neto),
          signedSoles(g.saldo),
          STATUS_INFO[g.status].label,
        ]),
        align: ["left", "left", "left", "left", "right", "right", "right", "right", "right", "left"],
      },
    ],
    note: "Incluye las guías abiertas de los últimos 60 días anteriores al período y las que se liquidaron en él.",
    landscape: true,
    fileName: `liquidaciones-courier-${period.from}-${period.to}`,
  };
}

/** Sin el emoji del comienzo: la fuente del PDF no lo dibuja. */
const plain = (label: string) => label.replace(/^[^\p{L}]+/u, "");

/** PDF «estado de cuenta» de una guía para mandarle al courier (spec §10.2). */
export function guideStatementPdfSpec(detail: LiquidationDetail): PdfDocSpec {
  const g = detail.liquidation;
  const direction = g.chargeType === "C" ? "Sin movimiento (prepagado)" : g.neto >= 0 && g.chargeType === "A" ? "El courier rinde al negocio" : "El negocio paga al courier";
  return {
    title: "Estado de cuenta de liquidación",
    number: g.guideNumber,
    date: dayLabel(g.dispatchDate),
    meta: [
      ["Courier", g.courierName],
      ["Tipo de cobro", `${CHARGE_TYPE_INFO[g.chargeType].short}${g.chargeType === "A" ? ` · ${COD_SUBTYPE_LABEL[g.codSubtype].replace(/ \(.*/, "")}` : ""}`],
      ["Pedidos", String(g.counts.total)],
      ["Estado", STATUS_INFO[g.status].label],
      ["Vence", dayLabel(g.dueDate)],
      ["Dirección del pago", direction],
    ],
    tables: [
      {
        title: "Pedidos",
        head: ["Pedido", "Cliente", "Destino", "Estado", "Total", "Adelanto", "A cobrar", "Costo"],
        rows: detail.orders.map((o) => [
          o.orderNumber,
          o.customerName ?? "—",
          [o.district, o.province].filter(Boolean).join(", ") || "—",
          o.otherGuide ? `En la guía ${o.otherGuide}` : plain(orderBucketInfo(o).label),
          soles(o.total),
          o.paidToBusiness ? soles(o.paidToBusiness) : "—",
          o.cobrar || o.porCobrar ? soles(o.cobrar || o.porCobrar) : "—",
          orderCostText(o),
        ]),
        align: ["left", "left", "left", "left", "right", "right", "right", "right"],
      },
      {
        title: "Desglose de costos",
        head: ["Concepto", "Monto"],
        rows: g.costLines.length ? g.costLines.map((l) => [plain(l.label), signedSoles(l.amount)]) : [["Sin costos", soles(0)]],
        align: ["left", "right"],
      },
      {
        title: "Pagos",
        head: ["Fecha", "Método", "Nº operación", "Monto", "Estado", "Observaciones"],
        rows: detail.payments.length
          ? detail.payments.map((p) => [
              dayLabel(p.paymentDate),
              PAYMENT_METHOD_LABEL[p.method],
              p.reference ?? "—",
              soles(p.amount),
              plain(PAYMENT_STATUS_INFO[p.status].label),
              p.observations ?? (p.hasProof ? "Con comprobante" : ""),
            ])
          : [["—", "Sin pagos registrados", "", "", "", ""]],
        align: ["left", "left", "left", "right", "left", "left"],
      },
      ...(detail.charges.length
        ? [
            {
              title: "Cargos manuales",
              head: ["Fecha", "Tipo", "Concepto", "Monto", "Estado"],
              rows: detail.charges.map((c) => [
                dayLabel(limaDay(c.createdAt)),
                CHARGE_KIND_LABEL[c.kind],
                c.concept,
                signedSoles(c.amount),
                c.voidedAt ? "Anulado" : "Vigente",
              ]),
              align: ["left", "left", "left", "right", "left"] as Array<"left" | "right">,
            },
          ]
        : []),
    ],
    foot: [
      ...(g.chargeType === "A"
        ? ([
            ["COD bruto", soles(g.codBruto)],
            ["Adelantos", g.adelantos ? `-${soles(g.adelantos)}` : soles(0)],
            ["COD neto", soles(g.codNeto)],
          ] as Array<[string, string]>)
        : []),
      ["Costos del courier", `-${soles(g.costs.total)}`],
      ["Neto", signedSoles(g.neto)],
      ["Cobrado / pagado", signedSoles(g.cobrado)],
      ["Saldo pendiente", signedSoles(g.saldo)],
    ],
    note:
      g.chargeType === "C"
        ? "Guía prepagada: los costos se pagaron al registrar el envío."
        : "Saldo positivo: el courier debe rendirlo al negocio. Saldo negativo: el negocio le debe el flete al courier.",
    fileName: `estado-de-cuenta-${g.guideNumber}`,
  };
}

import type { LiquidationOrder } from "@/services/courierLiquidationsService";
import { dateTimeLabel, orderPlace, soles } from "./liquidationFormat";

/** «👁 Ver» de un pedido de la guía: resumen de solo lectura con lo que ya trae el detalle. Nunca muestra la clave de recojo. */
export function OrderSummary({ o }: { o: LiquidationOrder }) {
  const statusText = (status: string | null) => status && status.replace(/_/g, " ");
  const money = (amount: number) => (amount > 0 ? soles(amount) : null);
  const groups: Array<{ title: string; rows: Array<[label: string, value: string | null]> }> = [
    {
      title: "Cliente",
      rows: [
        ["Nombre", o.customerName ?? "—"],
        ["Teléfono", o.customerPhone ?? "—"],
        ["Distrito", orderPlace(o)],
        ["Dirección", o.address ?? "—"],
        ["Agencia", o.agencyName],
      ],
    },
    {
      title: "Cobro",
      rows: [
        ["Total del pedido", soles(o.total)],
        ["Envío", money(o.shippingTotal)],
        ["Pagado al negocio", money(o.paidToBusiness)],
        ["Falta cobrar", money(o.porCobrar)],
        ["Cobró el courier", money(o.cobrar)],
        ["Costo de entrega", o.deliveryCost === null ? "Sin tarifa" : money(o.deliveryCost)],
        ["Costo del fallo", money(o.failedCost)],
        ["Costo de retorno", o.returnCost > 0 && o.returnCostEstimated ? `${soles(o.returnCost)} (estimado)` : money(o.returnCost)],
        ["Comisión", money(o.commission)],
      ],
    },
    {
      title: "Seguimiento",
      rows: [
        ["Estado", statusText(o.status)],
        ["Shalom", statusText(o.shalomStatus)],
        ["Olva", statusText(o.olvaStatus)],
        ["Entregado el", o.deliveredAt && dateTimeLabel(o.deliveredAt)],
        ["Rechazado el", o.rejectedAt && dateTimeLabel(o.rejectedAt)],
        ["Motivo", o.cancellationReason],
        ["Clave de recojo", o.hasShippingKey ? (o.pickupKeySentAt ? `Enviada el ${dateTimeLabel(o.pickupKeySentAt)}` : "No enviada") : null],
      ],
    },
  ];
  return (
    <div
      role="region"
      aria-label={`Detalle del pedido ${o.orderNumber}`}
      className="w-full space-y-2 rounded-md border border-border bg-card px-2.5 py-2 text-[11px] text-foreground"
    >
      <ul className="space-y-1">
        {(o.items ?? []).map((item, i) => (
          <li key={`${item.name}-${i}`} className="flex justify-between gap-2 rounded-[5px] border border-border px-2 py-1">
            <span className="min-w-0 break-words font-medium">{item.name ?? "Producto"}</span>
            <span className="shrink-0 font-bold text-[#027778] dark:text-teal-300">×{item.quantity}</span>
          </li>
        ))}
        {!o.items?.length && <li className="text-muted-foreground">Sin productos.</li>}
      </ul>
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
        {groups.map((group) => (
          <div key={group.title}>
            <p className="mb-0.5 text-[9px] font-semibold uppercase tracking-[.04em] text-muted-foreground">{group.title}</p>
            <dl className="space-y-0.5">
              {group.rows
                .filter(([, value]) => value)
                .map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-2">
                    <dt className="shrink-0 text-muted-foreground">{label}</dt>
                    <dd className="min-w-0 break-words text-right font-semibold">{value}</dd>
                  </div>
                ))}
            </dl>
          </div>
        ))}
      </div>
    </div>
  );
}

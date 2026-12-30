"use client";

import type { ProductRetirementCheck, RetirementOrder } from "@/services/productRemovalService";

const MAX_LISTED = 8;
const units = (value: number) => value.toLocaleString("es-PE");
const PAYMENT_LABEL: Record<RetirementOrder["payment"], string> = {
  pagado: "pagado",
  parcial: "pago parcial",
  por_validar: "pago por validar",
  sin_pago: "sin pagos",
};

/** Le queda algo que dar de baja (o un pedido que lo reserva). */
export function hasStockLeft(check: ProductRetirementCheck | null): check is ProductRetirementCheck {
  return Boolean(check && (check.stock.length > 0 || check.orders.some((order) => !order.legacy)));
}

/** Pedidos sin pagos cuya reserva se libera si el usuario lo confirma. */
export const releasableOrders = (check: ProductRetirementCheck) => check.orders.filter((order) => !order.blocks && !order.legacy);

function OrderList({ orders, detail }: { orders: RetirementOrder[]; detail?: boolean }) {
  return (
    <ul className="list-disc space-y-0.5 pl-5 text-sm">
      {orders.slice(0, MAX_LISTED).map((order) => (
        <li key={order.orderId}>
          {order.orderNumber ?? "Pedido sin número"}
          {detail ? ` · ${order.shipped ? "en guía o en camino" : PAYMENT_LABEL[order.payment]}` : ""}
        </li>
      ))}
      {orders.length > MAX_LISTED ? <li>y {units(orders.length - MAX_LISTED)} más</li> : null}
    </ul>
  );
}

/** Stock real que le queda al producto, los pedidos que impiden darlo de baja y la confirmación de los que se liberan. */
export default function ProductRetirementPanel({ check, confirmed, onConfirm, disabled }: {
  check: ProductRetirementCheck;
  confirmed: boolean;
  onConfirm: (next: boolean) => void;
  disabled: boolean;
}) {
  const blocking = check.orders.filter((order) => order.blocks);
  const releasable = releasableOrders(check);
  const byWarehouse = new Map<string, { name: string; physical: number }>();
  for (const row of check.stock) {
    const current = byWarehouse.get(row.inventoryId) ?? { name: row.inventoryName, physical: 0 };
    byWarehouse.set(row.inventoryId, { ...current, physical: current.physical + row.physical });
  }
  return (
    <div className="space-y-3 rounded-md border p-3">
      <div className="text-sm">
        <p className="font-medium">Todavía tiene {units(check.physical)} u en físico y {units(check.reserved)} u reservadas.</p>
        {byWarehouse.size > 1 ? (
          <p className="text-muted-foreground">{[...byWarehouse.values()].map((row) => `${row.name}: ${units(row.physical)} u`).join(" · ")}</p>
        ) : null}
      </div>
      {blocking.length ? (
        <div className="space-y-1">
          <p className="text-sm">
            No se puede dar de baja el stock: {blocking.length === 1 ? "este pedido tiene pagos o ya salió" : `estos ${units(blocking.length)} pedidos tienen pagos o ya salieron`}.
          </p>
          <OrderList orders={blocking} detail />
        </div>
      ) : null}
      {check.blockers.length ? (
        <div className="space-y-1">
          <p className="text-sm">{blocking.length ? "Además:" : "No se puede dar de baja el stock:"}</p>
          <ul className="list-disc pl-5 text-sm">{check.blockers.map((reason) => <li key={reason}>{reason}</li>)}</ul>
        </div>
      ) : null}
      {check.canRetire && releasable.length ? (
        <div className="space-y-2">
          <OrderList orders={releasable} />
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={confirmed} disabled={disabled} onChange={(event) => onConfirm(event.target.checked)} />
            Liberar {units(releasable.length)} {releasable.length === 1 ? "pedido" : "pedidos"} sin pagos
          </label>
          <p className="text-xs text-muted-foreground">Se libera la reserva completa de cada pedido, también la de sus otros productos. Los pedidos no se anulan.</p>
        </div>
      ) : null}
    </div>
  );
}

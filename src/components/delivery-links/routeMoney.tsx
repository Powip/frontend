import { Badge } from "@/components/ui/badge";
import {
  DELIVERY_LINK_ORDER_STATUS,
  type DeliveryRouteMoney,
  type DeliveryRouteOrder,
} from "@/services/deliveryLinksService";

export const money = (value: number) =>
  `S/ ${value.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Menos cobrado que lo que debía cobrar (con un céntimo de margen). */
export const isShort = (row: { toCollect: number; collected: number }) =>
  row.toCollect - row.collected > 0.009;

/** Cómo va el efectivo de la ruta, en una línea. Sin cobros no hay nada que decir. */
export function RouteRenditionLine({ route }: { route?: DeliveryRouteMoney }) {
  if (!route || route.collected <= 0) return null;
  if (route.cash <= 0)
    return <>Le pagaron por Yape/Plin a la tienda. No tiene efectivo por rendir.</>;
  const waiting = route.deposits
    .filter((deposit) => deposit.status === "PENDING")
    .reduce((total, deposit) => total + deposit.amount, 0);
  return (
    <>
      {route.toRender > 0 && (
        <>
          <b>Por rendir: {money(route.toRender)}</b>. No se borra aunque el link venza.{" "}
        </>
      )}
      {waiting > 0 && <>Depositó {money(waiting)}. Falta que Finanzas lo valide. </>}
      {route.approved > 0 && <>Rindió {money(route.approved)}, validado por Finanzas.</>}
    </>
  );
}

export function RouteOrderStatus({
  order,
}: {
  order: Pick<DeliveryRouteOrder, "status" | "reviewStatus">;
}) {
  if (order.status === "DELIVERED" && order.reviewStatus === "PENDING")
    return <Badge variant="warning">Entregado · por validar</Badge>;
  const status = DELIVERY_LINK_ORDER_STATUS[order.status];
  return <Badge variant={status?.badge ?? "tag"}>{status?.label ?? order.status}</Badge>;
}

const CODE: Record<DeliveryRouteOrder["code"], { label: string; tone: string }> = {
  used: { label: "Validado", tone: "bg-[#dff7ea] text-[#17663a]" },
  ready: { label: "Activo", tone: "bg-[#ebe7f8] text-[#3f2aa5]" },
  locked: { label: "Bloqueado", tone: "bg-[#fdecec] text-[#b42a22]" },
  missing: { label: "—", tone: "bg-[#f3f5f7] text-[#3f4654]" },
  void: { label: "—", tone: "bg-[#f3f5f7] text-[#3f4654]" },
};

/** La entrega sin código dice más que el código mientras el pedido sigue en ruta. */
const RELEASE: Partial<Record<NonNullable<DeliveryRouteOrder["releaseStatus"]>, { label: string; tone: string }>> = {
  APPROVED: { label: "Liberado", tone: "bg-[#dff7ea] text-[#17663a]" },
  REQUESTED: { label: "Pide liberar", tone: "bg-[#fff3d6] text-[#8a5a00]" },
};

/** El código del cliente solo importa mientras el pedido está en ruta o si ya se usó. */
export function RouteCodePill({ order }: { order: DeliveryRouteOrder }) {
  const release =
    order.status === "ASSIGNED" && order.code !== "used" && order.releaseStatus
      ? RELEASE[order.releaseStatus]
      : undefined;
  const code =
    release ??
    (order.code === "used" || order.status === "ASSIGNED" ? CODE[order.code] : CODE.missing);
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${code?.tone ?? CODE.missing.tone}`}
    >
      {code?.label ?? "—"}
    </span>
  );
}

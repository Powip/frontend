import { shalomRegistrableOrders } from "@/app/operaciones/guias/_components/guideProviderPending";

interface GuideOrder {
  id: string;
  status?: string | null;
  shalomStatus?: string | null;
}

/**
 * FEAT-43 T1 — pedidos de la guía que faltan registrar en Shalom y lo que se haría con los marcados. Los marcados que no
 * están pendientes no se registran ni se quitan; sin ninguno marcado se registran todos, y quitar exige marcar.
 * T1c: un registro vencido también está pendiente; uno sin resultado (`abiertos`) no, hasta que se verifique.
 */
export function pendingOrdersState<T extends GuideOrder>(
  orders: readonly T[],
  selected: ReadonlySet<string>,
  { vencidos, abiertos }: { vencidos?: ReadonlySet<string>; abiertos?: ReadonlySet<string> } = {},
) {
  const active = orders.filter((order) => order.status !== "ANULADO");
  const registrables = new Set(shalomRegistrableOrders(active).map((order) => order.id));
  const pending = active.filter((order) => !abiertos?.has(order.id) && (registrables.has(order.id) || vencidos?.has(order.id)));
  const marked = pending.filter((order) => selected.has(order.id));
  const total = active.length;
  return {
    pending,
    marked,
    toRegister: marked.length > 0 ? marked : pending,
    total,
    departed: total - pending.length - active.filter((order) => abiertos?.has(order.id)).length,
  };
}

/** Los pendientes primero, sin cambiar el orden dentro de cada grupo. */
export function pendingFirst<T extends GuideOrder>(orders: readonly T[], pending: readonly T[]): T[] {
  const ids = new Set(pending.map((order) => order.id));
  return [...orders.filter((order) => ids.has(order.id)), ...orders.filter((order) => !ids.has(order.id))];
}

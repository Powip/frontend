"use client";

import { useQuery } from "@tanstack/react-query";
import { isShalomCourier } from "@/utils/courierNormalizer";
import { leerMarcas, notaMarcado } from "./estadoManual";

interface Order {
  id: string;
  status: string;
  shalomStatus?: string | null;
}

/**
 * «Marcado a mano» en la fila de un pedido de la guía. Todas las filas comparten una sola consulta, que se repite cuando
 * cambia el estado de algún pedido.
 */
export default function NotaMarcado({ order, orders, saldo, courier }: {
  order: Order; orders: readonly Order[]; saldo: number; courier: string | null | undefined;
}) {
  const { data } = useQuery({
    queryKey: ["estado-manual", "marcas", orders.map((o) => `${o.id}:${o.status}`)],
    queryFn: async ({ signal }) => new Map((await leerMarcas(orders.map((o) => o.id), signal)).map((marca) => [marca.orderId, marca])),
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const marca = data?.get(order.id);
  if (!marca || marca.estado !== order.status) return null;
  return (
    <p className="text-xs text-amber-700 dark:text-amber-300" title={marca.marcadoPor ? `Lo marcó ${marca.marcadoPor}` : undefined}>
      {notaMarcado(marca, { shalomStatus: order.shalomStatus, saldo: Number.isFinite(saldo) ? saldo : 0 }, courier, isShalomCourier(courier))}
    </p>
  );
}

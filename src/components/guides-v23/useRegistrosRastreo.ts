import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { isProviderSendableOrder } from "@/app/operaciones/guias/_components/guideProviderPending";
import type { OrderHeader } from "@/interfaces/IOrder";
import { API } from "@/lib/api";
import axiosAuth from "@/lib/axiosAuth";
import { mapWithLimit } from "@/lib/mapWithLimit";
import { isShalomCourier } from "@/utils/courierNormalizer";
import type { RegistroGuia } from "./registros";

export const REGISTROS_RASTREO_KEY = "guia-registros-rastreo";

interface GuiaConPedidos {
  id: string;
  orderIds?: string[];
  orders?: { id: string }[];
}

/**
 * FEAT-43 C2 — registro de Shalom de los pedidos a la vista en Rastreo. La lista de pedidos no trae el vencimiento: se lee
 * del historial de sus guías. Solo los que tienen número y todavía no salieron (al vencer, un despachado vuelve a EN ENVIO).
 * Vale para el número que tiene el pedido ahora; si falla queda vacío y la fila se ve como siempre.
 */
export function useRegistrosRastreo(
  orders: readonly OrderHeader[],
  guides: readonly GuiaConPedidos[],
  active: boolean,
): ReadonlyMap<string, RegistroGuia> {
  const candidatos = useMemo(
    () =>
      active
        ? orders.filter(
            (o) => (isShalomCourier(o.courier) || isShalomCourier(o.shippingOffice)) && !!o.externalTrackingNumber && isProviderSendableOrder(o),
          )
        : [],
    [active, orders],
  );
  const guideIds = useMemo(() => {
    if (candidatos.length === 0) return [];
    const guiaDe = new Map(guides.flatMap((g) => (g.orderIds ?? g.orders?.map((o) => o.id) ?? []).map((id) => [id, g.id] as const)));
    return [...new Set(candidatos.flatMap((o) => guiaDe.get(o.id) ?? []))].sort();
  }, [candidatos, guides]);
  const { data } = useQuery({
    queryKey: [REGISTROS_RASTREO_KEY, guideIds],
    enabled: guideIds.length > 0,
    retry: false,
    staleTime: 60_000,
    queryFn: async ({ signal }) =>
      (
        await mapWithLimit(guideIds, 3, (id) =>
          axiosAuth
            .get<{ registros?: RegistroGuia[] }>(`${API.courier}/shipping-guides/${id}/registros`, { signal, timeout: 15_000 })
            .then((res) => res.data?.registros ?? [])
            .catch(() => []),
        )
      ).flat(),
  });
  return useMemo(() => {
    const numeros = new Map(candidatos.map((o) => [o.id, o.externalTrackingNumber]));
    return new Map(
      (data ?? []).filter((r) => r.estado === "vigente" && !!r.numeroGuia && numeros.get(r.orderId) === r.numeroGuia).map((r) => [r.orderId, r]),
    );
  }, [data, candidatos]);
}

/** El pedido sin los datos de la guía vencida: su número queda en el historial y la fila pide el de la guía nueva. */
export function sinGuiaVencida(order: OrderHeader, registro: RegistroGuia | undefined): OrderHeader {
  if (!registro?.vencidoEn) return order;
  return { ...order, externalTrackingNumber: null, shippingCode: null, shippingKey: null, hasShippingKey: false, trackingUrl: null };
}

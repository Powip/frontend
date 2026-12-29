import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { isProviderSendableOrder } from "@/app/operaciones/guias/_components/guideProviderPending";
import { useAuth } from "@/contexts/AuthContext";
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

/**
 * Pedidos cuya guía de Shalom venció, de toda la empresa en una consulta: el Excel y el filtro de estado usan la lista entera,
 * no solo la página a la vista. `cargando` frena el Excel; si la consulta falla, queda lo que diga cada página.
 */
export function useGuiasVencidas(
  orders: readonly OrderHeader[],
  active: boolean,
): { vencidas: ReadonlySet<string>; cargando: boolean } {
  const { auth } = useAuth();
  const companyId = auth?.company?.id;
  const { data, isLoading } = useQuery({
    queryKey: [REGISTROS_RASTREO_KEY, "vencidos", companyId],
    enabled: active && !!companyId,
    retry: false,
    staleTime: 60_000,
    queryFn: async ({ signal }) =>
      (
        await axiosAuth.get<{ vencidos?: { orderId: string; numeroGuia: string }[] }>(
          `${API.courier}/shipping-guides/registros/vencidos`,
          { signal, timeout: 15_000 },
        )
      ).data?.vencidos ?? [],
  });
  const vencidas = useMemo(() => {
    const numeros = new Map((active ? (data ?? []) : []).map((v) => [v.orderId, v.numeroGuia]));
    return new Set(
      numeros.size === 0
        ? []
        : orders
            .filter((o) => !!o.externalTrackingNumber && numeros.get(o.id) === o.externalTrackingNumber && isProviderSendableOrder(o))
            .map((o) => o.id),
    );
  }, [active, data, orders]);
  return { vencidas, cargando: isLoading };
}

/** El pedido sin los datos de la guía vencida: su número queda en el historial y la fila pide el de la guía nueva. */
export function sinGuiaVencida(order: OrderHeader, vencida: boolean): OrderHeader {
  if (!vencida) return order;
  return { ...order, externalTrackingNumber: null, shippingCode: null, shippingKey: null, hasShippingKey: false, trackingUrl: null };
}

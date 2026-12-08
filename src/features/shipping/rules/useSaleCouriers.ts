"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { listSaleCouriers } from "../shippingService";
import { isSaleCouriersResponse } from "./saleShipping";

/**
 * FEAT-39 T6 (6.1, C1) — los couriers que la venta puede elegir en esa tienda y canal, con su tipo de entrega efectivo.
 * Sin tienda no consulta. Si falla (error, timeout de 8 s, 404 de un ms-courier anterior a T6 o una respuesta con otra
 * forma) no se reintenta: Registrar venta usa la lista de respaldo (`useCompanyCouriers`) y sigue vendiendo.
 *
 * - `data`: la última lista recibida (al cambiar de canal queda la anterior hasta que llega la nueva).
 * - `fresh`: `data` es la de la tienda y el canal de ahora.
 */
export function useSaleCouriers(companyId: string | undefined, storeId: string | null | undefined, channelId?: string | null) {
  const enabled = !!companyId && !!storeId;
  const query = useQuery({
    queryKey: ["sale-couriers", companyId, storeId, channelId ?? null],
    queryFn: async ({ signal }) => {
      const data = await listSaleCouriers(companyId!, storeId!, channelId ?? null, signal);
      if (!isSaleCouriersResponse(data)) throw new Error("Respuesta inesperada de sale-couriers");
      return data;
    },
    enabled,
    staleTime: 60_000,
    retry: false,
    placeholderData: keepPreviousData,
  });

  const failed = enabled && query.isError;
  const data = enabled && !failed ? (query.data ?? null) : null;
  const fresh = !!data && !query.isPlaceholderData;
  return { enabled, data, fresh, loading: enabled && !failed && !fresh, failed };
}

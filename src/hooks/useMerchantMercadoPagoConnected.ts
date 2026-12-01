"use client";

import { useQuery } from "@tanstack/react-query";
import { MERCHANT_MP_UUID } from "@/lib/merchantMercadoPago";
import { getMerchantMercadoPagoConnection } from "@/services/merchantMercadoPagoService";

export interface MerchantMercadoPagoConnectedOptions {
  token: string | undefined;
  actorId: string | undefined;
  companyId: string | undefined;
  storeIds: string[];
  /** Only companies that Ventas lists for Mercado Pago may ask for connections. */
  enabled: boolean;
}

/**
 * True when at least one store of the company has its Mercado Pago account
 * connected. A store whose query fails never counts as connected.
 */
export function useMerchantMercadoPagoConnected({
  token,
  actorId,
  companyId,
  storeIds,
  enabled,
}: MerchantMercadoPagoConnectedOptions): boolean {
  const stores = storeIds.filter((id) => MERCHANT_MP_UUID.test(id)).sort();
  const active = Boolean(enabled && token && companyId && stores.length);
  const query = useQuery({
    queryKey: ["merchant-mp-connected", actorId ?? null, companyId ?? null, stores],
    queryFn: async ({ signal }) => {
      const results = await Promise.allSettled(
        stores.map((id) => getMerchantMercadoPagoConnection(id, token as string, signal)),
      );
      return results.some((result) => result.status === "fulfilled" && result.value.connected);
    },
    enabled: active,
    // Every visit asks again, so connecting or disconnecting shows without signing out.
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  return active && !query.isError && query.data === true;
}

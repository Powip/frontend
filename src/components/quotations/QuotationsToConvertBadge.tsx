"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { listQuotations } from "@/services/quotationService";

/** Cotizaciones confirmadas por el cliente que esperan pasar a venta («Por convertir»). */
export function QuotationsToConvertBadge() {
  const { auth, selectedStoreId } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ["quotations", "por-convertir-count", selectedStoreId ?? null];
  const { data } = useQuery({
    queryKey,
    enabled: Boolean(auth?.accessToken && selectedStoreId),
    staleTime: 60_000,
    refetchInterval: 120_000,
    queryFn: async () => {
      try {
        const result = await listQuotations({
          tab: "POR_CONVERTIR",
          page: 1,
          limit: 1,
          storeId: selectedStoreId as string,
        });
        return result.summary?.porConvertir ?? 0;
      } catch {
        return 0;
      }
    },
  });
  useEffect(() => {
    const refresh = () =>
      void queryClient.invalidateQueries({ queryKey: ["quotations", "por-convertir-count"] });
    window.addEventListener("quotations:changed", refresh);
    return () => window.removeEventListener("quotations:changed", refresh);
  }, [queryClient]);
  const total = data ?? 0;
  if (total <= 0) return null;
  return (
    <span
      role="status"
      aria-label={`${total} cotizaciones por convertir`}
      title={`${total} cotizaciones por convertir`}
      className="ml-auto shrink-0 rounded-full bg-primary px-1.5 text-[10px] font-semibold leading-4 text-primary-foreground"
    >
      {total > 99 ? "99+" : total}
    </span>
  );
}

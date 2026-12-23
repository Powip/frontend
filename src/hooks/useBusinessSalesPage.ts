import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { getBusinessSalesPage, type BusinessSalesPage, type BusinessSalesQuery } from "@/services/businessSalesService";

type SalesSummary = Pick<BusinessSalesPage, "counts" | "kpis" | "metadata" | "totalsHidden">;

/**
 * El resumen (tarjetas, pestañas y opciones de los filtros) depende solo de las tiendas y del período, y es lo más
 * pesado de la consulta. Al cambiar de página, pestaña, filtro o búsqueda se reutiliza el último durante este tiempo.
 */
const SUMMARY_TTL_MS = 60_000;

export function useBusinessSalesPage(storeIds: readonly string[], query: BusinessSalesQuery) {
  const { auth } = useAuth();
  const companyId = auth?.company?.id;
  const userId = auth?.user?.id;
  const ids = [...new Set(storeIds)].sort();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState(query.search ?? "");
  const isDebouncing = search !== (query.search ?? "");
  // Al volver a entrar a la pantalla el resumen se pide de nuevo: pudo registrarse una venta en otra.
  const [openedAt] = useState(() => Date.now());
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.search ?? ""), 350);
    return () => clearTimeout(timer);
  }, [query.search]);
  useEffect(() => {
    const changed = (event: Event) => {
      if ((event as CustomEvent<{ companyId?: string }>).detail?.companyId === companyId) {
        // Primero el resumen: la página que se vuelve a pedir tiene que traerlo nuevo.
        void queryClient.invalidateQueries({ queryKey: ["business-sales", "summary", companyId] });
        void queryClient.invalidateQueries({ queryKey: ["business-sales", "page", companyId] });
      }
    };
    window.addEventListener("commercial-leads:changed", changed);
    return () => window.removeEventListener("commercial-leads:changed", changed);
  }, [companyId, queryClient]);
  const filters = { ...query, search };
  const summaryKey = ["business-sales", "summary", companyId, userId, ids, query.kpiDateFrom ?? "", query.kpiDateTo ?? ""];
  const result = useQuery({
    queryKey: ["business-sales", "page", companyId, userId, ids, filters],
    queryFn: async ({ signal }): Promise<BusinessSalesPage> => {
      const saved = queryClient.getQueryState<SalesSummary>(summaryKey);
      const reusable = saved?.data && !saved.isInvalidated && saved.dataUpdatedAt >= openedAt &&
        Date.now() - saved.dataUpdatedAt < SUMMARY_TTL_MS ? saved.data : null;
      if (reusable) return { ...await getBusinessSalesPage(ids, { ...filters, includeSummary: false }, signal), ...reusable };
      const page = await getBusinessSalesPage(ids, filters, signal);
      // Una respuesta cancelada pudo calcularse antes del último cambio: no se guarda.
      if (!signal.aborted) {
        const { counts, kpis, metadata, totalsHidden } = page;
        queryClient.setQueryData<SalesSummary>(summaryKey, { counts, kpis, metadata, totalsHidden });
      }
      return page;
    },
    enabled: !!companyId && !!userId && ids.length > 0 && !isDebouncing,
    staleTime: 30_000,
    retry: false,
  });
  return { ...result, data: isDebouncing ? undefined : result.data, isDebouncing };
}

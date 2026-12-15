import { useContext } from "react";
import { QueryClient, QueryClientContext, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import type { LabelTemplatesResponse } from "@/lib/order-labels/types";
import { fetchLabelTemplates } from "@/services/orderLabelsService";

export const orderLabelsKeys = {
  all: ["order-labels"] as const,
  templates: (companyId: string) => ["order-labels", "templates", companyId] as const,
};

export function labelTemplatesQuery(companyId: string) {
  return {
    queryKey: orderLabelsKeys.templates(companyId),
    // Sin pasarle el contexto de React Query: `fetchLabelTemplates` no recibe argumentos (la empresa sale de la sesión).
    queryFn: () => fetchLabelTemplates(),
    staleTime: 60_000,
  };
}

// Solo para que `useQuery` no lance sin QueryClientProvider (pantallas y tests que renderizan sin él); con `enabled: false`
// nunca pide nada.
const DETACHED_CLIENT = new QueryClient();

export function useLabelTemplates(): UseQueryResult<LabelTemplatesResponse> {
  const { auth } = useAuth();
  const companyId = auth?.company?.id ?? null;
  const client = useContext(QueryClientContext);
  return useQuery({ ...labelTemplatesQuery(companyId ?? ""), enabled: Boolean(client && companyId) }, client ?? DETACHED_CLIENT);
}

/** `false` mientras carga, si falla, con la bandera apagada o sin QueryClientProvider: las pantallas imprimen como hoy. */
export function useOrderLabelsEnabled(): boolean {
  return useLabelTemplates().data?.enabled === true;
}

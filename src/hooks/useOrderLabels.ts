import { useContext } from "react";
import { QueryClient, QueryClientContext, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import type { LabelTemplatesResponse } from "@/lib/order-labels/types";
import { tokenStore } from "@/lib/tokenStore";
import { fetchLabelTemplates } from "@/services/orderLabelsService";

export const orderLabelsKeys = {
  all: ["order-labels"] as const,
  /** Prefijo de las plantillas de todas las empresas: invalidarlo alcanza a la clave de cada una. */
  templatesAll: ["order-labels", "templates"] as const,
  templates: (companyId: string) => ["order-labels", "templates", companyId] as const,
  /** Los diseños predeterminados de POWIP: iguales para toda empresa. */
  defaults: ["order-labels", "defaults"] as const,
  sampleOrders: (companyId: string) => ["order-labels", "sample-orders", companyId] as const,
};

export function labelTemplatesQuery(companyId: string) {
  return {
    queryKey: orderLabelsKeys.templates(companyId),
    // Sin pasarle el contexto de React Query: `fetchLabelTemplates` no recibe argumentos (la empresa sale de la sesión).
    // Por eso, si la sesión ya es de otra empresa que la de la clave, se corta sin pedir nada: lo que llegara se
    // guardaría en la caché bajo la clave de la empresa anterior.
    queryFn: async () => {
      if (tokenStore.companyId() !== companyId) throw new Error("La sesión cambió de empresa");
      return fetchLabelTemplates();
    },
    staleTime: 60_000,
    // La app apaga esto por defecto (QueryProvider). Aquí va prendido: si en otra pestaña u otra PC se guardó una
    // plantilla, lo que se muestra fuera del modal de impresión (la columna «Etiqueta de despacho» de Preparados,
    // Couriers y Tarifas, Tiendas) se pone al día al volver a la pestaña. Con menos de 60 s no pide nada.
    refetchOnWindowFocus: true,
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

/**
 * `false` mientras carga, sin datos o si la primera carga falla; si una recarga posterior falla, conserva el último
 * valor del servidor para esa empresa. También `false` con la bandera apagada o sin QueryClientProvider: las
 * pantallas imprimen como hoy.
 */
export function useOrderLabelsEnabled(): boolean {
  return useLabelTemplates().data?.enabled === true;
}

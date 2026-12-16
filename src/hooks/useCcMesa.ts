import { useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getMesaCc, type MesaFilters, type MesaResponse } from "@/services/atencionClienteService";

/** CRM v16 fase 5: cola agrupada de la Mesa de la caller (Gestión COD). */
export function useCcMesa(filters: MesaFilters, enabled = true) {
  const { auth } = useAuth();
  const queryClient = useQueryClient();
  const companyId = auth?.company?.id;
  useEffect(() => {
    const changed = (event: Event) => {
      if (!companyId || (event as CustomEvent<{ companyId?: string }>).detail?.companyId !== companyId) return;
      void queryClient.invalidateQueries({ queryKey: ["cc-mesa"] });
    };
    window.addEventListener("commercial-leads:changed", changed);
    return () => window.removeEventListener("commercial-leads:changed", changed);
  }, [companyId, queryClient]);
  return useQuery<MesaResponse>({
    queryKey: ["cc-mesa", companyId, auth?.user?.id, filters],
    queryFn: ({ signal }) => getMesaCc(filters, signal),
    enabled: enabled && !!auth?.accessToken && filters.storeIds.length > 0,
    retry: false,
    refetchInterval: 30_000,
    staleTime: 15_000,
    placeholderData: (prev) => prev,
  });
}

const VISTA_KEY = "powip:cc-cod-vista";
export type CcCodVista = "mesa" | "lista";

/** «Mesa de trabajo | Lista (como hoy)»: se recuerda por usuario; de fábrica, la Mesa. */
export function readCcCodVista(userId?: string | null): CcCodVista {
  if (typeof window === "undefined") return "mesa";
  try {
    return window.localStorage.getItem(`${VISTA_KEY}:${userId ?? "anon"}`) === "lista" ? "lista" : "mesa";
  } catch {
    return "mesa";
  }
}

export function saveCcCodVista(userId: string | null | undefined, vista: CcCodVista) {
  try {
    window.localStorage.setItem(`${VISTA_KEY}:${userId ?? "anon"}`, vista);
  } catch {
    /* almacenamiento bloqueado: la vista vale solo en esta visita */
  }
}

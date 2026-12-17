import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import {
  getMesaCc,
  getMesaCcAcceso,
  type MesaFilters,
  type MesaResponse,
} from "@/services/atencionClienteService";

/**
 * Mesa de trabajo en prueba: true solo si ms-ventas la abre para esta cuenta (GET /atencion-al-cliente/mesa/acceso).
 * Mientras carga, si falla o responde que no, queda en false y Gestión COD sigue con la lista de siempre.
 */
export function useCcMesaAcceso(): boolean {
  const { auth } = useAuth();
  const query = useQuery<boolean>({
    queryKey: ["cc-mesa-acceso", auth?.user?.id],
    queryFn: ({ signal }) => getMesaCcAcceso(signal),
    enabled: !!auth?.accessToken,
    retry: false,
    staleTime: 5 * 60_000,
  });
  return query.data === true;
}

/** CRM v16 fase 5: cola agrupada de la Mesa de la caller (Gestión COD). */
export function useCcMesa(filters: MesaFilters, enabled = true) {
  const { auth } = useAuth();
  const queryClient = useQueryClient();
  const companyId = auth?.company?.id;
  const acceso = useCcMesaAcceso();
  useEffect(() => {
    const changed = (event: Event) => {
      if (
        !companyId ||
        (event as CustomEvent<{ companyId?: string }>).detail?.companyId !== companyId
      )
        return;
      void queryClient.invalidateQueries({ queryKey: ["cc-mesa"] });
    };
    window.addEventListener("commercial-leads:changed", changed);
    return () => window.removeEventListener("commercial-leads:changed", changed);
  }, [companyId, queryClient]);
  return useQuery<MesaResponse>({
    queryKey: ["cc-mesa", companyId, auth?.user?.id, filters],
    queryFn: ({ signal }) => getMesaCc(filters, signal),
    enabled: enabled && acceso && !!auth?.accessToken && filters.storeIds.length > 0,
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
    return window.localStorage.getItem(`${VISTA_KEY}:${userId ?? "anon"}`) === "lista"
      ? "lista"
      : "mesa";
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

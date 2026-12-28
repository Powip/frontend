import { useAuth } from "@/contexts/AuthContext";
import { useQuery } from "@tanstack/react-query";
import { DateRange } from "react-day-picker";
import { getAgentesPerformance } from "@/services/agentesService";

/** El día del calendario tal como se ve, sin hora ni zona: ms-ventas lo toma como día entero de Lima. */
export const diaElegido = (fecha: Date | undefined): string | undefined =>
  fecha &&
  `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, "0")}-${String(fecha.getDate()).padStart(2, "0")}`;

export function useAgentePerformance(
  storeId: string | string[] | null | undefined,
  companyId: string | null | undefined,
  range: DateRange,
) {
  const { auth } = useAuth();
  const startDate = diaElegido(range.from);
  const endDate = diaElegido(range.to);

  return useQuery({
    queryKey: ["cc-agentes-kpis", storeId, companyId, auth?.user?.id, startDate, endDate],
    queryFn: ({ signal }) =>
      getAgentesPerformance(storeId!, companyId!, startDate!, endDate!, signal),
    enabled: !!auth?.accessToken && (Array.isArray(storeId) ? storeId.length > 0 : !!storeId) && !!companyId && !!startDate && !!endDate,
    retry: false,
    staleTime: 60_000,
  });
}

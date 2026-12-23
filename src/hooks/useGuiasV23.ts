import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { API } from "@/lib/api";
import axiosAuth from "@/lib/axiosAuth";

/**
 * FEAT-43: si la empresa ve la versión 2.3 de Guías (`GUIAS_V23_COMPANIES` de ms-courier). Mientras carga, si falla o si
 * el servidor todavía no tiene la ruta: false, la pantalla de siempre.
 */
export function useGuiasV23(active = true): boolean {
  const { auth } = useAuth();
  const { data } = useQuery({
    queryKey: ["guias-v23", auth?.company?.id, auth?.user?.id],
    queryFn: async ({ signal }) =>
      (await axiosAuth.get<{ habilitado?: boolean }>(`${API.courier}/shipping-guides/contexto/v23`, { signal, timeout: 15_000 })).data,
    enabled: active && !!auth?.accessToken,
    retry: false,
    staleTime: 5 * 60_000,
  });
  return data?.habilitado === true;
}

import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { getContextoAsignacionCc } from "@/services/agentesService";

/** Rol de la usuaria en la asignación de Gestión CC (gestora o asesora) y asesoras que pueden recibir pedidos. */
export function useAsignacionCc() {
  const { auth } = useAuth();
  return useQuery({
    queryKey: ["cc-asignacion", auth?.user?.id, auth?.company?.id],
    queryFn: ({ signal }) => getContextoAsignacionCc(signal),
    enabled: !!auth?.accessToken && !!auth?.company?.id,
    retry: false,
    refetchInterval: 30_000,
    staleTime: 15_000,
  });
}

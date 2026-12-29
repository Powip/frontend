"use client";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { AGENTE_URL, type AgenteClaveEstado, getAgenteClave } from "./agenteApi";

export const claveKey = (userId?: string, companyId?: string) => ["agente-clave", userId ?? "", companyId ?? ""];

/**
 * Estado de la clave de IA de Pau principal. Quién puede verla y cambiarla lo decide ms-agente
 * (quien usa Pau y es dueño o administrador, revisado en el servidor; sin Pau responde 403 y aquí queda puede=false). La clave nunca llega al navegador.
 */
export function useAgenteClave() {
  const { auth } = useAuth();
  const userId = auth?.user?.id;
  const companyId = auth?.company?.id;
  const enabled = Boolean(AGENTE_URL && auth?.accessToken && userId);
  const query = useQuery<AgenteClaveEstado>({
    queryKey: claveKey(userId, companyId),
    queryFn: getAgenteClave,
    enabled,
    retry: false,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const estado = enabled ? query.data : undefined;
  return { estado, puede: estado?.puede === true, cargando: enabled && query.isLoading, error: query.error, key: claveKey(userId, companyId) };
}

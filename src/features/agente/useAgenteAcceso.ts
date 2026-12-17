"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { AGENTE_URL, type AgenteAcceso, getAgenteAcceso } from "./agenteApi";

const accesoKey = (userId?: string, companyId?: string) => [
  "agente-acceso",
  userId ?? "",
  companyId ?? "",
];

/**
 * ¿Este usuario ve el Agente de IA? Lo decide ms-agente (lista de correos en su variable
 * AGENTE_ACCESS_EMAILS), no el frontend: aquí no hay correos fijos.
 */
export function useAgenteAcceso() {
  const { auth } = useAuth();
  const userId = auth?.user?.id;
  const companyId = auth?.company?.id;
  const enabled = Boolean(AGENTE_URL && auth?.accessToken && userId);
  const queryClient = useQueryClient();
  const query = useQuery<AgenteAcceso>({
    queryKey: accesoKey(userId, companyId),
    queryFn: getAgenteAcceso,
    enabled,
    retry: false,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const marcarPrivacidad = useCallback(() => {
    queryClient.setQueryData<AgenteAcceso>(accesoKey(userId, companyId), (prev) =>
      prev ? { ...prev, privacidadAceptada: true } : prev,
    );
  }, [queryClient, userId, companyId]);
  const acceso = enabled ? query.data : undefined;
  return { acceso, permitido: acceso?.permitido === true, marcarPrivacidad };
}

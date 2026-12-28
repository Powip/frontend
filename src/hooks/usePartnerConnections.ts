"use client";

import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { retrySuperadmin, useHabilitado } from "@/hooks/useSuperadminData";
import { adminListConnections, listMyConnections } from "@/services/partnerConnectionsService";

// FEAT-38 T1 — conexiones con partners. La lista nunca trae una clave completa (solo prefijo y últimos 4): la clave
// recién generada vive en el estado del diálogo que la muestra, no acá.

const FRESCURA_MS = 30_000;

/** Clave de las conexiones del comerciante: quien cambia una (autorizar, desconectar) la invalida para recargarlas. */
export const MY_PARTNER_CONNECTIONS_KEY = ["partners", "mine"] as const;
const comun = { staleTime: FRESCURA_MS, refetchOnWindowFocus: false, retry: retrySuperadmin } as const;

/** Conexiones de una empresa, para el superadmin. null = todavía sin empresa: no se pide. */
export function useAdminPartnerConnections(companyId: string | null) {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: ["superadmin", "partners", companyId],
    queryFn: () => adminListConnections(companyId as string),
    enabled: habilitado && !!companyId,
    ...comun,
  });
}

/** Conexiones de la empresa de quien tiene la sesión (pantalla del comerciante). */
export function useMyPartnerConnections() {
  const { auth } = useAuth();
  return useQuery({
    queryKey: MY_PARTNER_CONNECTIONS_KEY,
    queryFn: listMyConnections,
    enabled: !!auth?.accessToken,
    ...comun,
  });
}

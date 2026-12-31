"use client";

import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { retrySuperadmin, useHabilitado } from "@/hooks/useSuperadminData";
import { adminGetWebhook, adminListConnections, adminListWebhookDeliveries, listMyConnections } from "@/services/partnerConnectionsService";

// FEAT-38 T1 — conexiones con partners. La lista nunca trae una clave completa (solo prefijo y últimos 4): la clave
// recién generada vive en el estado del diálogo que la muestra, no acá. Lo mismo vale para el webhook (T3): ni su vista ni
// la lista de entregas traen el secreto de firma ni el valor del header; el secreto recién creado o rotado vive solo en
// el estado del diálogo.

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

/**
 * El webhook de una conexión, para el superadmin: `null` = la conexión todavía no tiene (el servicio mapea el 404);
 * `undefined` = todavía cargando.
 */
export function useAdminPartnerWebhook(connectionId: string) {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: ["superadmin", "partners", "webhook", connectionId],
    queryFn: () => adminGetWebhook(connectionId),
    enabled: habilitado,
    ...comun,
  });
}

/** Las últimas entregas del webhook. Solo se piden si la conexión tiene webhook (`habilitado`). */
export function useAdminPartnerWebhookDeliveries(connectionId: string, habilitadoPorWebhook: boolean) {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: ["superadmin", "partners", "webhook", connectionId, "deliveries"],
    queryFn: () => adminListWebhookDeliveries(connectionId),
    enabled: habilitado && habilitadoPorWebhook,
    ...comun,
  });
}

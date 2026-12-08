"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { isSuperadmin } from "@/config/permissions.config";
import { useAuth } from "@/contexts/AuthContext";
import { getAdminActions, getOfertas } from "@/services/superadminActions";
import { getAdminClients, getAdminOverview, getClientPayments, getPlatformUsage, getSuperadminCompanies, getUsersSummary } from "@/services/superadminService";
import { getUsoAddOns } from "@/services/superadminPlataforma";
import { getUnitEconomics, getUnitEconomicsInputs } from "@/services/superadminUnitEconomics";

// FEAT-37 — los 5 bloques del superadmin, compartidos entre secciones. Cada uno carga y falla solo.

const FRESCURA_MS = 60_000;

function httpStatus(error: unknown): number | undefined {
  return (error as { response?: { status?: number } } | null)?.response?.status;
}

/** Sin reintento ante 401/403/404 (permiso o ruta que todavía no salió); uno ante el resto. */
export function retrySuperadmin(failureCount: number, error: unknown): boolean {
  const status = httpStatus(error);
  if (status === 401 || status === 403 || status === 404) return false;
  return failureCount < 1;
}

export function useHabilitado() {
  const { auth } = useAuth();
  return { auth, habilitado: !!auth?.accessToken && isSuperadmin(auth?.user) };
}

const comun = { staleTime: FRESCURA_MS, refetchOnWindowFocus: false, retry: retrySuperadmin } as const;

export function useAdminOverview() {
  const { habilitado } = useHabilitado();
  return useQuery({ queryKey: ["superadmin", "overview"], queryFn: getAdminOverview, enabled: habilitado, ...comun });
}

export function useAdminClients() {
  const { habilitado } = useHabilitado();
  return useQuery({ queryKey: ["superadmin", "clients"], queryFn: getAdminClients, enabled: habilitado, ...comun });
}

export function usePlatformUsage() {
  const { habilitado } = useHabilitado();
  return useQuery({ queryKey: ["superadmin", "usage"], queryFn: getPlatformUsage, enabled: habilitado, ...comun });
}

export function useUsersSummary() {
  const { habilitado } = useHabilitado();
  return useQuery({ queryKey: ["superadmin", "users"], queryFn: getUsersSummary, enabled: habilitado, ...comun });
}

export function useSuperadminCompanies() {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: ["superadmin", "companies"],
    queryFn: getSuperadminCompanies,
    enabled: habilitado,
    ...comun,
  });
}

/** Pagos de un cliente: se piden al abrir su ficha. */
export function useClientPayments(userId: string | null) {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: ["superadmin", "payments", userId],
    queryFn: () => getClientPayments(userId as string),
    enabled: habilitado && !!userId,
    ...comun,
  });
}

export type FiltroAcciones = { userId?: string; companyId?: string; limit?: number };

/** Historial de acciones del superadmin (tanda 2). null = no pedir (una ficha sin dueño ni empresa). */
export function useAdminActions(filtro: FiltroAcciones | null) {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: ["superadmin", "actions", filtro],
    queryFn: () => getAdminActions(filtro ?? {}),
    enabled: habilitado && filtro !== null,
    ...comun,
  });
}

/** Unit Economics de un mes ("yyyy-MM"); null = el mes en curso (el backend lo resuelve). */
export function useUnitEconomics(month: string | null) {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: ["superadmin", "unit-economics", month ?? "actual"],
    queryFn: () => getUnitEconomics(month ?? undefined),
    enabled: habilitado,
    ...comun,
  });
}

/** Supuestos e inversión de un mes. Sin mes no se pide: el formulario espera a saber cuál es. */
export function useUnitEconomicsInputs(month: string | null) {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: ["superadmin", "ue-inputs", month],
    queryFn: () => getUnitEconomicsInputs(month as string),
    enabled: habilitado && !!month,
    ...comun,
  });
}

/** T4-2: ofertas de add-ons de los últimos 90 días. */
export function useOffers() {
  const { habilitado } = useHabilitado();
  return useQuery({ queryKey: ["superadmin", "offers"], queryFn: () => getOfertas(), enabled: habilitado, ...comun });
}

/** T4-2: comprobantes emitidos por empresa en SUNAT (uso del add-on de facturación). Falla sin tumbar el resto. */
export function useSunatUsage() {
  const { habilitado } = useHabilitado();
  return useQuery({ queryKey: ["superadmin", "sunat-usage"], queryFn: getUsoAddOns, enabled: habilitado, ...comun });
}

/** Vuelve a pedir todos los bloques del superadmin. */
export function useRefreshSuperadmin(): () => void {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["superadmin"] });
  }, [queryClient]);
}

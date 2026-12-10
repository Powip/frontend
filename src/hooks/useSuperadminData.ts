"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { isSuperadmin } from "@/config/permissions.config";
import { useAuth } from "@/contexts/AuthContext";
import type { AdminAction } from "@/lib/superadmin/types";
import { getAdminActions, getOfertas } from "@/services/superadminActions";
import { getAuthActions } from "@/services/superadminAlta";
import {
  getAdminClients,
  getAdminInsights,
  getAdminOverview,
  getClientPayments,
  getPlatformUsage,
  getSuperadminCompanies,
  getUsersSummary,
} from "@/services/superadminService";
import { getIntegracionesPorEmpresa, getMonitor, getServicios, getUsoAddOns } from "@/services/superadminPlataforma";
import { getUnitEconomics, getUnitEconomicsInputs } from "@/services/superadminUnitEconomics";
import { fetchPlans } from "@/services/onboardingService";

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

/**
 * T5-1 (regla de oro): lo que pintan Clientes, «Qué atender hoy», Oportunidades y la ficha, ya calculado en
 * ms-subscription. Una sola lectura: mientras carga, cada pantalla muestra su esqueleto; una fuente caída llega en
 * `sources` como ERROR, no como un error de la consulta.
 */
export function useAdminInsights() {
  const { habilitado } = useHabilitado();
  return useQuery({ queryKey: ["superadmin", "insights"], queryFn: getAdminInsights, enabled: habilitado, ...comun });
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

/**
 * Historial de acciones del superadmin: junta el de ms-subscription (pagos, add-ons, exenciones…) y el de ms-auth
 * (alta de la cuenta, links), lo más nuevo primero y cortado en `limit`. Si una fuente cae muestra la otra con un
 * `aviso`; si caen las dos, es un error. null = no pedir (una ficha sin dueño ni empresa).
 */
export function useAdminActions(filtro: FiltroAcciones | null) {
  const { habilitado } = useHabilitado();
  const suscripciones = useQuery({
    queryKey: ["superadmin", "actions", filtro],
    queryFn: () => getAdminActions(filtro ?? {}),
    enabled: habilitado && filtro !== null,
    ...comun,
  });
  // ms-auth recibe el mismo filtro: con dueño y empresa trae lo del dueño Y lo de cualquier cuenta de esa empresa (las
  // acciones de Usuarios sobre sus empleados); una ficha sin dueño (`ownerId` null) pide solo con `companyId` (ms-auth lo
  // acepta). El `companyId` va en la clave de la consulta: la ficha de otra empresa con el mismo dueño no reusa la respuesta.
  const filtroUsuarios = filtro
    ? { ...(filtro.userId ? { userId: filtro.userId } : {}), ...(filtro.companyId ? { companyId: filtro.companyId } : {}), limit: filtro.limit }
    : null;
  const usuarios = useQuery({
    queryKey: ["superadmin", "auth-actions", filtroUsuarios],
    queryFn: () => getAuthActions(filtroUsuarios ?? {}),
    enabled: habilitado && filtroUsuarios !== null,
    ...comun,
  });

  const hayFuentes = filtro !== null;
  const fuentes = [
    { q: suscripciones, activa: hayFuentes, falta: "Falta el historial de suscripciones" },
    { q: usuarios, activa: filtroUsuarios !== null, falta: "Falta el historial de usuarios" },
  ].filter((f) => f.activa);
  const caidas = fuentes.filter((f) => f.q.isError);
  const todasCaidas = fuentes.length > 0 && caidas.length === fuentes.length;
  const cargando = !todasCaidas && fuentes.some((f) => f.q.isPending);
  const limit = filtro?.limit;

  const data = useMemo<AdminAction[] | undefined>(() => {
    if (cargando || todasCaidas || !hayFuentes) return undefined;
    const juntas = [...(suscripciones.data ?? []), ...(usuarios.data ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return limit ? juntas.slice(0, limit) : juntas;
  }, [cargando, todasCaidas, hayFuentes, suscripciones.data, usuarios.data, limit]);

  return {
    data,
    isPending: data === undefined && !todasCaidas,
    isError: todasCaidas,
    isFetching: fuentes.some((f) => f.q.isFetching),
    error: todasCaidas ? caidas[0].q.error : null,
    /** Qué fuente falta cuando la otra sí llegó; null = llegaron todas. */
    aviso: !todasCaidas && caidas.length > 0 ? caidas[0].falta : null,
    refetch: () => Promise.all(fuentes.map((f) => f.q.refetch())),
  };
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

const CATALOGO_PLANES_MS = 5 * 60_000;

/**
 * Plan 13 R1: los planes con su precio, para saber si una bajada de plan programada es a uno más barato. Misma clave y misma
 * consulta que el alta y «Cambiar plan»: se comparte la carga. Falla sin tumbar el resto: la regla queda «sin datos».
 */
export function usePlanes() {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: ["alta", "planes"],
    queryFn: ({ signal }) => fetchPlans(signal),
    enabled: habilitado,
    staleTime: CATALOGO_PLANES_MS,
    refetchOnWindowFocus: false,
    retry: retrySuperadmin,
  });
}

/** Plan 11: «Servicios de Powip» (salud y problemas abiertos). La ruta guarda 30 s: pedirla seguido no cuesta. */
export function useServicios() {
  const { habilitado } = useHabilitado();
  return useQuery({ queryKey: ["superadmin", "servicios"], queryFn: getServicios, enabled: habilitado, ...comun });
}

/** Plan 18: el monitor de integraciones (volumen, uptime y estado). */
export function useMonitor() {
  const { habilitado } = useHabilitado();
  return useQuery({ queryKey: ["superadmin", "monitor"], queryFn: getMonitor, enabled: habilitado, ...comun });
}

/**
 * Plan 18 F2: lo que cada empresa tiene conectado (Clientes, su ficha y «Qué atender hoy»). Falla sin tumbar el resto:
 * una consulta caída o un `{ ok: false }` dejan esa columna en «—».
 */
export function useIntegraciones() {
  const { habilitado } = useHabilitado();
  return useQuery({ queryKey: ["superadmin", "integraciones"], queryFn: getIntegracionesPorEmpresa, enabled: habilitado, ...comun });
}

/** Vuelve a pedir todos los bloques del superadmin. */
export function useRefreshSuperadmin(): () => void {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["superadmin"] });
  }, [queryClient]);
}

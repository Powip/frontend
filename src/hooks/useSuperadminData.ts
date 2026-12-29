"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { isSuperadmin } from "@/config/permissions.config";
import { useAuth } from "@/contexts/AuthContext";
import type { AdminAction, EstadoActivacion, FiltroFacturas } from "@/lib/superadmin/types";
import { getActivacion, getActivacionDe, getPlatformAdmins } from "@/services/superadminActivacion";
import { getAdminActions, getCobrosFlow, getOfertas } from "@/services/superadminActions";
import { getAvisosCliente, getAvisosDeHoy, getFacturas, getFacturasCliente } from "@/services/superadminCobranza";
import { getAuthActions } from "@/services/superadminAlta";
import {
  getAdminClients,
  getAdminCohorts,
  getAdminInsights,
  getAdminOverview,
  getCompanyProfile,
  getPlatformCod,
  getPlatformFraud,
  getPlatformUsage,
  getSuperadminCompanies,
  getUsersSummary,
} from "@/services/superadminService";
import { getPagosPagina } from "@/services/superadminListas";
import { getComprobantesEmpresa, getMonitor, getServicios } from "@/services/superadminPlataforma";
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

/** T5-2: cohortes de los últimos 12 meses (tarjeta «Cohortes» de Ingresos). Carga y falla sola. */
export function useAdminCohorts() {
  const { habilitado } = useHabilitado();
  return useQuery({ queryKey: ["superadmin", "cohorts"], queryFn: () => getAdminCohorts(12), enabled: habilitado, ...comun });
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
export function useAdminInsights(activo = true) {
  const { habilitado } = useHabilitado();
  return useQuery({ queryKey: ["superadmin", "insights"], queryFn: getAdminInsights, enabled: habilitado && activo, ...comun });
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

/** Los pagos de la ficha, de a 10 (T5-7: los pagina el servidor). */
export const PAGOS_POR_PAGINA = 10;

/**
 * Una página de los pagos de un cliente: se piden al abrir su ficha. `data` son los pagos de la página y `meta` el total
 * (sin `meta`, la página es todo). Al cambiar de página se ve la anterior hasta que llega la nueva.
 */
export function useClientPayments(userId: string | null, page = 1) {
  const { habilitado } = useHabilitado();
  const consulta = useQuery({
    queryKey: ["superadmin", "payments", userId, page],
    queryFn: () => getPagosPagina(userId as string, page, PAGOS_POR_PAGINA),
    enabled: habilitado && !!userId,
    placeholderData: keepPreviousData,
    ...comun,
  });
  return { ...consulta, data: consulta.data?.data, meta: consulta.data?.meta };
}

/**
 * T5-4: «Operación (30 días)» de la ficha, ya calculada por ms-ventas. Se pide solo con la ficha abierta (la sección se
 * monta con ella) y con una empresa. Carga y falla sola.
 */
export function useCompanyProfile(companyId: string | null) {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: ["superadmin", "company-profile", companyId],
    queryFn: () => getCompanyProfile(companyId as string),
    enabled: habilitado && !!companyId,
    ...comun,
  });
}

/** T5-4: los comprobantes SUNAT de la empresa de la ficha (por el BFF, que guarda el token interno). Carga y falla sola. */
export function useComprobantesEmpresa(companyId: string | null) {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: ["superadmin", "company-documents", companyId],
    queryFn: () => getComprobantesEmpresa(companyId as string),
    enabled: habilitado && !!companyId,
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

/** T5-6: «COD de la red» de Integraciones. ms-ventas guarda 60 s. Carga y falla sola. */
export function usePlatformCod() {
  const { habilitado } = useHabilitado();
  return useQuery({ queryKey: ["superadmin", "platform-cod"], queryFn: getPlatformCod, enabled: habilitado, ...comun });
}

/** T5-6: «Señales de riesgo de la red» de Integraciones. ms-ventas guarda 10 min. Carga y falla sola. */
export function usePlatformFraud() {
  const { habilitado } = useHabilitado();
  return useQuery({ queryKey: ["superadmin", "platform-fraud"], queryFn: getPlatformFraud, enabled: habilitado, ...comun });
}

/**
 * T5-3: la cola de Activación, calculada en ms-subscription. null = la de siempre (PAYMENT a READY; la comparten Altas y el
 * aviso del Resumen); con estados, solo esos (Activas, Descartadas, «activos antes del checklist», los más viejos).
 * `activo` false = no pedir (un filtro que no la necesita).
 */
export function useActivacion(estados: EstadoActivacion[] | null = null, activo = true) {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: ["superadmin", "onboarding", estados ? estados.join(",") : "cola"],
    queryFn: () => getActivacion(estados),
    enabled: habilitado && activo,
    ...comun,
  });
}

/** T5-3: la activación de un dueño (bloque de la ficha). null = no pedir. */
export function useActivacionDe(userId: string | null) {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: ["superadmin", "onboarding-detail", userId],
    queryFn: () => getActivacionDe(userId as string),
    enabled: habilitado && !!userId,
    ...comun,
  });
}

/** T5-3: los superadmins para «Reasignar» (se pide con el diálogo abierto) y para «Quién» del Historial (T5-7). */
export function usePlatformAdmins(activo: boolean) {
  const { habilitado } = useHabilitado();
  return useQuery({ queryKey: ["superadmin", "platform-admins"], queryFn: getPlatformAdmins, enabled: habilitado && activo, ...comun });
}

/**
 * T5-5: una página de las facturas SaaS de la red y los totales de toda la red («Por cobrar» y «Vencido (facturas)»).
 * Ingresos pide las vencidas. Carga y falla sola.
 */
export function useFacturas(filtro: FiltroFacturas) {
  const { habilitado } = useHabilitado();
  return useQuery({ queryKey: ["superadmin", "invoices", filtro], queryFn: () => getFacturas(filtro), enabled: habilitado, ...comun });
}

/** T5-5: las facturas del dueño de la ficha (sección «Facturación»). null = no pedir. */
export function useFacturasCliente(userId: string | null) {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: ["superadmin", "client-invoices", userId],
    queryFn: () => getFacturasCliente(userId as string),
    enabled: habilitado && !!userId,
    ...comun,
  });
}

/** T5-5: «Cobranza de hoy» de Ingresos (la lista del job de recordatorios, en cualquier modo). Carga y falla sola. */
export function useAvisosDeHoy() {
  const { habilitado } = useHabilitado();
  return useQuery({ queryKey: ["superadmin", "billing-reminders-today"], queryFn: getAvisosDeHoy, enabled: habilitado, ...comun });
}

/** T5-5: los avisos de cobro del ciclo actual del dueño de la ficha. null = no pedir. */
export function useAvisosCliente(userId: string | null) {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: ["superadmin", "client-billing-reminders", userId],
    queryFn: () => getAvisosCliente(userId as string),
    enabled: habilitado && !!userId,
    ...comun,
  });
}

/** «Cobros de Flow» de la ficha: todas las suscripciones de Flow del dueño (con o sin empresa). null = no pedir. */
export function useCobrosFlow(userId: string | null) {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: ["superadmin", "client-flow-charges", userId],
    queryFn: ({ signal }) => getCobrosFlow(userId as string, signal),
    enabled: habilitado && !!userId,
    ...comun,
  });
}

/** Vuelve a pedir todos los bloques del superadmin. */
export function useRefreshSuperadmin(): () => void {
  const queryClient = useQueryClient();
  return useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["superadmin"] });
  }, [queryClient]);
}

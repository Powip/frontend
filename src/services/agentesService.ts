import axios from "axios";
import type { AgenteConKpis, AgentePerformanceKpis } from "@/interfaces/IOrder";
import axiosAuth from "@/lib/axiosAuth";

const BASE_VENTAS = process.env.NEXT_PUBLIC_API_VENTAS;
const API_AUTH =
  process.env.NEXT_PUBLIC_API_USERS?.replace("/api/v1", "") || "http://localhost:8080";

export interface VendedorOption {
  id: string;
  nombre: string | null;
  email: string | null;
  /** Solo si se pidió `marcarInactivosDias`. */
  inactiva?: boolean;
}

export interface UpdateCcStatusRequest {
  ccActivo: boolean;
  ccRol?: "agente" | "supervisor";
  ccMaxPedidos?: number;
}

export async function getAgentesCC(
  storeId: string | string[],
  companyId?: string,
  signal?: AbortSignal,
): Promise<AgenteConKpis[]> {
  if (Array.isArray(storeId)) {
    const results = await Promise.all(
      [...new Set(storeId)].map((id) => getAgentesCC(id, companyId, signal)),
    );
    const agents = new Map<string, AgenteConKpis>();
    for (const result of results)
      for (const agent of result) {
        const previous = agents.get(agent.id);
        if (!previous) {
          agents.set(agent.id, { ...agent });
          continue;
        }
        for (const key of [
          "pedidosPendientes",
          "gestionadosHoy",
          "cierresHoy",
          "totalAsignados",
          "totalConfirmados",
          "productosVendidos",
        ] as const)
          previous[key] += Number(agent[key] ?? 0);
        previous.tasaCierre =
          previous.totalAsignados > 0
            ? Math.round((100 * previous.totalConfirmados) / previous.totalAsignados)
            : 0;
      }
    return [...agents.values()];
  }
  const params = new URLSearchParams({ storeId });
  if (companyId) params.append("companyId", companyId);
  const res = await axiosAuth.get<AgenteConKpis[]>(
    `${BASE_VENTAS}/atencion-al-cliente/agentes?${params.toString()}`,
    { signal },
  );
  return res.data;
}

/** Asesora activa en CC de la empresa (puede recibir pedidos), con su carga de pedidos nuevos. */
export interface AsesoraActiva {
  id: string;
  nombre: string | null;
  pendientes: number;
}

/** Quién es la usuaria en la asignación de Gestión CC (lo decide ms-ventas con el rol actual de la base). */
export interface ContextoAsignacionCc {
  /** Administración o supervisora de CC: ve toda la cola, asigna y reasigna. */
  esGestor: boolean;
  /** Usuaria con rol de CC que no es gestora. */
  esAsesor: boolean;
  /** El administrador encendió el reparto de la empresa: Powip reparte los pedidos nuevos. */
  repartoActivo: boolean;
  /** La usuaria solo ve y trabaja sus pedidos. */
  soloPropios: boolean;
  /** Asesoras que pueden recibir pedidos (solo llega para gestores). */
  asesoras: AsesoraActiva[];
  /** Usuarias de CC sin activar (pausadas o nunca activadas). Con el reparto encendido no ven la cola. Solo gestores. */
  asesorasSinActivar?: number;
}

export async function getContextoAsignacionCc(signal?: AbortSignal): Promise<ContextoAsignacionCc> {
  const res = await axiosAuth.get<ContextoAsignacionCc>(`${BASE_VENTAS}/atencion-al-cliente/agentes/asignacion`, { signal });
  return res.data;
}

/** Activa o pausa a una asesora en CC (solo administración). Al pausarla, sus pedidos en gestión vuelven a la bolsa común. */
export async function setAsesoraActivaCc(
  agenteId: string,
  activo: boolean,
): Promise<{ id: string; ccActivo: boolean; liberados: number }> {
  const res = await axiosAuth.patch<{ id: string; ccActivo: boolean; liberados: number }>(
    `${BASE_VENTAS}/atencion-al-cliente/agentes/${agenteId}/activo`,
    { activo },
  );
  return res.data;
}

/** Enciende o apaga el reparto de Gestión CC de la empresa del token (solo administrador). */
/** Resultado de encender o apagar el reparto. `liberados` = pedidos que volvieron a la bolsa común al apagarlo. */
export interface RepartoCcResultado {
  repartoActivo: boolean;
  asesorasActivas: number;
  liberados: number;
}

export async function setRepartoCc(activo: boolean): Promise<RepartoCcResultado> {
  const res = await axiosAuth.patch<RepartoCcResultado>(
    `${BASE_VENTAS}/atencion-al-cliente/agentes/reparto`,
    { activo },
  );
  return res.data;
}

export async function toggleMiCcStatus(
  accessToken: string,
  body: UpdateCcStatusRequest,
): Promise<void> {
  await axios.patch(`${API_AUTH}/api/v1/auth/users/cc-status`, body, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export async function toggleAgenteCcStatus(
  accessToken: string,
  targetId: string,
  body: UpdateCcStatusRequest,
): Promise<void> {
  await axios.patch(`${API_AUTH}/api/v1/auth/users/${targetId}/cc-status`, body, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export async function getAgentesPerformance(
  scope: string | string[],
  companyId: string,
  startDate: string,
  endDate: string,
  signal?: AbortSignal,
): Promise<AgentePerformanceKpis[]> {
  if (Array.isArray(scope)) {
    const results = await Promise.all(
      [...new Set(scope)].map((storeId) =>
        getAgentesPerformance(storeId, companyId, startDate, endDate, signal),
      ),
    );
    const agents = new Map<string, AgentePerformanceKpis>();
    for (const result of results)
      for (const agent of result) {
        const previous = agents.get(agent.id);
        if (!previous) {
          agents.set(agent.id, { ...agent });
          continue;
        }
        for (const key of [
          "asignados",
          "contactados",
          "confirmados",
          "entregados",
          "ventasConfirmadas",
          "unidades",
          "facturacionBase",
          "upsellMonto",
        ] as const)
          previous[key] += Number(agent[key] ?? 0);
        previous.ticketPromedio =
          previous.confirmados > 0 ? previous.ventasConfirmadas / previous.confirmados : 0;
        previous.pctContactados =
          previous.asignados > 0 ? (100 * previous.contactados) / previous.asignados : 0;
        previous.pctConfirmados =
          previous.asignados > 0 ? (100 * previous.confirmados) / previous.asignados : 0;
        previous.pctEntregados =
          previous.confirmados > 0 ? (100 * previous.entregados) / previous.confirmados : 0;
        previous.ticketFinal =
          previous.confirmados > 0
            ? (previous.facturacionBase + previous.upsellMonto) / previous.confirmados
            : 0;
      }
    return [...agents.values()].sort((a, b) => b.ventasConfirmadas - a.ventasConfirmadas);
  }
  const params = new URLSearchParams({ storeId: scope, companyId, startDate, endDate });
  const res = await axiosAuth.get<AgentePerformanceKpis[]>(
    `${BASE_VENTAS}/atencion-al-cliente/agentes/kpis?${params.toString()}`,
    { signal },
  );
  return res.data;
}

export async function getVendedores(
  companyId: string,
  opciones?: { marcarInactivosDias?: number },
): Promise<VendedorOption[]> {
  const marcar = opciones?.marcarInactivosDias
    ? `&marcarInactivosDias=${opciones.marcarInactivosDias}`
    : "";
  const res = await axiosAuth.get<VendedorOption[]>(
    `${BASE_VENTAS}/atencion-al-cliente/agentes/vendedores?companyId=${companyId}${marcar}`,
  );
  return res.data;
}

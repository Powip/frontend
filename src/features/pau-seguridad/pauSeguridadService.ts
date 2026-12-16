import axiosAuth from "@/lib/axiosAuth";
import { API } from "@/lib/api";

const BASE = `${API.crm}/crm/pau/seguridad`;

export type PauAgente = "interna" | "crm";

export type PauEstado = "activa" | "en_prueba" | "apagada" | "sin_consentimiento" | "prueba_vencida";

export interface PauResumen {
  agente: PauAgente;
  estado: PauEstado;
  puedeTrabajar: boolean;
  /** Pau CRM es de pago y no tiene prueba. */
  dePago: boolean;
  prueba: { dias: number; inicio: string | null; vence: string | null; diasRestantes: number | null } | null;
  /** agente null = el apagado cubre a las dos Pau de la empresa. */
  apagado: { nivel: "global" | "empresa"; agente: PauAgente | null; motivo: string } | null;
}

export interface PauFirma {
  version: string;
  documento: string;
  firmadoPor: string;
  firmadoEn: string;
  cargadoPor: string | null;
  revocadoEn: string | null;
}

export interface PauEstadoResponse {
  leido: boolean;
  firma: PauFirma | null;
  agentes: PauResumen[];
  /** La empresa trabaja con Pau CRM sin firmar consentimiento (lo decide ms-crm). */
  consentimientoExento?: boolean;
}

export interface PauFilaRegistro {
  id: number;
  agente: PauAgente;
  tipo: "accion" | "seguridad";
  resultado: string;
  herramienta: string | null;
  motivo: string | null;
  usuarioId: string | null;
  conversacionId: string | null;
  creadoEn: string;
}

export interface PauRegistroFiltro {
  agente?: PauAgente;
  tipo?: "accion" | "seguridad";
  antesDeId?: number;
  limite?: number;
}

export interface PauRegistroPagina {
  filas: PauFilaRegistro[];
  siguiente: number | null;
}

export interface PauFirmaInput {
  version: string;
  documento: string;
  firmadoPor: string;
  firmadoEn?: string;
}

export async function getPauEstado(signal?: AbortSignal): Promise<PauEstadoResponse> {
  return (await axiosAuth.get<PauEstadoResponse>(`${BASE}/estado`, { signal })).data;
}

export async function getPauRegistro(filtro: PauRegistroFiltro = {}, signal?: AbortSignal): Promise<PauRegistroPagina> {
  return (await axiosAuth.get<PauRegistroPagina>(`${BASE}/registro`, { params: filtro, signal })).data;
}

export async function firmarPauConsentimiento(input: PauFirmaInput) {
  return (await axiosAuth.post(`${BASE}/consentimiento`, input)).data;
}

export async function revocarPauConsentimiento() {
  return (await axiosAuth.post(`${BASE}/consentimiento/revocar`)).data;
}

export async function apagarPau(agente: PauAgente, motivo: string) {
  return (await axiosAuth.post(`${BASE}/apagar`, { agente, motivo })).data;
}

export async function encenderPau(agente: PauAgente) {
  return (await axiosAuth.post<{ encendido: boolean }>(`${BASE}/encender`, { agente })).data;
}

/** Mensaje claro para la persona: lo que dijo el servidor, o un texto por código. */
export function pauSeguridadError(error: unknown, fallback: string): string {
  const err = error as { response?: { status?: number; data?: { message?: string | string[] } } };
  const status = err?.response?.status;
  const message = err?.response?.data?.message;
  if (status === 403) return "Solo el dueño o un administrador de la empresa puede hacer esto.";
  if (status === 400 || status === 422) {
    const text = Array.isArray(message) ? message.join(" ") : message;
    if (text) return text;
  }
  return fallback;
}

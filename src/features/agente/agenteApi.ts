import axios from "axios";
import axiosAuth from "@/lib/axiosAuth";
import type { ContextoPantalla } from "./capturaPantalla";

/** ms-agente en producción (Railway). Quién ve el agente lo decide ms-agente, no esta URL. */
export const AGENTE_URL_PRODUCCION = "https://ms-agente-production.up.railway.app";

/**
 * URL de ms-agente (servicio propio del Agente de IA). Sin variable, la compilación de producción
 * usa la de Railway; fuera de producción queda vacía. Vacía (NEXT_PUBLIC_API_AGENTE="") = el agente no se muestra.
 */
export const AGENTE_URL = (
  process.env.NEXT_PUBLIC_API_AGENTE ?? (process.env.NODE_ENV === "production" ? AGENTE_URL_PRODUCCION : "")
).replace(/\/+$/, "");

export interface AgenteAcceso {
  permitido: boolean;
  privacidadAceptada?: boolean;
  avisoPrivacidad?: string;
  /** false = el servidor no tiene clave de IA configurada. */
  listo?: boolean;
}

export interface AgenteAccion {
  id: string;
  nuevoEstado: string;
  etiquetaEstado: string;
  pedidos: { codigo: string; estado: string; cliente: string }[];
  excluidos: { codigo: string; motivo: string }[];
  expiraEn: string;
}

/** Falla guardada por el agente. Soporte la recibe cuando el usuario la envía por WhatsApp. */
export interface AgenteReporte {
  numero: string;
  centroAyudaUrl: string;
  /** Qué falló, en palabras del agente (sin montos). */
  resumen: string;
  pantalla: string;
  urgente: boolean;
  /** Lo que el agente vio en la pantalla y revisó (errores capturados, pedidos revisados). */
  evidencia?: string[];
}

export interface AgenteRespuesta {
  conversacionId: string;
  texto: string;
  /** seguir = cuando la pantalla cargue, el chat escribe solo al agente para que siga revisando. */
  navegar: { ruta: string; nombre: string; seguir?: boolean } | null;
  /** El agente pide recargar la página; al volver, el chat le escribe solo para que siga. */
  recargar?: { motivo: string } | null;
  accion: AgenteAccion | null;
  reporte: AgenteReporte | null;
  sugerencias: string[];
  /** prueba, completa o básica (sin IA). */
  modo?: { modo: "prueba" | "completa" | "basica" } | null;
  /** De dónde salió la respuesta. */
  fuente?: string | null;
  /** El usuario contó una regla del negocio: se ofrece guardarla como ficha. */
  aprendizaje?: { texto: string; categoria: string } | null;
  /** Sin IA: dónde conectar la llave o comprar créditos. */
  enlace?: string | null;
  /** Aviso del límite diario de créditos: al 80 % o al llegar al límite de hoy. */
  aviso?: string | null;
}

export interface AgenteConfirmacion {
  actualizados: string[];
  omitidos: { codigo: string; motivo: string }[];
  mensaje: string;
}

export interface AgenteUso {
  desde: string;
  preguntasMes: number;
  costoMesUsd: number;
  costoEstimadoUsd: { simple: number; compleja: number };
}

export interface AgenteTurno {
  rol: "usuario" | "agente";
  texto: string;
}

export interface AgenteMensajeInput {
  texto: string;
  historial: AgenteTurno[];
  storeIds: string[];
  conversacionId?: string;
  pantalla?: string;
  /** Lo que se ve en la pantalla: errores recientes, título, pestañas y ventanas abiertas. */
  contexto?: ContextoPantalla;
  /** true = mensaje automático justo después de recargar la página por pedido del agente. */
  trasRecarga?: boolean;
}

export async function getAgenteAcceso(): Promise<AgenteAcceso> {
  const { data } = await axiosAuth.get<AgenteAcceso>(`${AGENTE_URL}/agente/acceso`);
  return data;
}

export async function aceptarPrivacidad(): Promise<void> {
  await axiosAuth.post(`${AGENTE_URL}/agente/privacidad`);
}

/** Sin este límite, un pedido que nunca contesta deja el chat en «Revisando…» y no deja escribir más. */
export const ESPERA_MAXIMA_MS = 90_000;

export async function enviarMensaje(input: AgenteMensajeInput): Promise<AgenteRespuesta> {
  const { data } = await axiosAuth.post<AgenteRespuesta>(`${AGENTE_URL}/agente/mensaje`, input, {
    timeout: ESPERA_MAXIMA_MS,
  });
  return data;
}

export async function confirmarAccion(id: string): Promise<AgenteConfirmacion> {
  const { data } = await axiosAuth.post<AgenteConfirmacion>(
    `${AGENTE_URL}/agente/acciones/${encodeURIComponent(id)}/confirmar`,
  );
  return data;
}

export async function cancelarAccion(id: string): Promise<void> {
  await axiosAuth.post(`${AGENTE_URL}/agente/acciones/${encodeURIComponent(id)}/cancelar`);
}

export async function getAgenteUso(): Promise<AgenteUso> {
  const { data } = await axiosAuth.get<AgenteUso>(`${AGENTE_URL}/agente/uso`);
  return data;
}

/** Apartado donde el dueño o un administrador pone la clave de IA de Pau principal (lo mismo dice ms-agente). */
export const RUTA_CLAVE_AGENTE = "/configuracion/pau-principal";

/** Proveedores de IA que acepta ms-agente para la clave propia. */
export type AgenteProveedor = "anthropic" | "openai" | "gemini" | "openai_compatible";

/** De dónde sale la clave de IA que usa Pau principal ahora. Nunca trae la clave, solo la máscara. */
export interface AgenteClaveEstado {
  puede: boolean;
  enUso?: "propia" | "powip" | "ninguna";
  propia?: {
    /** Filas guardadas antes de elegir proveedor llegan como "anthropic". */
    proveedor?: AgenteProveedor;
    nombreProveedor?: string;
    baseUrl?: string | null;
    /** Null en Claude = automático. En los demás falta elegirlo. */
    modelo?: string | null;
    mascara: string;
    actualizadoPor: string | null;
    actualizadoEn: string | null;
  } | null;
  /** Modelos que puede usar la clave (al guardar). */
  modelos?: string[];
}

export interface AgenteClavePrueba {
  ok: boolean;
  modelos: string[];
  error?: string;
}

export async function getAgenteClave(): Promise<AgenteClaveEstado> {
  const { data } = await axiosAuth.get<AgenteClaveEstado>(`${AGENTE_URL}/agente/clave`);
  return data;
}

export async function guardarAgenteClave(entrada: {
  clave: string;
  proveedor: AgenteProveedor;
  baseUrl?: string;
}): Promise<AgenteClaveEstado> {
  const { data } = await axiosAuth.put<AgenteClaveEstado>(`${AGENTE_URL}/agente/clave`, {
    clave: entrada.clave,
    proveedor: entrada.proveedor,
    ...(entrada.proveedor === "openai_compatible" ? { baseUrl: entrada.baseUrl ?? "" } : {}),
  });
  return data;
}

/** Vuelve a probar la clave guardada y trae los modelos para elegir. */
export async function probarAgenteClave(): Promise<AgenteClavePrueba> {
  const { data } = await axiosAuth.post<AgenteClavePrueba>(`${AGENTE_URL}/agente/clave/probar`);
  return data;
}

/** Modelo que usará Pau. Null (solo Claude) = automático. */
export async function elegirModeloAgente(modelo: string | null): Promise<AgenteClaveEstado> {
  const { data } = await axiosAuth.put<AgenteClaveEstado>(`${AGENTE_URL}/agente/clave/modelo`, { modelo });
  return data;
}

/** true si el error de la API pide ir a poner o cambiar la clave de IA. */
export function errorPideClave(error: unknown): boolean {
  return axios.isAxiosError<{ enlace?: unknown }>(error) && error.response?.data?.enlace === RUTA_CLAVE_AGENTE;
}

export async function quitarAgenteClave(): Promise<AgenteClaveEstado> {
  const { data } = await axiosAuth.delete<AgenteClaveEstado>(`${AGENTE_URL}/agente/clave`);
  return data;
}

/** true si el modelo no puede con una conversación tan larga: lo que sirve es empezar un chat nuevo. */
export function errorPideChatNuevo(error: unknown): boolean {
  return axios.isAxiosError<{ code?: unknown }>(error) && error.response?.data?.code === "AGENTE_IA_LARGA";
}

/** Textos que pone el servidor o la red por su cuenta, en inglés: no le sirven al usuario. */
const TEXTO_TECNICO =
  /^(internal server error|bad request|unauthorized|forbidden|not found|service unavailable|bad gateway|gateway timeout|request entity|payload too large|too many requests|throttler|cannot )/i;

/** Texto para el usuario a partir de un error de la API del agente: qué pasó y qué hacer. */
export function mensajeDeError(error: unknown): string {
  if (!axios.isAxiosError<{ message?: unknown; code?: unknown }>(error)) {
    return "Pau no pudo responder. Envía tu mensaje otra vez.";
  }
  if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
    return "Pau tardó demasiado en responder. Envía tu mensaje otra vez; si vuelve a pasar, pide algo más corto.";
  }
  if (!error.response) return "No pude conectarme con Pau. Revisa tu internet y envía tu mensaje otra vez.";
  const status = error.response.status;
  if (status === 401) return "Tu sesión venció. Vuelve a iniciar sesión.";
  const message = error.response.data?.message;
  if (typeof message === "string" && message.trim() && !TEXTO_TECNICO.test(message.trim())) return message;
  if (status === 429) return "Hiciste muchas preguntas seguidas. Espera unos minutos y envía tu mensaje otra vez.";
  if (status === 403) return "Tu cuenta no tiene acceso a Pau. Pídele acceso al dueño de tu empresa.";
  if (status === 400 || status === 413) {
    return "Pau no pudo leer tu mensaje. Recarga la página (tecla F5) y envíalo otra vez.";
  }
  return "Pau tuvo un problema y no respondió. Espera un minuto y envía tu mensaje otra vez.";
}

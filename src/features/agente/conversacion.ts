import type { AgenteAccion, AgenteConfirmacion, AgenteReporte, AgenteTurno } from "./agenteApi";

export type EstadoAccion = "pendiente" | "confirmando" | "confirmada" | "cancelada" | "error";

export interface MensajeChat {
  id: string;
  rol: "usuario" | "agente";
  texto: string;
  /** Respuesta de error local (no se manda como historial). */
  error?: boolean;
  /** La respuesta de error trae el botón «Nuevo chat» (la conversación ya es demasiado larga). */
  ofreceChatNuevo?: boolean;
  /** Mensaje que el chat escribió solo (tras recargar o abrir una pantalla para seguir revisando). */
  automatico?: boolean;
  navegar?: { ruta: string; nombre: string; seguir?: boolean } | null;
  accion?: AgenteAccion | null;
  estadoAccion?: EstadoAccion;
  resultado?: AgenteConfirmacion | null;
  errorAccion?: string;
  reporte?: AgenteReporte | null;
  sugerencias?: string[];
  fuente?: string | null;
  enlace?: string | null;
  aviso?: string | null;
  aprendizaje?: { texto: string; categoria: string } | null;
  estadoAprendizaje?: "guardando" | "guardada" | "propuesta" | "descartada";
  errorAprendizaje?: string;
  voto?: "util" | "no_util";
}

/** Últimos turnos válidos para que el agente entienda «estos pedidos» o «sigue sin funcionar». */
export function historialPara(mensajes: MensajeChat[], max = 10): AgenteTurno[] {
  return mensajes
    .filter((m) => !m.error && m.texto.trim())
    .slice(-max)
    .map((m) => ({ rol: m.rol, texto: m.texto.slice(0, 4000) }));
}

/** Tiendas de la empresa: el agente solo busca pedidos en estas. */
export function storeIdsDe(stores: { id?: string | null }[] | undefined): string[] {
  return Array.from(
    new Set((stores ?? []).map((s) => s.id).filter((id): id is string => Boolean(id))),
  )
    .sort()
    .slice(0, 200);
}

/** Sugerencias del último mensaje del agente (solo si no espera una confirmación). */
export function sugerenciasActuales(mensajes: MensajeChat[]): string[] {
  const ultimo = mensajes[mensajes.length - 1];
  if (ultimo?.rol !== "agente") return [];
  if (ultimo.accion && ultimo.estadoAccion === "pendiente") return [];
  return ultimo.sugerencias ?? [];
}

/** Lo que se guarda en sessionStorage para no perder la conversación al recargar. */
export interface ChatGuardado {
  mensajes: MensajeChat[];
  conversacionId?: string;
  abierto: boolean;
  /** El agente pidió recargar: al volver, el chat le escribe solo. Epoch ms. */
  recargaPendienteEn?: number;
  /** Mensajes automáticos seguidos desde el último mensaje del usuario. */
  automaticos: number;
}

const PREFIJO_CHAT = "powip-agente-chat";
/** Una recarga pedida hace más de esto ya no se continúa sola. */
export const RECARGA_VIGENTE_MS = 2 * 60_000;
/** Tope de mensajes automáticos seguidos (recargar + abrir pantallas). */
export const MAX_AUTOMATICOS = 2;

export function claveChat(usuarioId: string | undefined, empresaId: string | undefined): string {
  return `${PREFIJO_CHAT}:${usuarioId ?? "-"}:${empresaId ?? "-"}`;
}

export function leerChat(clave: string): ChatGuardado | null {
  try {
    const raw = window.sessionStorage.getItem(clave);
    if (!raw) return null;
    const dato = JSON.parse(raw) as Partial<ChatGuardado>;
    if (!Array.isArray(dato.mensajes)) return null;
    return {
      mensajes: dato.mensajes.slice(-60),
      conversacionId: typeof dato.conversacionId === "string" ? dato.conversacionId : undefined,
      abierto: dato.abierto === true,
      recargaPendienteEn:
        typeof dato.recargaPendienteEn === "number" ? dato.recargaPendienteEn : undefined,
      automaticos: typeof dato.automaticos === "number" ? dato.automaticos : 0,
    };
  } catch {
    return null;
  }
}

export function guardarChat(clave: string, chat: ChatGuardado): void {
  try {
    window.sessionStorage.setItem(
      clave,
      JSON.stringify({ ...chat, mensajes: chat.mensajes.slice(-60) }),
    );
  } catch {
    /* sin almacenamiento: la conversación vive solo en memoria */
  }
}

/** Chat recién empezado: sin mensajes, sin conversación en el servidor, sin recarga pendiente ni automáticos. */
export function chatVacio(abierto: boolean): ChatGuardado {
  return { mensajes: [], conversacionId: undefined, abierto, recargaPendienteEn: undefined, automaticos: 0 };
}

/** Acciones que siguen esperando un «Confirmar» en esta conversación. */
export function accionesPendientes(mensajes: MensajeChat[]): string[] {
  return mensajes.flatMap((m) => (m.accion && m.estadoAccion === "pendiente" ? [m.accion.id] : []));
}

/** ¿Hay una acción confirmándose ahora mismo? Vaciar el chat en ese momento escondería el resultado. */
export function hayConfirmandose(mensajes: MensajeChat[]): boolean {
  return mensajes.some((m) => m.estadoAccion === "confirmando");
}

/** ¿Hay que seguir solo tras la recarga? Solo si el pedido de recargar es reciente. */
export function recargaVigente(chat: ChatGuardado | null, ahora = Date.now()): boolean {
  const en = chat?.recargaPendienteEn;
  return typeof en === "number" && ahora - en >= 0 && ahora - en < RECARGA_VIGENTE_MS;
}

export function formatearUsd(valor: number): string {
  return `US$ ${valor.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
}

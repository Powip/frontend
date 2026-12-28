import { API } from "@/lib/api";
import axiosAuth from "@/lib/axiosAuth";

/** FEAT-43 T4 — solicitudes de cambio de Ventas y «Qué responder» (ms-ventas; 404 sin la versión 2.3). Soles. */
export type TipoSolicitud = "destino" | "contacto" | "clave";
export type EstadoSolicitud = "revision" | "en_curso" | "retorno" | "resuelta" | "rechazada";
export type CausaSolicitud = "negocio" | "cliente";
export type AccionSolicitud =
  | "agregado" | "clave_cambiada" | "corregir" | "reenvio" | "retorno" | "dejar" | "llego" | "recibido" | "no_procede";

export interface DestinoSolicitud {
  department: string;
  province: string;
  district: string;
  address?: string | null;
  agency?: string | null;
  agencyId?: string | null;
  /** De qué courier es la agencia elegida. */
  courier?: "shalom" | "olva";
  reference?: string | null;
  googleMapsUrl?: string | null;
  latitude?: number;
  longitude?: number;
}
export interface ContactoSolicitud {
  nombre: string;
  dni: string;
  telefono?: string | null;
}
export interface Solicitud {
  id: string;
  orderId: string;
  orderNumber: string;
  cliente: string | null;
  courier: string | null;
  status: string;
  tipo: TipoSolicitud;
  estado: EstadoSolicitud;
  causa: CausaSolicitud | null;
  motivo: string | null;
  respuesta: string | null;
  datos: { destino?: DestinoSolicitud; antes?: DestinoSolicitud; contacto?: ContactoSolicitud };
  tieneCaptura: boolean;
  mia: boolean;
  costoExtra: number | null;
  conGuia: boolean;
  tracking: string | null;
  creadoNombre: string | null;
  resueltoNombre: string | null;
  createdAt: string;
  resueltoEn: string | null;
  /** Lo que puede hacer el administrador ahora; vacío para Ventas. */
  acciones: AccionSolicitud[];
}
export interface SolicitudesResponse {
  puedeResolver: boolean;
  segundoContacto: ContactoSolicitud | null;
  items: Solicitud[];
}
export interface SolicitudesResumen {
  porRevisar: number;
  enProceso: number;
  destinosNegocioMes: number;
  costoExtraMes: number | null;
  puedeResolver: boolean;
}
export interface SolicitudContexto {
  orderId: string;
  orderNumber: string;
  cliente: string | null;
  courier: string | null;
  cerrado: boolean;
  /** Todavía no sale: se corrige en el momento, sin pedir permiso. */
  alInstante: boolean;
  claveVigente: boolean;
  destino: (DestinoSolicitud & { type: "HOME" | "AGENCY" }) | null;
}
export interface QueResponder {
  mensaje: string | null;
  aviso: string | null;
  situacion: string;
  telefono: string | null;
  detalle: {
    destino: string | null;
    courier: string | null;
    tracking: string | null;
    diasEnAgencia: number | null;
    limite: number | null;
    segundoContacto: string | null;
  };
}
export interface NuevaSolicitud {
  orderId: string;
  tipo: TipoSolicitud;
  destino?: DestinoSolicitud;
  contacto?: ContactoSolicitud;
  causa?: CausaSolicitud;
  motivo?: string;
  captura?: string;
}

const PEDIDOS = `${API.ventas}/order-header`;
const RUTA = `${PEDIDOS}/solicitudes`;
const pedido = (orderId: string) => `${PEDIDOS}/${encodeURIComponent(orderId)}`;

export const getSolicitudes = async (params: { orderId?: string; abiertas?: boolean }, signal?: AbortSignal) =>
  (await axiosAuth.get<SolicitudesResponse>(RUTA, { params, signal })).data;
export const getSolicitudesResumen = async (signal?: AbortSignal) =>
  (await axiosAuth.get<SolicitudesResumen>(`${RUTA}/resumen`, { signal })).data;
export const getSolicitudCaptura = async (id: string) =>
  (await axiosAuth.get<{ url: string }>(`${RUTA}/${encodeURIComponent(id)}/captura`)).data.url;
export const crearSolicitud = async (cuerpo: NuevaSolicitud) =>
  (await axiosAuth.post<{ id: string; estado: EstadoSolicitud }>(RUTA, cuerpo)).data;
export const resolverSolicitud = async (
  id: string,
  /** `reenviar`, solo con «recibido»: true vuelve a salir, false se anula. */
  cuerpo: { accion: AccionSolicitud; clave?: string; costo?: number; respuesta?: string; reenviar?: boolean },
) => (await axiosAuth.patch(`${RUTA}/${encodeURIComponent(id)}`, cuerpo)).data;
export const getSolicitudContexto = async (orderId: string, signal?: AbortSignal) =>
  (await axiosAuth.get<SolicitudContexto>(`${pedido(orderId)}/solicitud-contexto`, { signal })).data;
export const subirSolicitudCaptura = async (orderId: string, archivo: File) => {
  const cuerpo = new FormData();
  cuerpo.append("file", archivo);
  return (await axiosAuth.post<{ captura: string }>(`${pedido(orderId)}/solicitud-captura`, cuerpo)).data.captura;
};
export const getQueResponder = async (orderId: string, signal?: AbortSignal) =>
  (await axiosAuth.get<QueResponder>(`${pedido(orderId)}/que-responder`, { signal })).data;

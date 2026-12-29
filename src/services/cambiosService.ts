import axiosAuth from "@/lib/axiosAuth";
import { API } from "@/lib/api";

// FEAT-44 T2 — faltantes y cambios de un pedido que ya salió (ms-ventas, `order-header/…/cambios`). La empresa sale del token.

export type TipoCambio = "CAMBIO" | "FALTANTE" | "RECOJO" | "CANCELACION";
export type QuePaso = "falto" | "llego_otro" | "quiere_cambiar";
export type Solucion = "enviar" | "cancelar" | "cambiar" | "quedar" | "devolver";
export type ParteCambio = "negocio" | "cliente";

/** Lo que trae cada pedido en las listas y en su detalle. */
export interface EtiquetaCambio {
  id: string;
  codigo: string;
  tipo: TipoCambio;
  abierto: boolean;
  /** true en el pedido que lleva el cambio; false en el original. */
  esVinculado: boolean;
  /** N° del pedido original. */
  origen: string;
  situacion: string;
  entrega: string[];
  /** Lo que entrega el cliente (un ms-ventas viejo no lo manda). */
  recoge?: string[];
}

export interface LineaCambio {
  itemId: string;
  variantId: string;
  cantidad: number;
  precioNeto: number;
  quePaso: QuePaso;
  solucion: Solucion;
  ubicacion: "almacen" | "perdido" | null;
  nombre: string;
  llego: string | null;
}
export interface Cambio {
  id: string;
  orderId: string;
  orderNumber: string;
  vinculadoId: string | null;
  vinculado: string | null;
  vinculadoEstado: string | null;
  vinculadoCourier: string | null;
  numero: number;
  codigo: string;
  causa: ParteCambio;
  motivo: string;
  pagaEnvio: ParteCambio | null;
  costoEnvio: number;
  notaAcuerdo: string | null;
  acuerdoMedio: "whatsapp" | "llamada" | null;
  ajuste: number;
  cobrar: number;
  aFavor: number;
  destinoAFavor: "devolver" | "saldo" | null;
  dineroDevueltoEn: string | null;
  dineroDevueltoMedio: string | null;
  estado: "procesando" | "abierto" | "cerrado" | "anulado";
  estadoTexto: string;
  tipo: TipoCambio;
  puedeAnular: boolean;
  /** Lo que alguien tiene que revisar: el courier anuló el original, o falta un ajuste de stock. */
  aviso?: string | null;
  creadoNombre: string | null;
  creadoEn: string;
  cerradoEn: string | null;
  cliente: string | null;
  telefono: string | null;
  lineas: LineaCambio[];
}
export interface ItemPedidoCambio {
  id: string;
  variantId: string | null;
  nombre: string;
  cantidad: number;
  /** Unidades que todavía no están en otro cambio. */
  libres: number;
  esPack: boolean;
  /** Lo que pagó el cliente por la línea entera. */
  pagado: number;
  sku: string | null;
  imagen: string | null;
  atributos: Record<string, string> | null;
}
export interface CambiosPedido {
  orderId: string;
  orderNumber: string;
  /** Por qué no admite un cambio; null si lo admite. */
  motivoNo: string | null;
  cliente: string | null;
  enAgencia: boolean;
  total: number;
  pagado: number;
  items: ItemPedidoCambio[];
  cambios: Cambio[];
}
export interface BorradorCambio {
  lineas: Array<{
    itemId: string; quePaso: QuePaso; solucion: Solucion; cantidad?: number; varianteLlegoId?: string; ubicacion?: "almacen" | "perdido";
  }>;
  causa?: ParteCambio;
  motivo?: string;
  costoEnvio?: number;
  pagaEnvio?: ParteCambio;
  notaAcuerdo?: string;
  acuerdoMedio?: "whatsapp" | "llamada";
  aFavor?: "devolver" | "saldo";
}
export interface CalculoCambio {
  ajuste: number;
  totalNuevo: number;
  cobrar: number;
  cobrarDelOriginal: number;
  aFavor: number;
  total: number;
  pagado: number;
  /** Lo pagado, más lo que ya cobran otros vinculados del pedido, menos lo que ya se le devolvió. */
  cubierto: number;
  envioCliente: number;
  conEnvio: boolean;
}

const PEDIDOS = `${API.ventas}/order-header`;
const delPedido = (orderId: string) => `${PEDIDOS}/${encodeURIComponent(orderId)}/cambios`;
const uno = (id: string) => `${PEDIDOS}/cambios/${encodeURIComponent(id)}`;

export const getCambios = async (signal?: AbortSignal) =>
  (await axiosAuth.get<{ items: Cambio[] }>(`${PEDIDOS}/cambios`, { signal })).data;
export const getCambiosPedido = async (orderId: string, signal?: AbortSignal) =>
  (await axiosAuth.get<CambiosPedido>(delPedido(orderId), { signal })).data;
export const calcularCambio = async (orderId: string, cuerpo: BorradorCambio, signal?: AbortSignal) =>
  (await axiosAuth.post<CalculoCambio>(`${delPedido(orderId)}/calcular`, cuerpo, { signal })).data;
export const crearCambio = async (orderId: string, cuerpo: BorradorCambio & { operationId: string }) =>
  (await axiosAuth.post<Cambio>(delPedido(orderId), cuerpo)).data;
export const anularCambio = async (id: string) => (await axiosAuth.delete<Cambio>(uno(id))).data;
export const devolverDineroCambio = async (id: string, cuerpo: { medio: string; operacion?: string }) =>
  (await axiosAuth.post<Cambio>(`${uno(id)}/devolver-dinero`, cuerpo)).data;
export const reprogramarCambio = async (id: string) => (await axiosAuth.post<Cambio>(`${uno(id)}/reprogramar`)).data;

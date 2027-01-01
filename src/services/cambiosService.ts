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
  /** El cliente manda lo suyo por Shalom: el courier que lleva el pedido no recoge nada. */
  porAgencia?: boolean;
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
  /** «Cambiarlo por otro»: el producto que se lleva. */
  nuevo?: string | null;
  varianteLlegoId?: string | null;
  varianteNuevaId?: string | null;
  /** Lo que cuesta de más (o de menos, en negativo) el nuevo. */
  diferencia?: number;
  /** Cómo lo recibió almacén. */
  recepcion?: ResultadoRecepcion | null;
}
/** A dónde y a nombre de quién manda el cliente su producto. */
export interface DatosDevolucion { agencia: string; nombre: string; documento: string; telefono: string }
/** Lo que el cliente manda por Shalom. La clave nunca viene: solo si ya está. */
export interface DevolucionShalom extends DatosDevolucion {
  conFoto: boolean;
  /** Oficina que informa Shalom. */
  oficina: string | null;
  consultadoEn: string | null;
  llegoEn: string | null;
  retornoPaga: ParteCambio | null;
  retornoPedidoEn: string | null;
  guia: string | null;
  codigo: string | null;
  conClave: boolean;
  estadoShalom: string | null;
  /** «Falta el código del cliente»; null con los tres datos. */
  falta: string | null;
  otraOficina: boolean;
  /** Shalom dice que ya se retiró, pero almacén no la recibió. */
  recogidaSinRecibir: boolean;
}
export type ResultadoRecepcion = "stock" | "merma" | "diferencia" | "perdida";
export type EtapaDevolucion = "espera" | "transito" | "agencia" | "puerta" | "repartidor" | "diferencia" | "retorno";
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
  /** Null mientras está «Por definir». */
  causa: ParteCambio | null;
  motivo: string | null;
  pagaEnvio: ParteCambio | null;
  costoEnvio: number;
  notaAcuerdo: string | null;
  acuerdoMedio: "whatsapp" | "llamada" | "link" | null;
  /** Se le pidió que acepte en su link y todavía no lo hizo. */
  faltaAceptar?: boolean;
  aceptadoEn?: string | null;
  /** Lo que contó el cliente en su link. */
  reporte?: { itemId: string; nombre: string; quePaso: QuePaso; comentario: string | null } | null;
  ajuste: number;
  cobrar: number;
  aFavor: number;
  destinoAFavor: "devolver" | "saldo" | null;
  /** Lo que se cubrió con otro producto (`compensa`); lo que quede sigue en `aFavor`. */
  compensado?: number;
  compensa?: string | null;
  dineroDevueltoEn: string | null;
  dineroDevueltoMedio: string | null;
  estado: "por_definir" | "procesando" | "abierto" | "cerrado" | "anulado";
  estadoTexto: string;
  tipo: TipoCambio;
  puedeAnular: boolean;
  puedeRecibir?: boolean;
  puedeCerrarSinCambio?: boolean;
  /** El repartidor no lo pudo hacer, o el courier devolvió el envío. */
  noSeHizo?: boolean;
  origen?: string;
  /** Productos que el repartidor marcó como faltantes: hay que definir qué se hace. */
  faltan?: Array<{ itemId: string; nombre: string; cantidad: number }>;
  entrega?: string[];
  recoge?: string[];
  reglaPrecio?: ReglaPrecio | null;
  momentoPago?: MomentoPago | null;
  pagoPendiente?: boolean | null;
  porValidar?: boolean | null;
  cerradoSinCambio?: boolean;
  /** Dónde está lo que tiene que volver; «recibido» y «no» ya no esperan nada. */
  etapa?: EtapaDevolucion | "recibido" | "no" | null;
  porAgencia?: boolean;
  devolucion?: DevolucionShalom | null;
  revision?: "bien" | "mal" | "no_tiene" | null;
  revisionNota?: string | null;
  avisos?: number;
  /** Qué pasó en la recepción con diferencia. */
  devNota?: string | null;
  recibiendo?: boolean;
  recibidoEn?: string | null;
  recibidoNombre?: string | null;
  stockPendiente?: boolean;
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
    itemId: string; quePaso: QuePaso; solucion: Solucion; cantidad?: number; varianteLlegoId?: string; varianteNuevaId?: string; ubicacion?: "almacen" | "perdido";
  }>;
  causa?: ParteCambio;
  motivo?: string;
  costoEnvio?: number;
  pagaEnvio?: ParteCambio;
  notaAcuerdo?: string;
  acuerdoMedio?: "whatsapp" | "llamada" | "link";
  aFavor?: "devolver" | "saldo" | "compensar";
  /** Con «compensar»: el producto que se le envía de más. */
  varianteCompensaId?: string;
  reglaPrecio?: ReglaPrecio;
  momentoPago?: MomentoPago;
  /** Obligatorio si el cliente recoge en agencia y devuelve algo. */
  devolucion?: DatosDevolucion;
}
export type ReglaPrecio = "respeta" | "cobra_diferencia";
export type MomentoPago = "al_recibir" | "antes";
/** Un producto por el que se puede cambiar. `stock` null: inventario no lo informó. */
export interface ProductoNuevo {
  variantId: string;
  productoId: string | null;
  nombre: string;
  variante: string;
  sku: string;
  imagen: string | null;
  precio: number;
  stock: number | null;
  mismoProducto: boolean;
}
export type LimitesDevolucion = Record<"espera" | "transito" | "agencia" | "repartidor", number>;
/** Un producto que tiene que volver a almacén. */
export interface Devolucion extends Cambio {
  etapa: EtapaDevolucion;
  dias: number;
  limite: number;
  atrasada: boolean;
  zona: "lima" | "provincia";
}
export interface Devoluciones {
  items: Devolucion[];
  total: number;
  limites: LimitesDevolucion;
  atrasadas: { total: number; provincia: number; lima: number };
}
export interface CalculoCambio {
  ajuste: number;
  totalNuevo: number;
  cobrar: number;
  cobrarDelOriginal: number;
  aFavor: number;
  compensado?: number;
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
export const cerrarSinCambio = async (id: string) => (await axiosAuth.post<Cambio>(`${uno(id)}/cerrar-sin-cambio`)).data;
export const recibirCambio = async (id: string, cuerpo: { lineas: Array<{ itemId: string; resultado: ResultadoRecepcion }>; almacenId?: string; nota?: string }) =>
  (await axiosAuth.post<Cambio>(`${uno(id)}/recepcion`, cuerpo)).data;
export const registrarAviso = async (id: string, aviso: string) => (await axiosAuth.post<Cambio>(`${uno(id)}/avisos`, { aviso })).data;
export const getDevoluciones = async (signal?: AbortSignal) => (await axiosAuth.get<Devoluciones>(`${PEDIDOS}/cambios/devoluciones`, { signal })).data;
export const guardarLimites = async (limites: LimitesDevolucion) => (await axiosAuth.put<LimitesDevolucion>(`${PEDIDOS}/cambios/limites`, limites)).data;
/** Lo que cobra el courier del pedido por un viaje; null si no hay tarifa. */
export const getTarifaEnvio = async (orderId: string, signal?: AbortSignal) =>
  (await axiosAuth.get<{ costo: number | null }>(`${delPedido(orderId)}/envio`, { signal })).data.costo;

/* ---------- Lo que el cliente manda por Shalom (T4) ---------- */

export const getDatosDevolucion = async (signal?: AbortSignal) => (await axiosAuth.get<DatosDevolucion | null>(`${PEDIDOS}/cambios/datos-devolucion`, { signal })).data || null;
export const guardarDatosDevolucion = async (datos: DatosDevolucion) => (await axiosAuth.put<DatosDevolucion>(`${PEDIDOS}/cambios/datos-devolucion`, datos)).data;
/** Por partes: lo que no se manda no se toca. */
export const guardarGuiaCliente = async (id: string, datos: { guia?: string; codigo?: string; clave?: string }) => (await axiosAuth.patch<Cambio>(`${uno(id)}/devolucion`, datos)).data;
export const subirFotoGuia = async (id: string, foto: File) => {
  const cuerpo = new FormData();
  cuerpo.append("file", foto);
  return (await axiosAuth.post(`${uno(id)}/devolucion/foto`, cuerpo)).data;
};
export const getFotoGuia = async (id: string) => (await axiosAuth.get<{ url: string }>(`${uno(id)}/devolucion/foto`)).data.url;
export const verClaveCliente = async (id: string) => (await axiosAuth.post<{ clave: string }>(`${uno(id)}/devolucion/clave`)).data.clave;
export const claveNoFunciona = async (id: string) => (await axiosAuth.post<Cambio>(`${uno(id)}/devolucion/clave-no-funciona`)).data;
/** `consultado: false`: Shalom no respondió y queda lo último que se sabía. */
export const consultarShalom = async (id: string) => (await axiosAuth.post<Cambio & { consultado: boolean }>(`${uno(id)}/devolucion/consultar`)).data;
export const marcarLlego = async (id: string) => (await axiosAuth.post<Cambio>(`${uno(id)}/devolucion/llego`)).data;
export const rechazarDevolucion = async (id: string, cuerpo: { paga: ParteCambio; nota?: string }) => (await axiosAuth.post<Cambio>(`${uno(id)}/devolucion/rechazo`, cuerpo)).data;
export const retornoPedido = async (id: string) => (await axiosAuth.post<Cambio>(`${uno(id)}/devolucion/retorno-pedido`)).data;

/** Sin `q`, las otras variantes del mismo producto. */
export const getProductosNuevos = async (orderId: string, params: { itemId: string; q?: string }, signal?: AbortSignal) =>
  (await axiosAuth.get<{ items: ProductoNuevo[] }>(`${delPedido(orderId)}/productos`, { params, signal })).data.items;

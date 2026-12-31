import axiosAuth from "@/lib/axiosAuth";
import { API } from "@/lib/api";

// FEAT-48 — pedidos que nadie recogió: retorno pedido, de vuelta por resolver y cerrados. Los lleva ms-ventas.
export type EstadoRetorno = "por_pedir" | "solicitado" | "en_camino" | "en_agencia_origen" | "recibido" | "cerrado" | "cancelado" | "perdido";
export type ResultadoRetorno = "reenviado" | "anulado" | "merma" | "recogido";
export type DestinoDinero = "NEGOCIO" | "CREDITO" | "DEVOLVER";
export type MomentoPago = "antes" | "con_saldo";
/** `na`: no hace falta pagarlo antes. */
export type PagoNuevoEnvio = "na" | "falta" | "val" | "rej" | "ok";

export interface DestinoRetorno { department: string; province: string; district: string; address?: string; reference?: string }
export interface Retorno {
  id: string; orderId: string; orderNumber: string; orderStatus: string; storeId: string; asesora: string | null; canal: string | null;
  cliente: string | null; telefono: string | null;
  estado: EstadoRetorno; fuente: string; origen: "no_recogido" | "solicitud_destino"; solicitudId: string | null;
  nroEnvio: number; envioActual: number; guia: string | null; tracking: string | null; codigo: string | null;
  courier: string | null; courierId: string | null; agencia: string | null; ciudad: string | null; llegoEl: string | null;
  solicitud: { numero: string | null; fecha: string | null; por: string | null; confirmadoEn: string | null };
  dias: number | null; diasReclamo: number; demorado: boolean;
  recibidoEn: string | null; recibidoPor: string | null; almacenId: string | null;
  stock: "pendiente" | "procesando" | "listo" | "sin_stock" | "manual";
  productos: Array<{ itemId: string; variantId: string | null; nombre: string; cantidad: number; costo?: number | null; sku: string | null; attributes: unknown; imageUrl: string | null }>;
  lineas: Array<{ itemId: string; nombre: string | null; cantidad: number; recepcion: "bueno" | "danado"; reemplazo: boolean }>;
  dinero: { total: number; pagado: number; porValidar: number; saldo: number; reversas: Array<{ destino: DestinoDinero; monto: number; medio: string | null; operacion: string | null; notaCredito: boolean }> };
  costos: { ida: number; retorno: number; retornoEstimado: boolean; gastado: number; nuevo: number | null; asume: number };
  /** A dónde se envió la vez anterior. */
  destinoAnterior?: { department: string | null; province: string | null; district: string | null; agencia: string | null; agenciaId: string | null };
  decision: "nuevo_envio" | "anulado" | null; decididoPor: string | null; decididoEn: string | null; motivo: string | null;
  nuevo: {
    courierId: string | null; courier: string | null; ciudad: string | null; agenciaId: string | null; agencia: string | null; destino: DestinoRetorno | null;
    costo: number | null; monto: number; momento: MomentoPago | null; pagoId: string | null; pago: PagoNuevoEnvio;
  } | null;
  listo: { paquete: boolean; producto: boolean; pago: PagoNuevoEnvio };
  puedeEnviar: boolean; puedeCancelar: boolean; respuestaCourier: string | null; aviso: string | null;
  resultado: ResultadoRetorno | null; cerradoEn: string | null; cerradoPor: string | null; guiaActual: string | null; trackingActual: string | null;
}
export interface PermisosRetorno { operar: boolean; acordar: boolean; anular: boolean }
export interface ConfigRetornos { diasSinResolver: number; creditoDias: number; destinoDinero: DestinoDinero }
export interface ResumenRetornos { enCamino: number; demorados: number; porResolver: number; sinResolver: number; cerrados: number }
export type PestanaRetornos = "ret" | "res" | "cer";
export interface RetornosResponse {
  items: Retorno[]; total: number; pagina: number; porPagina: number; resumen: ResumenRetornos; couriers: string[]; config: ConfigRetornos; permisos: PermisosRetorno;
}
export interface RetornosPedido {
  retornos: Retorno[]; pedido: { pagado: number; porValidar: number; gastado: number } | null; permisos: PermisosRetorno; config: ConfigRetornos;
}
/** El retorno en curso que traen las listas de pedidos. */
export interface RetornoEtiqueta { id: string; estado: EstadoRetorno; nroEnvio: number; resultado: ResultadoRetorno | null; monto: number | null; pagado?: boolean; courier: string | null }
export interface FiltrosRetornos { tab: PestanaRetornos; page?: number; q?: string; courier?: string; desde?: string; hasta?: string; resultado?: string }
export interface ResultadoConfirmar { orderId: string; orderNumber: string | null; ok: boolean; retornoId?: string; code?: string; message?: string }
export interface NuevoEnvioInput {
  courier_id: string; destino: DestinoRetorno; agencia_id?: string | null; agencia?: string | null; monto: number; momento: MomentoPago; costo?: number;
}
export interface DineroInput { motivo: string; destino?: DestinoDinero; monto?: number; medio?: string; operacion?: string; nota_credito?: boolean }

const PEDIDOS = `${API.ventas}/order-header`;
const RUTA = `${PEDIDOS}/retornos`;
const uno = (id: string) => `${RUTA}/${encodeURIComponent(id)}`;
const enviar = async (id: string, accion: string, cuerpo: object = {}) => (await axiosAuth.post<Retorno>(`${uno(id)}/${accion}`, cuerpo)).data;

export const getRetornos = async (params: FiltrosRetornos, signal?: AbortSignal) => (await axiosAuth.get<RetornosResponse>(RUTA, { params, signal })).data;
export const getRetornosResumen = async (signal?: AbortSignal) => (await axiosAuth.get<ResumenRetornos>(`${RUTA}/resumen`, { signal })).data;
export const getRetornosPedido = async (orderId: string, signal?: AbortSignal) =>
  (await axiosAuth.get<RetornosPedido>(`${PEDIDOS}/${encodeURIComponent(orderId)}/retorno`, { signal })).data;
export const getConfigRetornos = async (signal?: AbortSignal) => (await axiosAuth.get<ConfigRetornos>(`${RUTA}/config`, { signal })).data;
export const guardarConfigRetornos = async (cuerpo: { dias_sin_resolver?: number; credito_dias?: number; destino_dinero?: DestinoDinero }) =>
  (await axiosAuth.put<ConfigRetornos>(`${RUTA}/config`, cuerpo)).data;
export const cotizarNuevoEnvio = async (
  params: { pedido_id: string; courier_id: string; department: string; province: string; district: string; agencia_id?: string; agencia?: string }, signal?: AbortSignal,
) => (await axiosAuth.get<{ costo: number | null }>(`${RUTA}/cotizar`, { params, signal })).data.costo;
export const confirmarRetorno = async (cuerpo: { pedido_ids: string[]; ya_pedido: boolean; pedido_en?: string; nro_solicitud?: string }) =>
  (await axiosAuth.post<{ resultados: ResultadoConfirmar[] }>(`${RUTA}/confirmar`, cuerpo)).data.resultados;
export const avanzarRetorno = async (id: string, estado: "en_camino" | "en_agencia_origen") => (await axiosAuth.patch<Retorno>(`${uno(id)}/estado`, { estado })).data;
export const cancelarRetorno = (id: string) => enviar(id, "cancelar");
export const recibirRetorno = (id: string, cuerpo: { almacen_id?: string; lineas: Array<{ order_item_id: string; cantidad: number; recepcion: "bueno" | "danado" }> }) => enviar(id, "recibir", cuerpo);
export const acordarNuevoEnvio = (id: string, cuerpo: NuevoEnvioInput) => enviar(id, "nuevo-envio", cuerpo);
export const separarReemplazo = (id: string) => enviar(id, "reemplazo");
export const enlazarPagoRetorno = (id: string, pago_id: string) => enviar(id, "pago", { pago_id });
export const enviarAOperaciones = (id: string) => enviar(id, "enviar-operaciones");
export const anularRetorno = (id: string, cuerpo: DineroInput) => enviar(id, "anular", cuerpo);
export const perderRetorno = (id: string, cuerpo: DineroInput & { respuesta_courier?: string }) => enviar(id, "perdido", cuerpo);
export const perderEnAgencia = async (orderId: string, cuerpo: DineroInput & { respuesta_courier?: string }) =>
  (await axiosAuth.post<Retorno>(`${PEDIDOS}/${encodeURIComponent(orderId)}/retorno/perdido`, cuerpo)).data;
/** El mismo registro de pagos de siempre: queda «por validar» y Finanzas lo aprueba. */
export const registrarPagoPedido = async (orderId: string, pago: { monto: number; metodo: string; operacion: string; archivo: File | null; fecha: string }) => {
  const cuerpo = new FormData();
  cuerpo.append("amount", pago.monto.toFixed(2));
  cuerpo.append("paymentMethod", pago.metodo);
  cuerpo.append("externalReference", pago.operacion);
  cuerpo.append("paymentDate", `${pago.fecha}T12:00:00-05:00`);
  if (pago.archivo) cuerpo.append("file", pago.archivo);
  return (await axiosAuth.post<{ id: string }>(`${API.ventas}/payments/orders/${encodeURIComponent(orderId)}/payments/with-proof`, cuerpo)).data;
};

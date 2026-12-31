import { useEffect, useMemo, useState } from "react";
import { API } from "@/lib/api";
import axiosAuth from "@/lib/axiosAuth";
import { mapWithLimit } from "@/lib/mapWithLimit";
import { isProviderSendableOrder } from "@/app/operaciones/guias/_components/guideProviderPending";
import { formatLimaDate, formatLimaTime } from "@/features/whatsapp/utils/lima-time.util";
import { canCheckReRegister, decideReRegister, type ShalomTrackSnapshot } from "@/components/shalom/shalomReRegister";

/** FEAT-43 T1c — una guía de Shalom de un pedido (`couriers.registros_courier`). */
export interface RegistroGuia {
  id: string;
  orderId: string;
  intento: number;
  origen: "api" | "manual";
  estado: "en_proceso" | "vigente" | "fallo" | "por_verificar" | "anulado" | "eliminado" | "cerrado_retorno";
  numeroGuia: string | null;
  codigo: string | null;
  oficina: string | null;
  costoEnvio: string | null;
  errorMensaje: string | null;
  creadoEn: string;
  /** Fecha de registro en Shalom + 24 h. */
  venceEn?: string | null;
  // FEAT-43 C2: faltan si responde un ms-courier anterior.
  /** El servidor confirmó que venció sin ingresar: sigue `vigente`, pero solo queda registrar otra guía. */
  vencidoEn?: string | null;
  ingresoEn?: string | null;
  costoFuente?: "api_guia" | null;
  consultaShalom?: "encontrada" | "no_encontrada" | "pendiente";
}

export interface DatosGuiaManual {
  numero: string;
  codigo: string;
  oficina?: string;
  clave?: string;
}

interface GuideOrder {
  id: string;
  status?: string | null;
  shalomStatus?: string | null;
  externalTrackingNumber?: string | null;
  shippingCode?: string | null;
}

const ruta = (guideId: string, orderId: string, accion: "manual" | "no-creada") =>
  `${API.courier}/shipping-guides/${guideId}/registros/${orderId}/${accion}`;

export const guardarGuiaManual = (guideId: string, orderId: string, datos: DatosGuiaManual) =>
  axiosAuth.post(ruta(guideId, orderId, "manual"), datos);
export const corregirGuiaManual = (guideId: string, orderId: string, datos: DatosGuiaManual) =>
  axiosAuth.patch(ruta(guideId, orderId, "manual"), datos);
export const eliminarGuiaManual = (guideId: string, orderId: string) => axiosAuth.delete(ruta(guideId, orderId, "manual"));
export const confirmarNoCreada = (guideId: string, orderId: string) => axiosAuth.post(ruta(guideId, orderId, "no-creada"));

/**
 * Guarda desde la fila de Rastreo la guía escrita a mano. Devuelve `false` si no corresponde al historial y hay que escribir
 * el pedido directo: el pedido no tiene guía de salida, o su número es de antes de la versión 2.3.
 */
export async function guardarGuiaEnFila(orderId: string, datos: DatosGuiaManual | "eliminar" | null, teniaGuia: boolean): Promise<boolean> {
  if (!datos) return false;
  const { data: guide } = await axiosAuth.get<{ id?: string } | null>(`${API.courier}/shipping-guides/order/${orderId}`);
  if (!guide?.id) return false;
  if (!teniaGuia) {
    if (datos === "eliminar") return false;
    await guardarGuiaManual(guide.id, orderId, datos);
    return true;
  }
  const { data } = await axiosAuth.get<{ registros?: RegistroGuia[] }>(`${API.courier}/shipping-guides/${guide.id}/registros`);
  if (!data?.registros?.some((r) => r.orderId === orderId && r.estado === "vigente")) return false;
  await (datos === "eliminar" ? eliminarGuiaManual(guide.id, orderId) : corregirGuiaManual(guide.id, orderId, datos));
  return true;
}

/**
 * Historial de los pedidos de una guía, en una sola petición. Se vuelve a pedir cuando se recarga la guía (`guide` es otro
 * objeto). Si falla queda vacío: la guía se ve igual, sin historial.
 */
export function useGuiaRegistros(guide: { id: string } | null): ReadonlyMap<string, RegistroGuia[]> {
  const [data, setData] = useState<{ guide: object | null; registros: RegistroGuia[] }>({ guide: null, registros: [] });
  useEffect(() => {
    if (!guide) return;
    const abort = new AbortController();
    axiosAuth
      .get<{ registros?: RegistroGuia[] }>(`${API.courier}/shipping-guides/${guide.id}/registros`, { signal: abort.signal, timeout: 15_000 })
      .then((res) => !abort.signal.aborted && setData({ guide, registros: res.data?.registros ?? [] }))
      .catch(() => !abort.signal.aborted && setData({ guide, registros: [] }));
    return () => abort.abort();
  }, [guide]);
  return useMemo(() => {
    const porPedido = new Map<string, RegistroGuia[]>();
    if (data.guide !== guide) return porPedido;
    for (const registro of data.registros) porPedido.set(registro.orderId, [...(porPedido.get(registro.orderId) ?? []), registro]);
    return porPedido;
  }, [data, guide]);
}

/** El intento que todavía no tiene resultado: mientras exista, el pedido no se registra ni se quita. */
export const registroAbierto = (registros: readonly RegistroGuia[] | undefined): RegistroGuia | undefined =>
  registros?.find((r) => r.estado === "en_proceso" || r.estado === "por_verificar");

/** El servidor ya preguntó a Shalom por la guía que tiene el pedido y la dio por vencida. */
export const vencidoEnServidor = (order: GuideOrder, registros: readonly RegistroGuia[] | undefined): boolean =>
  !!registros?.some((r) => r.estado === "vigente" && !!r.vencidoEn && r.numeroGuia === order.externalTrackingNumber);

/** Pasaron 24 horas, Shalom no lo movió y el pedido todavía no salió: lo marcó el servidor o lo dice el último estado. */
export function registroVencido(
  guide: { courierName?: string | null; status?: string | null },
  order: GuideOrder,
  snapshot: ShalomTrackSnapshot | null | undefined,
  now: number,
  registros?: readonly RegistroGuia[],
): boolean {
  if (!isProviderSendableOrder(order)) return false;
  const estado = decideReRegister(snapshot, now).kind;
  if (estado === "moved") return false;
  if (vencidoEnServidor(order, registros)) return true;
  return canCheckReRegister(guide, order) && estado === "offer";
}

/** «29/12 14:30», hora de Lima, si la guía vigente todavía no ingresó ni venció. */
export function horaDeVencimiento(
  registro: RegistroGuia | undefined,
  order: { shalomStatus?: string | null },
  now: number,
): string | null {
  if (registro?.estado !== "vigente" || registro.vencidoEn || registro.ingresoEn !== null || !registro.venceEn) return null;
  if (order.shalomStatus && !["PENDIENTE", "EXITOSO"].includes(order.shalomStatus)) return null;
  if (!(Date.parse(registro.venceEn) > now)) return null;
  return `${formatLimaDate(registro.venceEn).slice(0, 5)} ${formatLimaTime(registro.venceEn)}`;
}

/** Qué pasa con el costo que todavía no llegó. `null`: ya está, la guía no sirve o el servidor no lo informa. */
export function costoSinInformar(registro: RegistroGuia | undefined): "Trayendo de API" | "No encontrada en Shalom" | null {
  if (registro?.estado !== "vigente" || registro.vencidoEn || registro.costoEnvio || !registro.consultaShalom) return null;
  return registro.consultaShalom === "no_encontrada" ? "No encontrada en Shalom" : "Trayendo de API";
}

/**
 * Consulta a Shalom las guías vencidas justo antes de registrarlas otra vez. Devuelve las que se pueden registrar; las demás
 * ya ingresaron o no se pudieron confirmar. Shalom borra las vencidas y entonces no hay estado que leer: si `enServidor` ya la
 * dio por vencida, solo la frena un ingreso (ms-integrations la vuelve a revisar al registrar).
 */
export async function vencidosConfirmados<T extends GuideOrder>(
  companyId: string,
  orders: readonly T[],
  enServidor: (order: T) => boolean = () => false,
) {
  const estados = await mapWithLimit([...orders], 3, async (order) => {
    try {
      const { data } = await axiosAuth.post<ShalomTrackSnapshot>(`${API.integrations}/shalom/track`, {
        companyId,
        orderNumber: order.externalTrackingNumber,
        orderCode: order.shippingCode,
        refresh: true,
      });
      return decideReRegister(data, Date.now(), { requireFresh: true }).kind;
    } catch {
      return "unknown" as const;
    }
  });
  const registrable = (order: T, i: number) => estados[i] === "offer" || (estados[i] !== "moved" && enServidor(order));
  return {
    registrables: orders.filter(registrable),
    ingresados: orders.filter((_, i) => estados[i] === "moved"),
    sinConfirmar: orders.filter((order, i) => estados[i] !== "moved" && !registrable(order, i)),
  };
}

const GRIS = "border-[#c7ccd4] bg-[#f3f5f7] text-[#3f4654] dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300";
const ROJO = "border-[#f3b4b4] bg-[#fdecec] text-[#b91c1c] dark:border-red-800 dark:bg-red-950/40 dark:text-red-300";
const NARANJA = "border-[#f1bf8e] bg-[#fff0e0] text-[#9a3f05] dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-300";
const VERDE = "border-[#a9dcbd] bg-[#eaf7ef] text-[#17663a] dark:border-green-800 dark:bg-green-950/40 dark:text-green-300";
const AZUL = "border-[#b7cff5] bg-[#eff5ff] text-[#1f4fc7] dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300";

export const REGISTRO_VENCIDO = { texto: "Registro vencido", clase: NARANJA };

/** Estado de la guía de Shalom del pedido, con los textos y colores de la versión 2.3. */
export function estadoGuiaShalom(
  order: GuideOrder,
  abierto: RegistroGuia | undefined,
  vencido: boolean,
): { texto: string; clase: string } {
  if (abierto) return abierto.estado === "en_proceso" ? { texto: "Registrando", clase: AZUL } : { texto: "Por verificar", clase: NARANJA };
  if (vencido) return REGISTRO_VENCIDO;
  const estado = order.shalomStatus;
  if (estado === "FALLIDO") return { texto: "Falló registro", clase: ROJO };
  if (!estado) return order.externalTrackingNumber ? { texto: "REGISTRADO", clase: VERDE } : { texto: "Sin enviar", clase: GRIS };
  if (estado === "PENDIENTE" || estado === "EXITOSO") return { texto: "REGISTRADO", clase: VERDE };
  if (estado === "ENTREGADO") return { texto: "ENTREGADO", clase: VERDE };
  if (estado === "DEVUELTO") return { texto: "Devuelto", clase: GRIS };
  return { texto: estado, clase: AZUL };
}

export const ESTADO_REGISTRO: Record<RegistroGuia["estado"], { texto: string; clase: string }> = {
  en_proceso: { texto: "Registrando", clase: AZUL },
  por_verificar: { texto: "Por verificar", clase: NARANJA },
  vigente: { texto: "Vigente", clase: VERDE },
  fallo: { texto: "Falló registro", clase: ROJO },
  anulado: { texto: "Anulada", clase: GRIS },
  eliminado: { texto: "Eliminada", clase: GRIS },
  cerrado_retorno: { texto: "Cerrada: volvió sin recogerse", clase: GRIS },
};

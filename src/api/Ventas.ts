// FEAT-24 SEC: ms-ventas pide el JWT de la empresa en `order-header` (axiosAuth lo agrega y lo renueva).
import axios from "@/lib/axiosAuth";
import { API } from "@/lib/api";
import {
  ICreateOrderHeader,
  ICreateOrderHeaderPlusItems,
  IUpdateOrderHeaderDto,
  ICreateOrderItemsDto,
  ICreatePaymentDto,
  IUpdatePaymentDto,
} from "./Interfaces";

// Crear cabecera de orden
export const createOrderHeader = async (payload: ICreateOrderHeader) => {
  const { data } = await axios.post(`${API.ventas}/order-header`, payload);
  return data;
};

// Crear orden con ítems
export const createOrderWithItems = async (
  payload: ICreateOrderHeaderPlusItems,
) => {
  const { data } = await axios.post(
    `${API.ventas}/order-header/orderPlusItems`,
    payload,
  );
  return data;
};

// Obtener todas las órdenes
export const getOrders = async () => {
  const { data } = await axios.get(`${API.ventas}/order-header`);
  return data;
};

// Obtener todas las órdenes de una compañía (usado por módulo Administración)
export const getOrdersByCompany = async (
  companyId: string,
  fromDate?: string,
  toDate?: string,
) => {
  const { data } = await axios.get(`${API.ventas}/order-header/company/${companyId}`, {
    params: { fromDate, toDate },
  });
  return data;
};

// Obtener una orden por ID
export const getOrderById = async (orderId: string) => {
  const { data } = await axios.get(`${API.ventas}/order-header/${orderId}`);
  return data;
};

// Actualizar cabecera
export const updateOrderHeader = async (
  orderId: string,
  payload: IUpdateOrderHeaderDto,
) => {
  const { data } = await axios.patch(
    `${API.ventas}/order-header/${orderId}`,
    payload,
  );
  return data;
};

// Eliminar cabecera
export const deleteOrderHeader = async (orderId: string) => {
  const { data } = await axios.delete(`${API.ventas}/order-header/${orderId}`);
  return data;
};

// Recalcular totales de orden
export const recalculateOrder = async (orderId: string) => {
  const { data } = await axios.post(
    `${API.ventas}/order-header/${orderId}/recalculate`,
  );
  return data;
};

// Agregar ítem a orden
export const addOrderItem = async (
  orderId: string,
  payload: ICreateOrderItemsDto,
) => {
  const { data } = await axios.post(
    `${API.ventas}/order/${orderId}/items`,
    payload,
  );
  return data;
};

// Eliminar ítem de orden
export const deleteOrderItem = async (orderId: string, itemId: string) => {
  const { data } = await axios.delete(
    `${API.ventas}/order/${orderId}/items/${itemId}`,
  );
  return data;
};

// Crear pago general
export const createPayment = async (payload: ICreatePaymentDto) => {
  const { data } = await axios.post(`${API.ventas}/payment`, payload);
  return data;
};

// Obtener todos los pagos
export const getPayments = async () => {
  const { data } = await axios.get(`${API.ventas}/payment`);
  return data;
};

// Obtener un pago por ID
export const getPaymentById = async (paymentId: string) => {
  const { data } = await axios.get(`${API.ventas}/payment/${paymentId}`);
  return data;
};

// Actualizar un pago
export const updatePayment = async (
  paymentId: string,
  payload: IUpdatePaymentDto,
) => {
  const { data } = await axios.patch(
    `${API.ventas}/payment/${paymentId}`,
    payload,
  );
  return data;
};

// Eliminar un pago
export const deletePayment = async (paymentId: string) => {
  const { data } = await axios.delete(`${API.ventas}/payment/${paymentId}`);
  return data;
};

// Crear pago asociado a orden
export const createPaymentForOrder = async (
  orderId: string,
  payload: ICreatePaymentDto,
) => {
  const { data } = await axios.post(
    `${API.ventas}/payments/orders/${orderId}`,
    payload,
  );
  return data;
};

// Obtener pagos por orden
export const getPaymentsByOrder = async (orderId: string) => {
  const { data } = await axios.get(
    `${API.ventas}/order-header/${orderId}/payment`,
  );
  return data;
};

// Actualizar pago por orden
export const updatePaymentForOrder = async (
  orderId: string,
  paymentId: string,
  payload: IUpdatePaymentDto,
) => {
  const { data } = await axios.patch(
    `${API.ventas}/order-header/${orderId}/payment/${paymentId}`,
    payload,
  );
  return data;
};

// Eliminar pago de una orden
export const deletePaymentForOrder = async (
  orderId: string,
  paymentId: string,
) => {
  const { data } = await axios.delete(
    `${API.ventas}/order-header/${orderId}/payment/${paymentId}`,
  );
  return data;
};

// Revertir un pago
export const revertPayment = async (paymentId: string) => {
  const { data } = await axios.post(
    `${API.ventas}/payment/${paymentId}/revert`,
  );
  return data;
};

export const getLogVentas = async (orderId: string) => {
  const { data } = await axios.get(`${API.ventas}/log-ventas/${orderId}`);
  return data;
};

// Comisión por vendedora: porcentaje opcional (0-100) configurado por empresa.
export interface SellerCommission {
  sellerKey: string;
  sellerName: string | null;
  percent: number;
}

export const getSellerCommissions = async (
  companyId: string,
): Promise<SellerCommission[]> => {
  const { data } = await axios.get(
    `${API.ventas}/order-header/company/${companyId}/seller-commissions`,
  );
  return data;
};

// percent null quita la comisión de esa vendedora.
export const setSellerCommission = async (
  companyId: string,
  payload: { sellerId: string; sellerName?: string; percent: number | null },
) => {
  const { data } = await axios.put(
    `${API.ventas}/order-header/company/${companyId}/seller-commissions`,
    payload,
  );
  return data;
};

// Obtener resumen por vendedores
export const getSellerSummary = async (companyId: string, fromDate?: string, toDate?: string) => {
  const qs = new URLSearchParams();
  if (fromDate) qs.set("fromDate", fromDate);
  if (toDate) qs.set("toDate", toDate);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const { data } = await axios.get(
    `${API.ventas}/order-header/summary/company/${companyId}/sellers${suffix}`,
  );
  return data;
};

/** FEAT-39 T5 R8 — una edición del costo de envío de un pedido (montos en soles). */
export interface ShippingCostHistoryEntry {
  field: string;
  oldValue: number | null;
  newValue: number | null;
  /** Fuente después del cambio. */
  source: string | null;
  /** Fuente anterior (solo en la fila `field: 'source'`). */
  oldSource?: string | null;
  actorId: string | null;
  /** LIQUIDACION, GUIA o PAGO. */
  origin: string;
  createdAt: string;
}

// Historial de ediciones del costo de envío (Finanzas o VIEW_SHIPPING_COSTS). Sin la migración, ms-ventas devuelve [].
export const getShippingCostHistory = async (
  orderId: string,
  signal?: AbortSignal,
): Promise<ShippingCostHistoryEntry[]> => {
  const { data } = await axios.get(
    `${API.ventas}/order-header/${encodeURIComponent(orderId)}/shipping-cost-history`,
    { signal },
  );
  return Array.isArray(data) ? data : [];
};

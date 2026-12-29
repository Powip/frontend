import { API } from "@/lib/api";
import axiosAuth from "@/lib/axiosAuth";

/** FEAT-44 T5 — lo que el cliente tiene a favor (de un cambio o de un anticipo). Quien decide es ms-ventas. */
export interface SaldoCliente {
  disponible: number;
  saldos: Array<{ id: string; disponible: number; origen: string; codigo: string | null; fecha: string }>;
}

export const getSaldoCliente = async (cliente: { id: string; telefono?: string | null }, signal?: AbortSignal): Promise<SaldoCliente> =>
  (await axiosAuth.get<SaldoCliente>(`${API.ventas}/order-header/saldo-favor`, { params: { clienteId: cliente.id, ...(cliente.telefono ? { telefono: cliente.telefono } : {}) }, signal })).data;

/** Cuánto saldo entra en la venta: nunca más que lo que falta pagar. */
export const saldoQueEntra = (disponible: number, total: number, adelanto: number) =>
  Math.max(0, Math.round(Math.min(disponible, total - adelanto) * 100) / 100);

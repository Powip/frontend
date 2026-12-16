import { Client } from "@/interfaces/ICliente";
import { GATEWAY } from "@/lib/gateway";
import axiosAuth from "@/lib/axiosAuth";
import axios from "axios";

const API_VENTAS = GATEWAY.ventas;

export interface ClientHistory {
  purchases: number;
  rejections: number;
  /** Total entregado, sin envío. */
  spent: number;
  lastPurchaseAt: string | null;
}

export async function fetchClientHistory(clientId: string): Promise<ClientHistory> {
  return (await axiosAuth.get<ClientHistory>(`${API_VENTAS}/clients/${clientId}/history`)).data;
}

export async function fetchClientByPhone(
  companyId: string,
  phone: string
): Promise<Client | null> {
  try {
    const res = await axiosAuth.get(
      `${API_VENTAS}/clients/company/${companyId}/phone/${encodeURIComponent(phone)}`
    );
    const data = res.data;
    return {
      id: data.id,
      companyId: data.companyId,
      fullName: data.fullName,
      phoneNumber: data.phoneNumber,
      email: data.email ?? null,
      documentType: data.documentType,
      documentNumber: data.documentNumber,
      clientType: data.clientType,
      province: data.province,
      city: data.city,
      district: data.district,
      address: data.address,
      reference: data.reference,
      latitude: data.latitude,
      longitude: data.longitude,
      googleMapsUrl: data.googleMapsUrl,
      isActive: data.isActive,
    };
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 404) {
      return null;
    }
    throw new Error("Error fetching client");
  }
}

/** Todos los clientes de la empresa; la búsqueda por nombre o documento se filtra en el frontend. */
export async function fetchClientsByCompany(companyId: string): Promise<Client[]> {
  const res = await axiosAuth.get<Client[]>(`${API_VENTAS}/clients/company/${companyId}`);
  return res.data ?? [];
}

export async function createClient(payload: {
  companyId: string;
  fullName: string;
  phoneNumber?: string;
  email?: string;
  documentType?: string;
  documentNumber?: string;
  clientType: "TRADICIONAL" | "MAYORISTA";
  province: string;
  city: string;
  district: string;
  address: string;
  reference?: string;
  latitude?: number;
  longitude?: number;
  googleMapsUrl?: string;
}): Promise<Client> {
  const res = await axiosAuth.post(`${API_VENTAS}/clients`, payload);
  return res.data;
}

export type UpdateClientPayload = Partial<{
  companyId: string;
  fullName: string;
  phoneNumber: string;
  email: string | null;
  documentType: string | null;
  documentNumber: string | null;
  clientType: "TRADICIONAL" | "MAYORISTA";
  province: string;
  city: string;
  district: string;
  address: string;
  reference: string | null;
  latitude: number | null;
  longitude: number | null;
  googleMapsUrl: string | null;
  /** Los pedidos sin dirección propia se quedan con la que tenía la ficha antes de este cambio. */
  keepOrderAddresses: boolean;
}>;

export async function updateClient(
  id: string,
  payload: UpdateClientPayload,
): Promise<Client> {
  const res = await axiosAuth.patch(`${API_VENTAS}/clients/${id}`, payload);
  return res.data;
}

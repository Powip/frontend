import axiosAuth from "@/lib/axiosAuth";
import { API } from "@/lib/api";
import { getOlvaAgenciesApi } from "@/features/olva/olva-agency/api/olva-agency.api";
import { fetchShalomAgencyOptions } from "@/services/shalomService";
import type { AgencyChoiceInput, AgencyCourier, AgencyOption, ChatZone, ConversationContext } from "@/types/crmContext";

const BASE = `${API.crm}/crm/conversations`;

export async function getConversationContext(id: string): Promise<ConversationContext> {
  return (await axiosAuth.get<ConversationContext>(`${BASE}/${encodeURIComponent(id)}/context`)).data;
}

/** «Zona sin confirmar» → la vendedora la pone. `null` vuelve a lo automático. */
export async function setConversationZone(
  id: string,
  zone: ChatZone | null,
  city?: string | null,
): Promise<ConversationContext> {
  return (await axiosAuth.patch<ConversationContext>(`${BASE}/${encodeURIComponent(id)}/zone`, { zone, city: city ?? null }))
    .data;
}

/** CRM v19 (cap. 35): la vendedora elige el producto del chat. `null` vuelve a lo automático. */
export async function setConversationProduct(
  id: string,
  productId: string | null,
  name?: string | null,
): Promise<ConversationContext> {
  return (
    await axiosAuth.patch<ConversationContext>(`${BASE}/${encodeURIComponent(id)}/product`, { productId, name: name ?? null })
  ).data;
}

export async function setConversationAgency(id: string, input: AgencyChoiceInput): Promise<ConversationContext> {
  return (await axiosAuth.patch<ConversationContext>(`${BASE}/${encodeURIComponent(id)}/agency`, input)).data;
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim();

/**
 * Agencias de una ciudad desde la API del courier (Configuración › Couriers). Shalom se busca
 * por término y se queda con las de esa provincia o departamento; Olva filtra por provincia.
 */
export async function getAgenciesForCity(courier: AgencyCourier, city: string): Promise<AgencyOption[]> {
  const c = fold(city);
  if (!c) return [];
  if (courier === "shalom") {
    const list = (await fetchShalomAgencyOptions(city)) ?? [];
    const sameCity = list.filter((a) => fold(a.provincia) === c || fold(a.departamento) === c);
    return (sameCity.length ? sameCity : list).map((a) => ({
      courier,
      id: a.id_agencia,
      name: a.nombre_agencia,
      address: a.direccion,
    }));
  }
  const { results } = await getOlvaAgenciesApi({ province: city });
  return (results ?? []).map((a) => ({ courier, id: a.code, name: a.name, address: a.address }));
}

import axiosAuth from "@/lib/axiosAuth";
import { API } from "@/lib/api";
import type {
  CorePromosResponse,
  PackSettings,
  PackSettingsPatch,
  StoreProduct,
  StoreProductPatch,
} from "@/types/crmStoreProducts";

const BASE = `${API.crm}/crm/store-products`;
const enc = encodeURIComponent;

export async function listStoreProducts(storeId: string): Promise<StoreProduct[]> {
  const data = (await axiosAuth.get<StoreProduct[]>(BASE, { params: { storeId } })).data;
  return Array.isArray(data) ? data : [];
}

/** Supervisor o administrador. Devuelve la lista completa de la tienda. */
export async function addStoreProducts(storeId: string, productIds: string[]): Promise<StoreProduct[]> {
  return (await axiosAuth.post<StoreProduct[]>(BASE, { storeId, productIds })).data;
}

/** Supervisor o administrador. */
export async function updateStoreProduct(id: string, patch: StoreProductPatch): Promise<StoreProduct> {
  return (await axiosAuth.patch<StoreProduct>(`${BASE}/${enc(id)}`, patch)).data;
}

/** Supervisor o administrador: quita el producto de la lista (no lo borra del catálogo). */
export async function removeStoreProduct(id: string): Promise<void> {
  await axiosAuth.delete(`${BASE}/${enc(id)}`);
}

/** Promociones vigentes de Core para la tienda (todas; `inCrm` dice cuáles aplica el chat) y la regla de precio. */
export async function getStorePromos(storeId: string): Promise<CorePromosResponse> {
  const data = (await axiosAuth.get<CorePromosResponse>(`${BASE}/promos`, { params: { storeId } })).data;
  return {
    promos: Array.isArray(data?.promos) ? data.promos : [],
    priceRule: data?.priceRule === "promo" || data?.priceRule === "pauta" ? data.priceRule : "menor",
  };
}

/** Reglas de packs en el chat y packs apagados (v16, 18.1). */
export async function getPackSettings(): Promise<PackSettings> {
  return (await axiosAuth.get<PackSettings>(`${BASE}/packs/settings`)).data;
}

export async function savePackSettings(patch: PackSettingsPatch): Promise<PackSettings> {
  return (await axiosAuth.put<PackSettings>(`${BASE}/packs/settings`, patch)).data;
}

/** Interruptor «En el chat» de un pack (el pack sigue activo en Core). */
export async function setPackInChat(packId: string, enabled: boolean): Promise<PackSettings> {
  return (await axiosAuth.put<PackSettings>(`${BASE}/packs/${encodeURIComponent(packId)}/chat`, { enabled })).data;
}

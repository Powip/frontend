import axiosAuth from "@/lib/axiosAuth";
import { API } from "@/lib/api";
import type {
  RvAttachable,
  RvConfig,
  RvConfigInput,
  RvConversation,
  RvList,
  RvSendInput,
} from "@/types/crmRompeVisto";

const BASE = `${API.crm}/crm/rompe-visto`;
const enc = encodeURIComponent;

export async function listRompeVistos(params: { assignee?: string; storeId?: string } = {}): Promise<RvList> {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => !!v));
  return (await axiosAuth.get<RvList>(BASE, { params: clean })).data;
}

export async function getRvConfig(storeProductId: string): Promise<RvConfig> {
  return (await axiosAuth.get<RvConfig>(`${BASE}/products/${enc(storeProductId)}`)).data;
}

export async function listRvMaterials(storeProductId: string): Promise<RvAttachable[]> {
  const data = (await axiosAuth.get<RvAttachable[]>(`${BASE}/products/${enc(storeProductId)}/materials`)).data;
  return Array.isArray(data) ? data : [];
}

export async function saveRvConfig(storeProductId: string, input: RvConfigInput): Promise<RvConfig> {
  return (await axiosAuth.put<RvConfig>(`${BASE}/products/${enc(storeProductId)}`, input)).data;
}

export async function getRvConversation(conversationId: string): Promise<RvConversation> {
  return (await axiosAuth.get<RvConversation>(`${BASE}/conversations/${enc(conversationId)}`)).data;
}

export async function startRv(conversationId: string, storeProductId: string): Promise<RvConversation> {
  return (await axiosAuth.post<RvConversation>(`${BASE}/conversations/${enc(conversationId)}/start`, { storeProductId })).data;
}

export async function pauseRv(conversationId: string, paused: boolean): Promise<RvConversation> {
  return (await axiosAuth.post<RvConversation>(`${BASE}/conversations/${enc(conversationId)}/pause`, { paused })).data;
}

export async function stopRv(conversationId: string): Promise<RvConversation> {
  return (await axiosAuth.post<RvConversation>(`${BASE}/conversations/${enc(conversationId)}/stop`, {})).data;
}

export async function sendRv(conversationId: string, input: RvSendInput): Promise<{ chat: RvConversation }> {
  return (await axiosAuth.post<{ chat: RvConversation }>(`${BASE}/conversations/${enc(conversationId)}/send`, input)).data;
}

export async function removeMyRvVersion(storeProductId: string, position: number): Promise<void> {
  await axiosAuth.delete(`${BASE}/my-versions/${enc(storeProductId)}/${position}`);
}

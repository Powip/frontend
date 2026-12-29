import axiosAuth from "@/lib/axiosAuth";
import { API } from "@/lib/api";
import type { AttachableMaterial, QuickReply, QuickReplyInput, QuickReplyPatch } from "@/types/crmQuickReplies";

const BASE = `${API.crm}/crm/quick-replies`;
const enc = encodeURIComponent;
const params = (storeId: string | null) => (storeId ? { storeId } : {});

/** Las del negocio de la tienda (o de todas) y las mías. */
export async function listQuickReplies(storeId: string | null): Promise<QuickReply[]> {
  const data = (await axiosAuth.get<QuickReply[]>(BASE, { params: params(storeId) })).data;
  return Array.isArray(data) ? data : [];
}

/** Foto, video, audio o PDF publicado que se puede adjuntar. */
export async function listAttachableMaterials(storeId: string | null): Promise<AttachableMaterial[]> {
  const data = (await axiosAuth.get<AttachableMaterial[]>(`${BASE}/materials`, { params: params(storeId) })).data;
  return Array.isArray(data) ? data : [];
}

/** «Todo el equipo» solo lo crea el administrador. */
export async function createQuickReply(input: QuickReplyInput): Promise<QuickReply> {
  return (await axiosAuth.post<QuickReply>(BASE, input)).data;
}

export async function updateQuickReply(id: string, patch: QuickReplyPatch): Promise<QuickReply> {
  return (await axiosAuth.patch<QuickReply>(`${BASE}/${enc(id)}`, patch)).data;
}

export async function removeQuickReply(id: string): Promise<void> {
  await axiosAuth.delete(`${BASE}/${enc(id)}`);
}

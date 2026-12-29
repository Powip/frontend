import axiosAuth from "@/lib/axiosAuth";
import { API } from "@/lib/api";
import type { Conversation } from "@/types/crm";
import type { ChatQueue, TeamScope, UserScopeInput } from "@/types/crmQueues";

const BASE = `${API.crm}/crm`;

/** «Mover a…»: cambia la cola del chat a mano. */
export async function moveConversationQueue(id: string, queue: ChatQueue): Promise<Conversation> {
  return (
    await axiosAuth.patch<Conversation>(`${BASE}/conversations/${encodeURIComponent(id)}/queue`, { queue })
  ).data;
}

/** Matriz «Quién atiende qué» (la ve la supervisora; la cambia la administradora). */
export async function getTeamScope(): Promise<TeamScope> {
  const data = (await axiosAuth.get<TeamScope>(`${BASE}/team/scope`)).data;
  return {
    queuesEnabled: !!data?.queuesEnabled,
    codMax: data?.codMax ?? 2,
    stores: data?.stores ?? [],
    members: data?.members ?? [],
  };
}

export async function setUserScope(
  userId: string,
  input: UserScopeInput,
): Promise<{ userId: string; storeIds: string[]; queues: ChatQueue[] }> {
  return (await axiosAuth.put(`${BASE}/team/scope/${encodeURIComponent(userId)}`, input)).data;
}

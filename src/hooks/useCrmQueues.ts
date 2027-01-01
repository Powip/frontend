"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { crmKeys } from "@/lib/crmSse";
import { crmError } from "@/services/crmService";
import { getTeamScope, moveConversationQueue, setUserScope } from "@/services/crmQueues";
import type { Conversation } from "@/types/crm";
import { QUEUE_LABELS, type ChatQueue, type UserScopeInput } from "@/types/crmQueues";

export const queueKeys = {
  teamScope: ["crm", "team-scope"] as const,
};

/** «Mover a…» desde el chat: refresca el chat, la lista y los contadores. */
export function useMoveQueue(conversationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (queue: ChatQueue) => moveConversationQueue(conversationId, queue),
    onSuccess: (conv: Conversation, queue) => {
      qc.setQueryData(crmKeys.conversation(conversationId), conv);
      qc.invalidateQueries({ queryKey: crmKeys.conversations });
      qc.invalidateQueries({ queryKey: crmKeys.summary });
      qc.invalidateQueries({ queryKey: crmKeys.messages(conversationId) });
      toast.success(`Chat movido a ${QUEUE_LABELS[queue].name}`);
    },
    onError: (err) => toast.error(crmError(err).message),
  });
}

export function useTeamScope(enabled = true) {
  return useQuery({ queryKey: queueKeys.teamScope, queryFn: getTeamScope, retry: false, enabled });
}

export function useSetUserScope() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, input }: { userId: string; input: UserScopeInput }) => setUserScope(userId, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queueKeys.teamScope });
      qc.invalidateQueries({ queryKey: crmKeys.summary });
      qc.invalidateQueries({ queryKey: crmKeys.conversations });
      qc.invalidateQueries({ queryKey: ["crm", "health"] });
    },
  });
}

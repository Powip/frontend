"use client";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getRvConfig,
  getRvConversation,
  listRompeVistos,
  listRvMaterials,
  pauseRv,
  removeMyRvVersion,
  saveRvConfig,
  sendRv,
  startRv,
  stopRv,
} from "@/services/crmRompeVisto";
import type { RvConfigInput, RvConversation, RvSendInput } from "@/types/crmRompeVisto";

export const rvKeys = {
  all: ["crm", "rompe-visto"] as const,
  list: (assignee: string) => ["crm", "rompe-visto", "list", assignee] as const,
  config: (id: string) => ["crm", "rompe-visto", "config", id] as const,
  materials: (id: string) => ["crm", "rompe-visto", "materials", id] as const,
  conversation: (id: string) => ["crm", "rompe-visto", "conversation", id] as const,
};

export function useRompeVistos(assignee = "") {
  return useQuery({
    queryKey: rvKeys.list(assignee),
    queryFn: () => listRompeVistos({ assignee }),
    retry: false,
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
}

export function useRvConfig(storeProductId: string | null) {
  return useQuery({
    queryKey: rvKeys.config(storeProductId ?? ""),
    queryFn: () => getRvConfig(storeProductId!),
    enabled: !!storeProductId,
    retry: false,
  });
}

export function useRvMaterials(storeProductId: string | null) {
  return useQuery({
    queryKey: rvKeys.materials(storeProductId ?? ""),
    queryFn: () => listRvMaterials(storeProductId!),
    enabled: !!storeProductId,
    retry: false,
    staleTime: 60_000,
  });
}

export function useSaveRvConfig(storeProductId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: RvConfigInput) => saveRvConfig(storeProductId, input),
    onSuccess: (data) => {
      qc.setQueryData(rvKeys.config(storeProductId), data);
      void qc.invalidateQueries({ queryKey: rvKeys.all });
    },
  });
}

export function useRvConversation(conversationId: string | null) {
  return useQuery({
    queryKey: rvKeys.conversation(conversationId ?? ""),
    queryFn: () => getRvConversation(conversationId!),
    enabled: !!conversationId,
    retry: false,
    refetchInterval: 60_000,
  });
}

/** Empezar, pausar, quitar y enviar. Todas refrescan el chat y la pantalla «Rompe vistos». */
export function useRvActions(conversationId: string) {
  const qc = useQueryClient();
  const done = (data: RvConversation) => {
    qc.setQueryData(rvKeys.conversation(conversationId), data);
    void qc.invalidateQueries({ queryKey: ["crm", "rompe-visto", "list"] });
  };
  return {
    start: useMutation({ mutationFn: (storeProductId: string) => startRv(conversationId, storeProductId), onSuccess: done }),
    pause: useMutation({ mutationFn: (paused: boolean) => pauseRv(conversationId, paused), onSuccess: done }),
    stop: useMutation({ mutationFn: () => stopRv(conversationId), onSuccess: done }),
    send: useMutation({
      mutationFn: (input: RvSendInput) => sendRv(conversationId, input),
      onSuccess: (data) => {
        done(data.chat);
        void qc.invalidateQueries({ queryKey: ["crm", "conversations"] });
      },
    }),
  };
}

export function useRemoveMyRvVersion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ storeProductId, position }: { storeProductId: string; position: number }) =>
      removeMyRvVersion(storeProductId, position),
    onSuccess: () => void qc.invalidateQueries({ queryKey: rvKeys.all }),
  });
}

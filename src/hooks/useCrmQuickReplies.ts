"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createQuickReply,
  listAttachableMaterials,
  listQuickReplies,
  removeQuickReply,
  updateQuickReply,
} from "@/services/crmQuickReplies";
import type { QuickReplyInput, QuickReplyPatch } from "@/types/crmQuickReplies";

export const quickReplyKeys = {
  all: ["crm", "quick-replies"] as const,
  list: (storeId: string | null) => ["crm", "quick-replies", "list", storeId ?? ""] as const,
  materials: (storeId: string | null) => ["crm", "quick-replies", "materials", storeId ?? ""] as const,
};

export function useQuickReplies(storeId: string | null, enabled = true) {
  return useQuery({
    queryKey: quickReplyKeys.list(storeId),
    queryFn: () => listQuickReplies(storeId),
    enabled,
    retry: false,
    staleTime: 60_000,
  });
}

export function useAttachableMaterials(storeId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: quickReplyKeys.materials(storeId),
    queryFn: () => listAttachableMaterials(storeId),
    enabled,
    retry: false,
    staleTime: 60_000,
  });
}

/** Crear, editar y quitar refrescan todas las listas (una respuesta «de todas las tiendas» sale en todas). */
export function useQuickReplyActions() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: [...quickReplyKeys.all, "list"] });
  return {
    create: useMutation({ mutationFn: (input: QuickReplyInput) => createQuickReply(input), onSuccess: refresh }),
    update: useMutation({
      mutationFn: ({ id, patch }: { id: string; patch: QuickReplyPatch }) => updateQuickReply(id, patch),
      onSuccess: refresh,
    }),
    remove: useMutation({ mutationFn: (id: string) => removeQuickReply(id), onSuccess: refresh }),
  };
}

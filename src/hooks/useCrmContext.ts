"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { crmKeys } from "@/lib/crmSse";
import { crmError } from "@/services/crmService";
import {
  getAgenciesForCity,
  getConversationContext,
  setConversationAgency,
  setConversationProduct,
  setConversationZone,
} from "@/services/crmContext";
import type { AgencyChoiceInput, AgencyCourier, ChatZone, ConversationContext } from "@/types/crmContext";

export const contextKeys = {
  context: (id: string) => ["crm", "conversation-context", id] as const,
  agencies: (courier: AgencyCourier, city: string) => ["crm", "agencies", courier, city] as const,
};

/** Barra de contexto del chat. Sin reintentos: si ms-crm no responde, el chat sigue sin ella. */
export function useConversationContext(id: string | undefined) {
  return useQuery({
    queryKey: contextKeys.context(id ?? ""),
    queryFn: () => getConversationContext(id as string),
    enabled: !!id,
    retry: false,
    staleTime: 60_000,
  });
}

export function useSetZone(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ zone, city }: { zone: ChatZone | null; city?: string | null }) => setConversationZone(id, zone, city),
    onSuccess: (ctx: ConversationContext) => qc.setQueryData(contextKeys.context(id), ctx),
    onError: (err) => toast.error(crmError(err).message),
  });
}

/** CRM v19 (cap. 35): cambia el producto del chat; deja la nota en el historial. */
export function useSetConversationProduct(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, name }: { productId: string | null; name?: string | null }) =>
      setConversationProduct(id, productId, name),
    onSuccess: (ctx: ConversationContext) => {
      qc.setQueryData(contextKeys.context(id), ctx);
      qc.invalidateQueries({ queryKey: crmKeys.messages(id) });
    },
    onError: (err) => toast.error(crmError(err).message),
  });
}

export function useSetAgency(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AgencyChoiceInput) => setConversationAgency(id, input),
    onSuccess: (ctx: ConversationContext) => {
      qc.setQueryData(contextKeys.context(id), ctx);
      qc.invalidateQueries({ queryKey: crmKeys.messages(id) });
    },
    onError: (err) => toast.error(crmError(err).message),
  });
}

/** Agencias de la ciudad: solo cuando la vendedora abre la lista. */
export function useAgencies(courier: AgencyCourier, city: string, enabled: boolean) {
  return useQuery({
    queryKey: contextKeys.agencies(courier, city),
    queryFn: () => getAgenciesForCity(courier, city),
    enabled: enabled && !!city,
    retry: false,
    staleTime: 10 * 60_000,
  });
}

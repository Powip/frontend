"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { sunatDocumentKeys } from "../sunat-document/keys/sunat-document.keys";
import {
  approveCreditNoteRequestApi,
  type CreditNoteRequest,
  createCreditNoteRequestApi,
  getCreditNoteApprovalSettingsApi,
  listCreditNoteRequestsApi,
  rejectCreditNoteRequestApi,
} from "./credit-note-request.api";

// Las claves llevan empresa y usuario: la dueña ve todas, los demás solo las suyas.
export const creditNoteRequestKeys = {
  all: ["credit-note-requests"] as const,
  settings: (companyId: string, userId: string) =>
    [...creditNoteRequestKeys.all, "settings", companyId, userId] as const,
  list: (companyId: string, userId: string) =>
    [...creditNoteRequestKeys.all, "list", companyId, userId] as const,
};

function useIds() {
  const { auth } = useAuth();
  return { companyId: auth?.company?.id ?? "", userId: auth?.user?.id ?? "" };
}

export function useCreditNoteApprovalSettings(enabled = true) {
  const { companyId, userId } = useIds();
  return useQuery({
    queryKey: creditNoteRequestKeys.settings(companyId, userId),
    queryFn: ({ signal }) => getCreditNoteApprovalSettingsApi(signal),
    enabled: enabled && Boolean(companyId),
    retry: false,
    staleTime: 60_000,
  });
}

export function useCreditNoteRequests(enabled = true) {
  const { companyId, userId } = useIds();
  return useQuery({
    queryKey: creditNoteRequestKeys.list(companyId, userId),
    queryFn: ({ signal }) => listCreditNoteRequestsApi(signal),
    enabled: enabled && Boolean(companyId),
    retry: false,
    refetchInterval: 60_000,
  });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return async (alsoDocuments: boolean) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: creditNoteRequestKeys.all }),
      ...(alsoDocuments
        ? [
            queryClient.invalidateQueries({ queryKey: ["business-tax-documents"] }),
            queryClient.invalidateQueries({ queryKey: sunatDocumentKeys.all }),
          ]
        : []),
    ]);
  };
}

export function useCreateCreditNoteRequest() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: createCreditNoteRequestApi,
    onSuccess: () => invalidate(false),
  });
}

export function useApproveCreditNoteRequest() {
  const invalidate = useInvalidate();
  return useMutation<CreditNoteRequest, Error, string>({
    mutationFn: approveCreditNoteRequestApi,
    // Aprobar emite la nota: refresca también el historial de documentos.
    onSettled: () => invalidate(true),
  });
}

export function useRejectCreditNoteRequest() {
  const invalidate = useInvalidate();
  return useMutation<CreditNoteRequest, Error, { id: string; reason: string }>({
    mutationFn: ({ id, reason }) => rejectCreditNoteRequestApi(id, reason),
    onSettled: () => invalidate(false),
  });
}

"use client";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  copyProductObjections,
  createComplaint,
  getAdsByProduct,
  getAutoStages,
  getByProduct,
  getCompleteness,
  getManual,
  getProductObjections,
  getQuickPanel,
  getSalePermissions,
  getSequence,
  getTriggers,
  listComplaints,
  markQuickUsed,
  reorderChatsNow,
  resolveComplaint,
  saveAutoStages,
  saveManual,
  saveProductObjections,
  saveSalePermissions,
  saveSequence,
  saveTriggers,
  staleToLost,
  undoStaleToLost,
} from "@/services/crmSaleProduct";
import type {
  AutoStagesConfig,
  ComplaintReason,
  ComplaintResolution,
  ProductManualInput,
  ProductObjectionInput,
  QuickTab,
  SalePermissions,
} from "@/types/crmSaleProduct";

export const spKeys = {
  all: ["crm", "sale-product"] as const,
  completeness: (storeId: string) => ["crm", "sale-product", "completeness", storeId] as const,
  byProduct: (storeId: string) => ["crm", "sale-product", "by-product", storeId] as const,
  ads: (storeId: string) => ["crm", "sale-product", "ads", storeId] as const,
  triggers: (productId: string, storeId: string) => ["crm", "sale-product", "triggers", productId, storeId] as const,
  manual: (productId: string) => ["crm", "sale-product", "manual", productId] as const,
  objections: (productId: string) => ["crm", "sale-product", "objections", productId] as const,
  sequence: (productId: string, storeId: string) => ["crm", "sale-product", "sequence", productId, storeId] as const,
  quick: (conversationId: string, productId: string, type: string, q: string) =>
    ["crm", "quick-panel", conversationId, productId, type, q] as const,
  autoStages: ["crm", "auto-stages"] as const,
  complaints: (conversationId: string) => ["crm", "complaints", conversationId] as const,
  permissions: ["crm", "sale-permissions"] as const,
};

const refreshProducts = (qc: ReturnType<typeof useQueryClient>) => void qc.invalidateQueries({ queryKey: spKeys.all });

export function useCompleteness(storeId: string | null) {
  return useQuery({
    queryKey: spKeys.completeness(storeId ?? ""),
    queryFn: () => getCompleteness(storeId!),
    enabled: !!storeId,
    retry: false,
    staleTime: 30_000,
  });
}

export function useByProduct(storeId: string | null) {
  return useQuery({
    queryKey: spKeys.byProduct(storeId ?? ""),
    queryFn: () => getByProduct(storeId!),
    enabled: !!storeId,
    retry: false,
  });
}

export function useProductTriggers(productId: string | null, storeId: string | null) {
  return useQuery({
    queryKey: spKeys.triggers(productId ?? "", storeId ?? ""),
    queryFn: () => getTriggers(productId!, storeId!),
    enabled: !!productId && !!storeId,
    retry: false,
  });
}

export function useSaveProductTriggers(productId: string, storeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (keywords: string[]) => saveTriggers(productId, storeId, keywords),
    onSuccess: (data) => qc.setQueryData(spKeys.triggers(productId, storeId), data),
  });
}

export function useProductManual(productId: string | null) {
  return useQuery({
    queryKey: spKeys.manual(productId ?? ""),
    queryFn: () => getManual(productId!),
    enabled: !!productId,
    retry: false,
  });
}

export function useSaveProductManual(productId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ProductManualInput) => saveManual(productId, input),
    onSuccess: (data) => {
      qc.setQueryData(spKeys.manual(productId), data);
      refreshProducts(qc);
    },
  });
}

export function useProductObjections(productId: string | null) {
  return useQuery({
    queryKey: spKeys.objections(productId ?? ""),
    queryFn: () => getProductObjections(productId!),
    enabled: !!productId,
    retry: false,
  });
}

export function useSaveProductObjections(productId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (items: ProductObjectionInput[]) => saveProductObjections(productId, items),
    onSuccess: (data) => {
      qc.setQueryData(spKeys.objections(productId), data);
      refreshProducts(qc);
    },
  });
}

export function useCopyProductObjections(productId: string, storeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (fromProductId: string) => copyProductObjections(productId, storeId, fromProductId),
    onSuccess: (data) => {
      qc.setQueryData(spKeys.objections(productId), { own: data.own, general: data.general });
      refreshProducts(qc);
    },
  });
}

export function useProductSequence(productId: string | null, storeId: string | null) {
  return useQuery({
    queryKey: spKeys.sequence(productId ?? "", storeId ?? ""),
    queryFn: () => getSequence(productId!, storeId),
    enabled: !!productId,
    retry: false,
  });
}

export function useSaveProductSequence(productId: string, storeId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { overrides?: Array<{ ruleId: string; message: string }>; postsaleHowToUse?: boolean }) =>
      saveSequence(productId, { ...input, storeId }),
    onSuccess: (data) => {
      qc.setQueryData(spKeys.sequence(productId, storeId ?? ""), data);
      refreshProducts(qc);
    },
  });
}

export function useQuickPanel(conversationId: string | null, opts: { productId: string | null; type: QuickTab; q: string }, enabled = true) {
  return useQuery({
    queryKey: spKeys.quick(conversationId ?? "", opts.productId ?? "", opts.type, opts.q),
    queryFn: () => getQuickPanel(conversationId!, { productId: opts.productId, type: opts.type, q: opts.q }),
    enabled: enabled && !!conversationId,
    retry: false,
    placeholderData: keepPreviousData,
  });
}

export function useMarkQuickUsed(conversationId: string) {
  return useMutation({ mutationFn: (x: { itemId: string; title: string }) => markQuickUsed(conversationId, x.itemId, x.title) });
}

export function useAutoStages(enabled = true) {
  return useQuery({ queryKey: spKeys.autoStages, queryFn: getAutoStages, enabled, retry: false });
}

export function useAutoStagesActions() {
  const qc = useQueryClient();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: spKeys.autoStages });
    void qc.invalidateQueries({ queryKey: ["crm", "conversations"] });
    void qc.invalidateQueries({ queryKey: ["crm", "board"] });
  };
  return {
    save: useMutation({
      mutationFn: (input: Partial<AutoStagesConfig>) => saveAutoStages(input),
      onSuccess: (data) => qc.setQueryData(spKeys.autoStages, data),
    }),
    reorder: useMutation({ mutationFn: reorderChatsNow, onSuccess: refresh }),
    stale: useMutation({ mutationFn: staleToLost, onSuccess: refresh }),
    undo: useMutation({ mutationFn: undoStaleToLost, onSuccess: refresh }),
  };
}

export function useComplaints(conversationId: string | null) {
  return useQuery({
    queryKey: spKeys.complaints(conversationId ?? ""),
    queryFn: () => listComplaints(conversationId!),
    enabled: !!conversationId,
    retry: false,
  });
}

export function useComplaintActions(conversationId: string) {
  const qc = useQueryClient();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: spKeys.complaints(conversationId) });
    void qc.invalidateQueries({ queryKey: ["crm", "conversations"] });
    void qc.invalidateQueries({ queryKey: ["crm", "messages", conversationId] });
    void qc.invalidateQueries({ queryKey: ["crm", "conversation", conversationId] });
  };
  return {
    create: useMutation({
      mutationFn: (x: { orderId?: string | null; reason: ComplaintReason; detail: string; mediaMessageIds?: string[] }) =>
        createComplaint({ conversationId, ...x }),
      onSuccess: refresh,
    }),
    resolve: useMutation({
      mutationFn: (x: { id: string; resolution: ComplaintResolution; note?: string }) =>
        resolveComplaint(x.id, { resolution: x.resolution, note: x.note }),
      onSuccess: refresh,
    }),
  };
}

export function useSalePermissions(enabled = true) {
  return useQuery({ queryKey: spKeys.permissions, queryFn: getSalePermissions, enabled, retry: false, staleTime: 60_000 });
}

export function useSaveSalePermissions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (matrix: SalePermissions["matrix"]) => saveSalePermissions(matrix),
    onSuccess: (data) => qc.setQueryData(spKeys.permissions, data),
  });
}

/** El rol puede hacer algo según «Permisos de venta por rol». Mientras carga, no bloquea (la API decide). */
export function canSale(perms: SalePermissions | undefined, key: string): boolean {
  if (!perms) return true;
  if (perms.role === "admin") return true;
  return perms.matrix?.[perms.role]?.[key] ?? true;
}

/** Anuncios ligados por producto (Publicidad › Anuncios), para la columna y la pestaña «Anuncios». */
export function useAdsByProduct(storeId: string | null) {
  return useQuery({
    queryKey: spKeys.ads(storeId ?? ""),
    queryFn: () => getAdsByProduct(storeId!),
    enabled: !!storeId,
    retry: false,
    staleTime: 5 * 60_000,
  });
}

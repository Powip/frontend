"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addStoreProducts,
  getStorePromos,
  listStoreProducts,
  removeStoreProduct,
  updateStoreProduct,
} from "@/services/crmStoreProducts";
import { searchCoreCatalog } from "@/services/crmSalesToolsService";
import type { StoreProductPatch } from "@/types/crmStoreProducts";

export const storeProductKeys = {
  all: ["crm", "store-products"] as const,
  list: (storeId: string) => ["crm", "store-products", storeId] as const,
  promos: (storeId: string) => ["crm", "store-products", "promos", storeId] as const,
};

export function useStoreProducts(storeId: string | null) {
  return useQuery({
    queryKey: storeProductKeys.list(storeId ?? ""),
    queryFn: () => listStoreProducts(storeId as string),
    enabled: !!storeId,
    retry: false,
  });
}

export function useAddStoreProducts(storeId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (productIds: string[]) => addStoreProducts(storeId as string, productIds),
    onSuccess: (list) => qc.setQueryData(storeProductKeys.list(storeId ?? ""), list),
  });
}

export function useUpdateStoreProduct(storeId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: StoreProductPatch }) => updateStoreProduct(id, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: storeProductKeys.list(storeId ?? "") }),
  });
}

export function useRemoveStoreProduct(storeId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => removeStoreProduct(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: storeProductKeys.list(storeId ?? "") }),
  });
}

/** Búsqueda en el catálogo de Powip para «Agregar productos» (stock del almacén de la tienda). */
export function useStoreCatalog(search: string, storeId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["crm", "store-products", "catalog", storeId ?? "", search] as const,
    queryFn: () => searchCoreCatalog(search, storeId ?? undefined),
    enabled: enabled && !!storeId,
    retry: false,
    staleTime: 30_000,
  });
}

/** Promociones de Core de la tienda y la regla de precio (v16, 17.2). */
export function useStorePromos(storeId: string | null) {
  return useQuery({
    queryKey: storeProductKeys.promos(storeId ?? ""),
    queryFn: () => getStorePromos(storeId as string),
    enabled: !!storeId,
    retry: false,
    staleTime: 60_000,
  });
}

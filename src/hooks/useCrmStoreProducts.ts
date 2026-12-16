"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addStoreProducts,
  getPackSettings,
  getStorePromos,
  listStoreProducts,
  removeStoreProduct,
  savePackSettings,
  setPackInChat,
  updateStoreProduct,
} from "@/services/crmStoreProducts";
import { listAllPacks } from "@/services/packsService";
import { searchCoreCatalog } from "@/services/crmSalesToolsService";
import type { PackSettingsPatch, StoreProductPatch } from "@/types/crmStoreProducts";

export const storeProductKeys = {
  all: ["crm", "store-products"] as const,
  list: (storeId: string) => ["crm", "store-products", storeId] as const,
  promos: (storeId: string) => ["crm", "store-products", "promos", storeId] as const,
  packSettings: ["crm", "store-products", "pack-settings"] as const,
  packs: ["crm", "store-products", "core-packs"] as const,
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

/** Packs activos de Core con su stock por almacén (v16, 18). */
export function useCorePacks(enabled = true) {
  return useQuery({
    queryKey: storeProductKeys.packs,
    queryFn: ({ signal }) => listAllPacks({ active: true }, signal),
    enabled,
    retry: false,
    staleTime: 60_000,
  });
}

/** «Cómo se venden los packs en el chat» y los packs apagados (v16, 18.1). */
export function usePackSettings(enabled = true) {
  return useQuery({
    queryKey: storeProductKeys.packSettings,
    queryFn: getPackSettings,
    enabled,
    retry: false,
    staleTime: 60_000,
  });
}

export function useSavePackSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: PackSettingsPatch) => savePackSettings(patch),
    onSuccess: (data) => qc.setQueryData(storeProductKeys.packSettings, data),
  });
}

export function useSetPackInChat() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ packId, enabled }: { packId: string; enabled: boolean }) => setPackInChat(packId, enabled),
    onSuccess: (data) => qc.setQueryData(storeProductKeys.packSettings, data),
  });
}

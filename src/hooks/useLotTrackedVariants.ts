"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchVariantsByIds } from "@/services/variantCodesService";

// FEAT-24 H5-L — qué variantes son de un producto que maneja lotes (`product.tracksLots`)
// o que se controla por unidad, con serie o IMEI (`product.trackingMode`
// de `POST /product-variant/multiple/by-ids`). Lo usan la recepción de OC y los
// selectores de lote de traslados y ajustes.

export type UnitMode = "SERIAL" | "IMEI";

/**
 * `variantIds`: las que manejan lotes. `unitModes`: las que se controlan por unidad (serie o IMEI, `product.trackingMode`);
 * sin la clave (lo descargado antes), ninguna.
 */
export type LotTracking =
  | { status: "loading" }
  | { status: "error"; retry: () => void }
  | { status: "ready"; variantIds: ReadonlySet<string>; unitModes?: ReadonlyMap<string, UnitMode> };

const NONE: ReadonlySet<string> = new Set();
const NO_UNITS: ReadonlyMap<string, UnitMode> = new Map();

/** Lotes y modo por unidad de lo que devolvió el catálogo. */
export function trackingFromVariants(variants: readonly { id: string; tracksLots?: boolean; unitMode?: UnitMode }[]): { variantIds: ReadonlySet<string>; unitModes: ReadonlyMap<string, UnitMode> } {
  return {
    variantIds: new Set(variants.filter((variant) => variant.tracksLots).map((variant) => variant.id)),
    unitModes: new Map(variants.flatMap((variant) => (variant.unitMode ? [[variant.id, variant.unitMode] as const] : []))),
  };
}

export function useLotTrackedVariants(variantIds: readonly string[], companyId: string, options: { enabled?: boolean } = {}): LotTracking {
  const ids = useMemo(() => [...new Set(variantIds)].sort(), [variantIds]);
  const enabled = (options.enabled ?? true) && Boolean(companyId) && ids.length > 0;
  const query = useQuery({
    queryKey: ["lot-tracked-variants", companyId, ids],
    queryFn: async () => trackingFromVariants(await fetchVariantsByIds(ids, companyId)),
    enabled,
    staleTime: 60_000,
    retry: false,
  });
  const { data, isError, refetch } = query;
  return useMemo<LotTracking>(() => {
    // Sin empresa no hay a quién preguntar: no se bloquea (el servidor valida igual).
    if (ids.length === 0 || !companyId) return { status: "ready", variantIds: NONE, unitModes: NO_UNITS };
    if (data) return { status: "ready", ...data };
    if (isError) return { status: "error", retry: () => void refetch() };
    return { status: "loading" };
  }, [ids.length, companyId, data, isError, refetch]);
}

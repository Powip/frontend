import type { QueryClient, QueryKey } from "@tanstack/react-query";

/**
 * Stock de la empresa en la caché. /productos y la ficha usan una consulta; /inventario, otra (no lista lo que se
 * quitó de cada almacén y puede traer inactivas). Cada vista descarga lo suyo, pero mientras llega muestra lo que la
 * otra ya descargó.
 */
export const BUSINESS_STOCK_KEY = "business-inventory-items";

/** La misma vigencia que usa la app para dar por buena una consulta (QueryProvider). */
const REUSE_MAX_AGE_MS = 5 * 60_000;

export interface StockScope {
  companyId: string;
  userId?: string;
  scope: "business" | "store";
  storeIds: string[];
  inventories: ReadonlyArray<{ id: string }>;
}

export function catalogStockKey({ companyId, userId, scope, storeIds, inventories }: StockScope) {
  return [BUSINESS_STOCK_KEY, companyId, userId, scope, storeIds, inventories.map((inventory) => inventory.id).sort()];
}

export function inventoryStockKey(stock: StockScope, includeInactive: boolean) {
  return [...catalogStockKey(stock), includeInactive];
}

/** El stock que ya descargó otra vista, si es reciente y nadie lo cambió después. Para `placeholderData`. */
export function reusableStock<T>(client: QueryClient, key: QueryKey): T | undefined {
  const state = client.getQueryState<T>(key);
  if (state?.data === undefined || state.isInvalidated || Date.now() - state.dataUpdatedAt > REUSE_MAX_AGE_MS) return undefined;
  return state.data;
}

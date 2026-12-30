import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";
import { InventoryItemForSale } from "@/interfaces/IProduct";
import { BusinessInventory } from "./inventoryCatalogService";

export interface BusinessInventoryItem extends InventoryItemForSale {
  productId: string;
  inventoryId: string;
  inventoryName: string;
  storeId: string;
  storeName?: string;
  /** FEAT-24 H0: solo llegan en false con includeInactive. */
  isActive?: boolean;
  mergedInto?: string | null;
  /** Producto archivado: solo llega a la vista si todavía tiene stock, reservas o unidades en camino. */
  productArchived?: boolean;
}

/**
 * Read every backend page before paginating the union. Never merge physical rows by SKU or variant.
 * `all` pide el almacén completo en una sola llamada (las páginas de 100 en serie tardaban 8–14 s en las cuentas
 * grandes); el bucle queda por si el servidor responde paginado. Con `all` el servidor no repara ítems faltantes al
 * leer: de eso se encarga su barrido horario.
 * FEAT-24 RMV: `excludeRemoved` oculta lo que se quitó de cada almacén. Es opcional a propósito: solo lo pide
 * /inventario; el catálogo y la ficha siguen viendo esas filas.
 * `excludeArchived` lo piden las pantallas donde se elige qué vender; las demás siguen viendo lo archivado.
 */
export async function fetchBusinessInventoryItems({ inventories, companyId, accessToken, signal, includeInactive = false, excludeRemoved = false, excludeArchived = false }: {
  inventories: BusinessInventory[]; companyId: string; accessToken: string; signal?: AbortSignal; includeInactive?: boolean; excludeRemoved?: boolean; excludeArchived?: boolean;
}): Promise<BusinessInventoryItem[]> {
  if (!companyId || !accessToken) throw new Error("La sesión no permite consultar el inventario.");
  const uniqueWarehouses = [...new Map(inventories.map((inv) => [inv.id, inv])).values()];
  const results = await Promise.all(uniqueWarehouses.map(async (inv) => {
    const rows: BusinessInventoryItem[] = [];
    let page = 1;
    let totalPages = 1;
    do {
      const { data } = await axiosAuth.get(`${process.env.NEXT_PUBLIC_API_INVENTORY || GATEWAY.logistics}/inventory-item/search`, {
        params: { inventoryId: inv.id, companyId, page, limit: 100, all: true, ...(includeInactive ? { includeInactive: true } : {}), ...(excludeRemoved ? { excludeRemoved: true } : {}), ...(excludeArchived ? { excludeArchived: true } : {}) },
        headers: { Authorization: `Bearer ${accessToken}` }, signal,
      });
      totalPages = Number(data?.meta?.totalPages);
      if (!Array.isArray(data?.data) || !Number.isInteger(totalPages) || totalPages < 0 || Number(data?.meta?.page) !== page || (totalPages === 0 && data.data.length)) {
        throw new Error("No se pudo interpretar la respuesta de inventario.");
      }
      for (const row of data.data) {
        if (!row?.inventoryItemId || !row.variantId || typeof row.productName !== "string" ||
          !Number.isFinite(Number(row.availableStock)) || !Number.isFinite(Number(row.physicalStock))) {
          throw new Error("No se pudo interpretar la respuesta de inventario.");
        }
        rows.push({ ...row, inventoryId: inv.id, inventoryName: inv.name, storeId: inv.storeId, storeName: inv.storeName,
          availableStock: Number(row.availableStock), physicalStock: Number(row.physicalStock) });
      }
      page++;
    } while (page <= totalPages);
    return rows;
  }));
  return [...new Map(results.flat().map((row) => [row.inventoryItemId, row])).values()]
    .sort((a, b) => a.productName.localeCompare(b.productName, "es") || a.inventoryId.localeCompare(b.inventoryId) || a.inventoryItemId.localeCompare(b.inventoryItemId));
}

export function filterBusinessInventoryItems(rows: BusinessInventoryItem[], inventoryId: string, search: string) {
  const query = search.trim().toLocaleLowerCase("es");
  return rows.filter((row) => (inventoryId === "all" || row.inventoryId === inventoryId) &&
    (!query || [row.productName, row.sku, row.companySku, ...Object.values(row.attributes ?? {})]
      .some((value) => String(value ?? "").toLocaleLowerCase("es").includes(query))));
}

/** Las filas que no son de un producto archivado. */
export const withoutArchived = (rows: BusinessInventoryItem[]) => rows.filter((row) => !row.productArchived);

/** Cuántos productos archivados siguen en la lista (el servidor solo los manda si les queda algo). */
export function archivedWithStock(rows: BusinessInventoryItem[]) {
  return { products: new Set(rows.filter((row) => row.productArchived).map((row) => row.productId)).size };
}

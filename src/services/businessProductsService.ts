import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";
import { BusinessInventoryItem } from "./businessInventoryItemsService";

export interface BusinessProduct {
  id: string;
  companyId: string;
  name: string;
  sku: string;
  companySku?: string;
  status: boolean;
  priceVta: number;
  variants?: Array<{
    id: string;
    status?: boolean;
    // FEAT-24 H4: lo que trae `/products/report` de cada variante (opcional: backends anteriores no lo mandan).
    isActive?: boolean;
    mergedInto?: string | null;
    attributeValues?: Record<string, unknown> | null;
    companySku?: string | null;
    skuConflict?: boolean;
    /** Precio costo de la variante (`decimal`: llega como texto). */
    priceBase?: number | string | null;
  }>;
  // FEAT-24 H4 (catálogo pro): categoría propia, marca, tipo, canal y foto.
  brandId?: string | null;
  categoryId?: string | null;
  category?: { id: string; name: string } | null;
  type?: string | null;
  externalSource?: string | null;
  imageUrl?: string | null;
  skuConflict?: boolean;
}
/** `summary`: el listado no usa la descripción ni las fotos de cada variante, que eran más de la mitad de la respuesta. */
export async function fetchBusinessProducts({ companyId, accessToken, signal }: { companyId: string; accessToken: string; signal?: AbortSignal }): Promise<BusinessProduct[]> {
  const { data } = await axiosAuth.get(`${process.env.NEXT_PUBLIC_API_PRODUCTOS || GATEWAY.products}/products/report`, {
    params: { summary: true },
    headers: { Authorization: `Bearer ${accessToken}` }, signal,
  });
  if (!Array.isArray(data?.data) || data.data.some((product: BusinessProduct) => !product?.id || product.companyId !== companyId || typeof product.name !== "string")) {
    throw new Error("El catálogo no corresponde al negocio activo.");
  }
  return [...new Map<string, BusinessProduct>(data.data.map((product: BusinessProduct) => [product.id, product])).values()]
    .sort((a, b) => a.name.localeCompare(b.name, "es") || a.id.localeCompare(b.id));
}

/**
 * Cambia solo el precio costo de una variante (el mismo `PATCH` que usa «Editar producto»; la empresa sale del
 * token). Devuelve el costo guardado.
 */
export async function updateVariantPriceBase(variantId: string, priceBase: number): Promise<number> {
  const { data } = await axiosAuth.patch(
    `${process.env.NEXT_PUBLIC_API_PRODUCTOS || GATEWAY.products}/product-variant/${encodeURIComponent(variantId)}`,
    { priceBase },
  );
  const saved = Number(data?.priceBase);
  return Number.isFinite(saved) ? saved : priceBase;
}

export function scopeBusinessProducts(products: BusinessProduct[], rows: BusinessInventoryItem[], scope: "business" | "store", search: string) {
  const inventoryProductIds = new Set(rows.map((row) => row.productId));
  const query = search.trim().toLocaleLowerCase("es");
  return products.filter((product) => (scope === "business" || inventoryProductIds.has(product.id)) &&
    (!query || [product.name, product.sku, product.companySku].some((value) => String(value ?? "").toLocaleLowerCase("es").includes(query))));
}

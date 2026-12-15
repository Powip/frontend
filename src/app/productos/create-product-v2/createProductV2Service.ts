import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";
import { IDEMPOTENCY_HEADER } from "@/lib/idempotency";
import type { CreateCompleteBody } from "./createProductV2.logic";

const productsApi = () => process.env.NEXT_PUBLIC_API_PRODUCTOS || GATEWAY.products;

export interface SimilarProduct {
  productId: string;
  name: string;
  companySku: string | null;
  variantCount: number;
  hasOptions: boolean;
  firstVariantId: string | null;
}

export interface CreateCompleteResult {
  productId: string;
  name: string;
  companySku: string;
  hasVariants: boolean;
  inventoryId: string;
  totalStock: number;
  variants: { id: string; companySku: string; attributeValues: Record<string, string>; stock: number; priceVta: number }[];
  channels: { crm: boolean; web: boolean };
  lot: { number: string; expiresAt: string } | null;
  /** Producto y stock creados, pero Inventario no registró el lote: variantId → operationId para reintentar. */
  lotPending: { message: string; operationIds: Record<string, string> } | null;
  duplicate?: boolean;
}

/** Productos de la empresa con nombre parecido (hasta 3). */
export async function findSimilarProducts(name: string, signal?: AbortSignal): Promise<SimilarProduct[]> {
  const { data } = await axiosAuth.get<SimilarProduct[]>(`${productsApi()}/products/similar`, { params: { name }, signal });
  return Array.isArray(data) ? data : [];
}

/** ¿El SKU base está libre en la empresa? */
export async function checkSkuAvailable(sku: string, signal?: AbortSignal): Promise<{ available: boolean; reason?: string | null }> {
  const { data } = await axiosAuth.get<{ available: boolean; reason?: string | null }>(`${productsApi()}/products/sku-available`, { params: { sku }, signal });
  return data;
}

/** Crea producto, variantes, stock inicial, lote y canales en una sola llamada. La clave evita el doble alta. */
export async function createCompleteProduct(body: CreateCompleteBody, idempotencyKey: string): Promise<CreateCompleteResult> {
  const { data } = await axiosAuth.post<CreateCompleteResult>(`${productsApi()}/products/create-complete`, body, {
    headers: { [IDEMPOTENCY_HEADER]: idempotencyKey },
    timeout: 60_000,
  });
  return data;
}

import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";

/**
 * Item 235 — eliminar o archivar un producto (ms-products).
 * Sin ventas, compras, stock, movimientos, unidades con serie o IMEI ni historial de precios se borra por completo;
 * con cualquiera de ellos solo se archiva, y el backend dice por qué.
 */
const base = () => process.env.NEXT_PUBLIC_API_PRODUCTOS || GATEWAY.products;

export type RemovalMode = "delete" | "archive";

export interface RemovalReason {
  key: string;
  label: string;
  count: number;
}

export interface ProductRemovalCheck {
  mode: RemovalMode;
  reasons: RemovalReason[];
  archived: boolean;
}

export async function checkProductRemoval(productId: string): Promise<ProductRemovalCheck> {
  const { data } = await axiosAuth.get(`${base()}/products/${encodeURIComponent(productId)}/removal-check`);
  return data as ProductRemovalCheck;
}

export async function deleteProduct(productId: string): Promise<void> {
  await axiosAuth.delete(`${base()}/products/${encodeURIComponent(productId)}`);
}

export async function setProductArchived(productId: string, archived: boolean): Promise<void> {
  await axiosAuth.patch(`${base()}/products/${encodeURIComponent(productId)}/archive`, { archived });
}

/** Motivos que vienen en un 409 HAS_HISTORY (otra persona vendió entre la revisión y el borrado). */
export function reasonsFromConflict(error: unknown): RemovalReason[] | null {
  const data = (error as { response?: { status?: number; data?: { code?: string; reasons?: unknown } } } | null)?.response;
  if (data?.status !== 409 || data.data?.code !== "HAS_HISTORY" || !Array.isArray(data.data.reasons)) return null;
  return data.data.reasons.filter(
    (reason): reason is RemovalReason => typeof reason?.key === "string" && typeof reason?.label === "string" && typeof reason?.count === "number",
  );
}

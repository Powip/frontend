import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";

/**
 * Item 235 — eliminar o archivar un producto (ms-products).
 * Sin ventas, compras, stock, movimientos, unidades con serie o IMEI ni historial de precios se borra por completo;
 * con cualquiera de ellos solo se archiva, y el backend dice por qué. Uno de Shopify sin uso también se borra.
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
  /** Sigue publicado en Shopify: al eliminarlo, POWIP no lo vuelve a traer salvo que llegue una venta suya. */
  externalSource?: "shopify" | null;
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

export type BulkRemovalAction = "delete" | "archive" | "restore";

export interface BulkRemovalResult {
  id: string;
  ok: boolean;
  reasons?: RemovalReason[];
  message?: string;
}

/** Eliminar revisa el historial de cada producto en toda la base: tandas cortas para que ninguna llamada venza. */
export const BULK_REMOVAL_CHUNK = 5;

export async function bulkRemoval(productIds: string[], action: BulkRemovalAction): Promise<BulkRemovalResult[]> {
  const { data } = await axiosAuth.post(`${base()}/products/bulk-removal`, { productIds, action });
  return data.results as BulkRemovalResult[];
}

/** Motivos que vienen en un 409 HAS_HISTORY (otra persona vendió entre la revisión y el borrado). */
export function reasonsFromConflict(error: unknown): RemovalReason[] | null {
  const data = (error as { response?: { status?: number; data?: { code?: string; reasons?: unknown } } } | null)?.response;
  if (data?.status !== 409 || data.data?.code !== "HAS_HISTORY" || !Array.isArray(data.data.reasons)) return null;
  return data.data.reasons.filter(
    (reason): reason is RemovalReason => typeof reason?.key === "string" && typeof reason?.label === "string" && typeof reason?.count === "number",
  );
}

export type OrderPayment = "pagado" | "parcial" | "por_validar" | "sin_pago";

/** Pedido que reserva el producto. */
export interface RetirementOrder {
  orderId: string;
  orderNumber: string | null;
  status: string | null;
  payment: OrderPayment;
  /** En guía, en camino o despachado. */
  shipped: boolean;
  units: number;
  /** Tiene pagos o ya salió: impide dar de baja el stock. */
  blocks: boolean;
  /** Pedido viejo sin una reserva propia: no hay nada que liberar en él. */
  legacy: boolean;
}

/** Stock que le queda a un producto con historial y qué pedidos lo reservan. */
export interface ProductRetirementCheck {
  physical: number;
  reserved: number;
  unexplainedReserved: number;
  stock: Array<{ inventoryId: string; inventoryName: string; variantId: string; physical: number; reserved: number; unexplained: number }>;
  orders: RetirementOrder[];
  /** Otros motivos que lo impiden (IMEI, traslados, conteos…). */
  blockers: string[];
  canRetire: boolean;
}

/** `null` si el servidor todavía no tiene esta revisión: la pantalla ofrece solo archivar. */
export async function checkProductRetirement(productId: string): Promise<ProductRetirementCheck | null> {
  try {
    const { data } = await axiosAuth.get(`${base()}/products/${encodeURIComponent(productId)}/retirement`);
    return data as ProductRetirementCheck;
  } catch (error) {
    if ((error as { response?: { status?: number } } | null)?.response?.status === 404) return null;
    throw error;
  }
}

/**
 * Libera los pedidos sin pagos confirmados, deja el stock en 0 y archiva el producto. El servidor libera los pedidos por
 * tandas: se repite con la misma confirmación hasta que no falte ninguno.
 */
export async function retireProduct(productId: string, releaseOrderIds: string[]): Promise<{ pendingApproval: boolean }> {
  for (;;) {
    const { data } = await axiosAuth.post(`${base()}/products/${encodeURIComponent(productId)}/retire`, { releaseOrderIds });
    if (!data?.remainingOrders) return { pendingApproval: Boolean(data?.pendingApproval) };
    if (!data.releasedOrders?.length) throw new Error("No se pudieron liberar todos los pedidos. Vuelve a revisar el producto.");
  }
}

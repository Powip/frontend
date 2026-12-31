import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";
import type {
  MergeStockMode,
  ReconciliationTaskItem,
  ReconciliationTaskType,
} from "@/services/reconciliationTask.service";

/**
 * FEAT-24 H11 — terminar la unificación (ms-products, rama `feat/feat24-h11`).
 * Todo va con el token del usuario (`axiosAuth`): la empresa sale SIEMPRE del
 * JWT, nunca se manda `companyId`.
 *
 * - `POST /unifications`: unión manual de dos variantes cualesquiera.
 * - `GET /reconciliation-tasks/sku-conflicts`: «Por unificar» con los SKU repetidos.
 * - `GET /reconciliation-tasks/history`: tareas confirmadas y rechazadas, sin «deshacer».
 */
const base = () => process.env.NEXT_PUBLIC_API_PRODUCTOS || GATEWAY.products;

export type UnificationStockMode = MergeStockMode;

export interface CreateUnificationInput {
  /** La variante que se une (deja de existir: queda unificada e inactiva). */
  originVariantId: string;
  /** La variante madre (se queda). */
  targetVariantId: string;
  stockMode: UnificationStockMode;
  /** Obligatoria con `count` (0 a 10.000) y prohibida con los otros modos. */
  countedQuantity?: number;
  /** La persona confirmó que son el mismo producto aunque solo una tenga talla, color u otra opción. */
  allowMissingAttributes?: boolean;
}

export interface ArchivedProduct {
  product_id: string;
  name: string;
}

export interface UnificationVariantSnapshot {
  variant_id: string;
  product_id: string | null;
  product_name: string;
  sku: string | null;
  company_sku: string | null;
  attribute_values: Record<string, string>;
  is_active: boolean | null;
}

export type UnificationVia = "bandeja" | "union_manual";
export type UnificationAction = "merge" | "link" | "confirm" | "reject";
export type UnificationHistoryStatus = "confirmed" | "rejected";

export interface UnificationHistoryItem {
  id: string;
  type: ReconciliationTaskType;
  status: UnificationHistoryStatus;
  via: UnificationVia;
  /** `null` solo si el backend no pudo deducirla (tarea vieja sin rastro). */
  action: UnificationAction | null;
  created_at: string;
  resolved_at: string | null;
  resolved_by: { user_id: string | null; email: string | null };
  winner: UnificationVariantSnapshot | null;
  losers: UnificationVariantSnapshot[];
  stock_mode: UnificationStockMode | null;
  counted_quantity: number | null;
  /** Costo que se fijó al unir (sensible: solo para quien ve costos). */
  price_base: number | null;
  /** Tarea anterior a H11: ganadora y perdedoras deducidas del catálogo, sin detalle guardado. */
  derived: boolean;
  items: ReconciliationTaskItem[];
  /** Solo al unir: productos archivados porque quedaron sin variantes. */
  archived_products?: ArchivedProduct[];
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface UnificationHistoryPage {
  data: UnificationHistoryItem[];
  meta: PageMeta;
}

export interface SkuConflictVariant {
  variant_id: string;
  product_id: string;
  product_name: string;
  product_type: string;
  sku: string;
  company_sku: string | null;
  attribute_values: Record<string, string>;
  image_url: string | null;
  price: number;
  /** Sensible: solo se muestra a quien ve costos (`canSeeProductCosts`). */
  cost: number;
  sku_conflict: boolean;
  tracking_mode: string;
  external_source: string | null;
  created_at: string;
}

export interface SkuConflictGroup {
  /** SKU normalizado como lo compara el índice único: `upper(trim(companySku))`. */
  sku_key: string;
  variants: SkuConflictVariant[];
}

export interface SkuConflictPage {
  data: SkuConflictGroup[];
  meta: PageMeta;
}

/** Unión manual (H11-D2). 201 con la fila del historial; el error del backend se muestra tal cual. */
export async function createUnification(input: CreateUnificationInput): Promise<UnificationHistoryItem> {
  const body: CreateUnificationInput = {
    originVariantId: input.originVariantId,
    targetVariantId: input.targetVariantId,
    stockMode: input.stockMode,
    ...(input.stockMode === "count" ? { countedQuantity: input.countedQuantity } : {}),
    ...(input.allowMissingAttributes ? { allowMissingAttributes: true } : {}),
  };
  const { data } = await axiosAuth.post<UnificationHistoryItem>(`${base()}/unifications`, body);
  return data;
}

export interface ProductSearchResult {
  product_id: string;
  name: string;
  company_sku: string | null;
  image_url: string | null;
  external_source: string | null;
  /** Variantes activas y sin unificar. */
  variants: number;
}

export interface ProductUnificationSide {
  product_id: string;
  name: string;
  image_url: string | null;
  external_source: string | null;
}

export interface ProductUnificationPreview {
  origin: ProductUnificationSide;
  target: ProductUnificationSide;
  /** Una fila por variante del producto que se une; `target_variant_id: null` = sin pareja con la misma talla y color. */
  pairs: Array<{ origin: UnificationVariantSnapshot; target_variant_id: string | null; blockers: string[] }>;
  target_variants: UnificationVariantSnapshot[];
}

export interface CreateProductUnificationInput {
  originProductId: string;
  targetProductId: string;
  stockMode: "winner" | "sum";
  pairs: Array<{ originVariantId: string; targetVariantId: string }>;
  allowMissingAttributes?: boolean;
}

export interface ProductUnificationResult {
  unified: number;
  remaining: number;
  archived_products: ArchivedProduct[];
}

/** Productos activos (sin packs) por nombre o SKU, de 2 a 100 caracteres. */
export async function searchUnificationProducts(q: string): Promise<ProductSearchResult[]> {
  const { data } = await axiosAuth.get<ProductSearchResult[]>(`${base()}/unifications/product-search`, { params: { q } });
  return data;
}

/** Cómo quedaría la unión de dos productos. No cambia nada. */
export async function previewProductUnification(originProductId: string, targetProductId: string): Promise<ProductUnificationPreview> {
  const { data } = await axiosAuth.get<ProductUnificationPreview>(`${base()}/unifications/product-preview`, {
    params: { originProductId, targetProductId },
  });
  return data;
}

/** Une todas las parejas elegidas o ninguna. */
export async function createProductUnification(input: CreateProductUnificationInput): Promise<ProductUnificationResult> {
  const { data } = await axiosAuth.post<ProductUnificationResult>(`${base()}/unifications/product`, input);
  return data;
}

/** «Por unificar» con los SKU repetidos (`sku_conflict`), paginado por grupo. `q` solo con 2 a 100 caracteres. */
export async function listSkuConflictGroups(params: { page: number; limit?: number; q?: string }): Promise<SkuConflictPage> {
  const q = params.q?.trim() ?? "";
  const { data } = await axiosAuth.get<SkuConflictPage>(`${base()}/reconciliation-tasks/sku-conflicts`, {
    params: { page: params.page, limit: params.limit ?? 10, ...(q.length >= 2 ? { q: q.slice(0, 100) } : {}) },
  });
  return data;
}

/** Tope de filas para exportar el historial a CSV (el backend acepta `limit` hasta 500). */
export const UNIFICATION_HISTORY_EXPORT_LIMIT = 500;

/** Filtros del historial. Se combinan (todos tienen que cumplirse). */
export interface UnificationHistoryFilters {
  status?: UnificationHistoryStatus;
  /** Instante ISO (incluido) sobre la fecha en que se resolvió. */
  from?: string;
  /** Instante ISO (incluido). */
  to?: string;
  /** Correo de quien resolvió: exacto, sin distinguir mayúsculas. */
  resolvedBy?: string;
  /** `bandeja` incluye las tareas viejas sin detalle. */
  via?: UnificationVia;
}

/** Historial (H11-D5): confirmadas y rechazadas, la más reciente primero. Solo manda los filtros con valor. */
export async function listUnificationHistory(
  params: { page: number; limit?: number } & UnificationHistoryFilters,
): Promise<UnificationHistoryPage> {
  const { page, limit, ...filters } = params;
  const query: Record<string, string | number> = { page, limit: limit ?? 10 };
  for (const [key, value] of Object.entries(filters)) {
    if (typeof value === "string" && value.trim() !== "") query[key] = value.trim();
  }
  const { data } = await axiosAuth.get<UnificationHistoryPage>(`${base()}/reconciliation-tasks/history`, { params: query });
  return data;
}

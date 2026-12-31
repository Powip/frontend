/**
 * Precio costo en el listado de /productos: el promedio de Inventario (sin IGV). Lógica pura: qué se muestra, qué se
 * puede editar y qué cambió. El `priceBase` de ms-products no se muestra ni se propone: en productos viejos puede ser
 * el precio de venta copiado por el canal y no se sabe si incluye IGV. Sin promedio, «Sin costo».
 */
import { parseAmount } from "@/lib/purchaseOrders";
import { roundCost } from "@/lib/purchaseCosts";
import { formatVariantLabel } from "@/lib/variantAttributes";
import { liveVariants, productKind, type CatalogProductLike, type CatalogVariantLike } from "./catalogProducts";

/** Costo promedio por variante; `null` o ausente = sin promedio. */
export type AverageCosts = ReadonlyMap<string, number | null>;

export type ProductCostSummary =
  | { kind: "none" }
  | { kind: "missing" }
  /** `missing`: variantes sin costo. */
  | { kind: "single"; value: number; missing: number }
  | { kind: "range"; min: number; max: number; missing: number };

/**
 * Variantes cuyo costo se muestra y se edita: las vivas; si no queda ninguna (todas desactivadas), las desactivadas
 * que no están unificadas (una unificada no se edita: ms-products responde 409).
 */
export function costVariants<T extends CatalogVariantLike>(variants: T[] | null | undefined): T[] {
  const live = liveVariants(variants);
  return live.length > 0 ? live : (variants ?? []).filter((variant) => !variant.mergedInto);
}

/** Costo del producto según sus variantes (`costVariants`): uno solo si coinciden, si no el rango. */
export function productCostSummary(product: CatalogProductLike, averages: AverageCosts): ProductCostSummary {
  const variants = costVariants(product.variants);
  if (variants.length === 0) return { kind: "none" };
  const values = variants.flatMap(({ id }) => averages.get(id) ?? []);
  if (values.length === 0) return { kind: "missing" };
  const missing = variants.length - values.length;
  const min = Math.min(...values);
  const max = Math.max(...values);
  return roundCost(min) === roundCost(max) ? { kind: "single", value: min, missing } : { kind: "range", min, max, missing };
}

/**
 * Un pack no guarda costo (`priceBase` siempre 0): se calcula al leer con el de sus componentes, y ms-products
 * rechaza editarlo (400).
 */
export const isPack = (product: CatalogProductLike) => productKind(product) === "pack";

export const isCostEditable = (product: CatalogProductLike) =>
  !isPack(product) && costVariants(product.variants).length > 0;

/** Mayor a 0, con hasta 4 decimales (acepta coma), como el costo de Inventario. `null` si no es válido. */
export function parseCost(raw: string): number | null {
  const value = parseAmount(raw, 4);
  return value !== null && value > 0 ? value : null;
}

/** Texto de un costo para su campo: 2 decimales, o hasta 4 si los tiene. */
export function costFieldText(cost: number): string {
  const value = roundCost(cost);
  return Number(value.toFixed(2)) === value ? value.toFixed(2) : String(value);
}

/** Valor inicial del campo: el promedio, o vacío si no tiene. */
export function costDraft(variant: CatalogVariantLike, averages: AverageCosts): string {
  const value = averages.get(variant.id) ?? null;
  return value === null ? "" : costFieldText(value);
}

export interface CostChange {
  variantId: string;
  label: string;
  /** `null` = no tenía costo. */
  previous: number | null;
  next: number;
}

/**
 * Compara lo escrito con el costo que se mostraba. Sin tocar no es un cambio; vacío en una que tenía costo, o un valor
 * que no es un número válido, es inválido.
 */
export function costChanges(
  variants: Array<CatalogVariantLike>,
  drafts: Record<string, string>,
  averages: AverageCosts,
): { changes: CostChange[]; invalid: string[] } {
  const changes: CostChange[] = [];
  const invalid: string[] = [];
  variants.forEach((variant, index) => {
    const initial = costDraft(variant, averages);
    const raw = drafts[variant.id] ?? initial;
    if (raw.trim() === initial) return;
    const next = parseCost(raw);
    if (next === null) {
      invalid.push(variant.id);
      return;
    }
    const previous = averages.get(variant.id) ?? null;
    if (previous === null || roundCost(next) !== roundCost(previous)) {
      changes.push({ variantId: variant.id, label: costVariantLabel(variant, index, variants.length), previous, next });
    }
  });
  return { changes, invalid };
}

/** Nombre de la variante en el editor: sus opciones, su SKU o su número. Una sola variante no lleva nombre. */
export function costVariantLabel(variant: CatalogVariantLike, index: number, total: number): string {
  if (total <= 1) return "Precio costo";
  return formatVariantLabel(variant.attributeValues as Record<string, unknown>) || variant.companySku?.trim() || `Variante ${index + 1}`;
}

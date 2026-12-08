/**
 * Precio costo (`priceBase` de cada variante en ms-products) en el listado de /productos.
 * Lógica pura: qué se muestra en la columna, qué se puede editar y qué cambió.
 */
import { formatVariantLabel } from "@/lib/variantAttributes";
import { liveVariants, productKind, type CatalogProductLike, type CatalogVariantLike } from "./catalogProducts";

/** `priceBase` es `decimal(10,2)` en ms-products. */
export const MAX_COST = 99_999_999.99;

/** Las columnas `decimal` llegan como texto; sin valor o inválido = 0 («Sin costo»). */
export function variantCost(variant: Pick<CatalogVariantLike, "priceBase">): number {
  const value = Number(variant.priceBase);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export type ProductCostSummary =
  | { kind: "none" }
  | { kind: "single"; value: number }
  | { kind: "range"; min: number; max: number };

/**
 * Variantes cuyo costo se muestra y se edita: las vivas; si no queda ninguna (todas desactivadas), las desactivadas
 * que no están unificadas (una unificada no se edita: ms-products responde 409).
 */
export function costVariants<T extends CatalogVariantLike>(variants: T[] | null | undefined): T[] {
  const live = liveVariants(variants);
  return live.length > 0 ? live : (variants ?? []).filter((variant) => !variant.mergedInto);
}

/** Costo del producto según sus variantes (`costVariants`): uno solo si coinciden, si no el rango. */
export function productCostSummary(product: CatalogProductLike): ProductCostSummary {
  const costs = costVariants(product.variants).map(variantCost);
  if (costs.length === 0) return { kind: "none" };
  const min = Math.min(...costs);
  const max = Math.max(...costs);
  return toCents(min) === toCents(max) ? { kind: "single", value: min } : { kind: "range", min, max };
}

/**
 * Un pack no guarda costo (`priceBase` siempre 0): se calcula al leer con el de sus componentes, y ms-products
 * rechaza editarlo (400).
 */
export const isPack = (product: CatalogProductLike) => productKind(product) === "pack";

export const isCostEditable = (product: CatalogProductLike) =>
  !isPack(product) && costVariants(product.variants).length > 0;

/** Mayor a 0, con hasta 2 decimales (acepta coma). `null` si no es válido. */
export function parseCost(raw: string): number | null {
  const clean = raw.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const value = Number(clean);
  return value > 0 && value <= MAX_COST ? value : null;
}

/** Valor inicial del campo: el costo con 2 decimales, o vacío si no tiene. */
export const costDraft = (variant: Pick<CatalogVariantLike, "priceBase">) => {
  const cost = variantCost(variant);
  return cost > 0 ? cost.toFixed(2) : "";
};

export interface CostChange {
  variantId: string;
  label: string;
  previous: number;
  next: number;
}

/**
 * Compara lo escrito con el costo actual. Vacío en una variante sin costo no es un cambio; vacío en una que
 * tenía costo, o un valor que no es un número válido, es inválido.
 */
export function costChanges(
  variants: Array<CatalogVariantLike>,
  drafts: Record<string, string>,
): { changes: CostChange[]; invalid: string[] } {
  const changes: CostChange[] = [];
  const invalid: string[] = [];
  variants.forEach((variant, index) => {
    const raw = drafts[variant.id] ?? costDraft(variant);
    const previous = variantCost(variant);
    if (raw.trim() === "" && previous === 0) return;
    const next = parseCost(raw);
    if (next === null) {
      invalid.push(variant.id);
      return;
    }
    if (toCents(next) !== toCents(previous)) {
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

const toCents = (value: number) => Math.round(value * 100);

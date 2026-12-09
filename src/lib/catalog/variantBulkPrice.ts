/**
 * «Mismo precio para todas» en el alta y la edición de productos con variantes: copia un precio de venta o
 * un costo (Precio base) a todas las variantes de una vez. Las unificadas (`mergedInto`) no se editan.
 */

export type BulkPriceField = "priceBase" | "priceVta";

/** Tope de `decimal(10,2)` de ms-products. */
const MAX_PRICE = 99_999_999.99;

/** Texto del campo → precio mayor a 0 con hasta 2 decimales (acepta coma); `null` si no es válido. */
export function parseBulkPrice(raw: string): number | null {
  const clean = raw.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const value = Number(clean);
  return value > 0 && value <= MAX_PRICE ? value : null;
}

interface PricedVariant {
  priceBase: number;
  priceVta: number;
  mergedInto?: string | null;
}

export function applyPriceToVariants<T extends PricedVariant>(
  variants: T[],
  field: BulkPriceField,
  price: number,
): { variants: T[]; applied: number } {
  let applied = 0;
  const next = variants.map((variant) => {
    if (variant.mergedInto) return variant;
    applied += 1;
    return { ...variant, [field]: price };
  });
  return { variants: next, applied };
}

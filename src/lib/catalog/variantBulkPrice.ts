/**
 * «Mismo precio para todas» en el alta y la edición de productos con variantes: copia un precio de venta o
 * un costo a todas las variantes de una vez. Las unificadas (`mergedInto`) no se editan, y el costo solo se escribe en
 * las nuevas: el de una guardada (con `id`) es el promedio de Inventario.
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
  /** Solo la variante ya guardada. */
  id?: string;
  priceBase: number;
  priceVta: number;
  mergedInto?: string | null;
}

/** ¿«Mismo precio para todas» puede cambiar este campo de la variante? */
export const takesBulkPrice = (variant: Pick<PricedVariant, "id" | "mergedInto">, field: BulkPriceField): boolean =>
  !variant.mergedInto && (field === "priceVta" || !variant.id);

export function applyPriceToVariants<T extends PricedVariant>(
  variants: T[],
  field: BulkPriceField,
  price: number,
): { variants: T[]; applied: number } {
  let applied = 0;
  const next = variants.map((variant) => {
    if (!takesBulkPrice(variant, field)) return variant;
    applied += 1;
    return { ...variant, [field]: price };
  });
  return { variants: next, applied };
}

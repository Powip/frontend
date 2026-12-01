import type { QuotationCatalogItem, QuotationDiscount } from "@/types/quotations";

const round = (value: number) => Math.round(value * 100) / 100;

export interface VolumePackPricing {
  id: string;
  name: string;
  minQty: number | null;
  packPrice: number | null;
}

/**
 * Mismo cálculo que ms-ventas (quotation-pricing.ts): el precio de cada línea no cambia y el pack
 * por volumen sale como una línea de descuento aparte.
 * descuento = suma de las N unidades más caras − (N / minQty) × precio del pack.
 */
export function quotationVolumeDiscounts(
  lines: {
    id: string;
    quantity: number;
    unitPrice: number;
    packId?: string | null;
    isGift?: boolean;
  }[],
  packs: VolumePackPricing[],
): QuotationDiscount[] {
  const result: QuotationDiscount[] = [];
  for (const pack of packs) {
    const minQty = Number(pack.minQty);
    const price = Number(pack.packPrice);
    if (!Number.isInteger(minQty) || minQty < 1 || !Number.isFinite(price) || price < 0) continue;
    const units = lines
      .filter((line) => line.packId === pack.id && !line.isGift)
      .flatMap((line) =>
        Array.from({ length: Math.max(0, Math.floor(line.quantity)) }, () => ({
          id: line.id,
          price: line.unitPrice,
        })),
      )
      .sort((a, b) => b.price - a.price);
    const sets = Math.floor(units.length / minQty);
    if (!sets) continue;
    const top = units.slice(0, sets * minQty);
    const amount = round(top.reduce((sum, unit) => sum + unit.price, 0) - sets * price);
    if (amount <= 0) continue;
    result.push({
      promoId: pack.id,
      label: `${pack.name} (${sets} × ${minQty})`,
      amount,
      lineIds: [...new Set(top.map((unit) => unit.id))],
    });
  }
  return result;
}

export interface CatalogOption {
  name: string;
  values: string[];
}

export interface CatalogProductGroup {
  key: string;
  name: string;
  imageUrl?: string;
  variants: QuotationCatalogItem[];
  options: CatalogOption[];
  stockTotal: number;
  minPrice: number;
  maxPrice: number;
}

/** «Color» → «colores», «Talla» → «tallas». */
export function pluralOption(name: string, count: number) {
  const word = name.trim().toLowerCase() || "opción";
  if (count === 1) return word;
  return /[aeiouáéíóú]$/.test(word) ? `${word}s` : `${word}es`;
}

export function variantAttributes(item: QuotationCatalogItem): Record<string, string> {
  const entries = Object.entries(item.attributes ?? {})
    .filter(([, value]) => value != null && String(value).trim() !== "")
    .map(([key, value]) => [key, String(value)] as const);
  return Object.fromEntries(entries);
}

/**
 * Agrupa el catálogo plano por producto padre. Las opciones (chips) salen en el orden en que el
 * producto guarda sus atributos («opciones»), y sus valores en el orden en que aparecen.
 */
export function groupCatalog(items: QuotationCatalogItem[]): CatalogProductGroup[] {
  const groups = new Map<string, CatalogProductGroup>();
  for (const item of items) {
    const key = item.productId || item.name;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        name: item.name,
        imageUrl: item.imageUrl,
        variants: [],
        options: [],
        stockTotal: 0,
        minPrice: Number(item.unitPrice),
        maxPrice: Number(item.unitPrice),
      };
      groups.set(key, group);
    }
    group.variants.push(item);
    group.stockTotal += Math.max(0, item.stockAvailable ?? 0);
    group.minPrice = Math.min(group.minPrice, Number(item.unitPrice));
    group.maxPrice = Math.max(group.maxPrice, Number(item.unitPrice));
    if (!group.imageUrl && item.imageUrl) group.imageUrl = item.imageUrl;
    for (const [name, value] of Object.entries(variantAttributes(item))) {
      let option = group.options.find((current) => current.name === name);
      if (!option) {
        option = { name, values: [] };
        group.options.push(option);
      }
      if (!option.values.includes(value)) option.values.push(value);
    }
  }
  return [...groups.values()];
}

/** «3 colores · 4 tallas» (o «1 variante» si el producto no tiene opciones). */
export function groupSummary(group: CatalogProductGroup) {
  if (!group.options.length)
    return `${group.variants.length} ${group.variants.length === 1 ? "variante" : "variantes"}`;
  return group.options
    .map((option) => `${option.values.length} ${pluralOption(option.name, option.values.length)}`)
    .join(" · ");
}

/** Variante que coincide exacto con las opciones elegidas (null si falta elegir alguna). */
export function findVariant(group: CatalogProductGroup, selection: Record<string, string>) {
  if (group.options.some((option) => !selection[option.name])) return null;
  return (
    group.variants.find((variant) => {
      const attributes = variantAttributes(variant);
      return group.options.every((option) => attributes[option.name] === selection[option.name]);
    }) ?? null
  );
}

/**
 * Stock que queda si se elige `value` en la opción `name`, con el resto de lo ya elegido.
 * Sirve para tachar y deshabilitar los chips sin stock.
 */
export function optionStock(
  group: CatalogProductGroup,
  selection: Record<string, string>,
  name: string,
  value: string,
) {
  return group.variants
    .filter((variant) => {
      const attributes = variantAttributes(variant);
      if (attributes[name] !== value) return false;
      return Object.entries(selection).every(
        ([key, chosen]) => key === name || !chosen || attributes[key] === chosen,
      );
    })
    .reduce((sum, variant) => sum + Math.max(0, variant.stockAvailable ?? 0), 0);
}

export interface GiftAmountPromo {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
  status?: string;
  giftCondition: string | null;
  minAmount: number | null;
  storeIds?: string[];
  channels?: string[];
}

/** Regalos por monto: cuánto falta para llegar (0 = ya aplica). */
export function giftAmountProgress(promos: GiftAmountPromo[], subtotal: number, storeId?: string) {
  return promos
    .filter(
      (promo) =>
        promo.type === "GIFT" &&
        promo.giftCondition === "AMOUNT" &&
        promo.isActive &&
        (!promo.status || promo.status === "ACTIVE") &&
        !promo.channels?.length &&
        (!storeId || !promo.storeIds?.length || promo.storeIds.includes(storeId)) &&
        Number(promo.minAmount) > 0,
    )
    .map((promo) => ({
      id: promo.id,
      name: promo.name,
      minAmount: Number(promo.minAmount),
      missing: round(Math.max(0, Number(promo.minAmount) - subtotal)),
    }))
    .sort((a, b) => a.missing - b.missing);
}

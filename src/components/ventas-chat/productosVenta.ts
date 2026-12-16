import type { CatalogItem } from "@/types/crmSalesTools";
import type { StoreProduct, StoreProductPatch } from "@/types/crmStoreProducts";

export const PRODUCTS_BANNER =
  "Solo los productos activos aquí los ofrecen la vendedora y Pau. No hace falta configurar todo el catálogo: elige los que tienes en pauta.";
export const PRODUCTS_EMPTY = "Esta tienda aún no tiene productos en venta";
export const PRODUCTS_EMPTY_HINT =
  "Mientras la lista esté vacía, la vendedora y Pau ofrecen todo el catálogo de la tienda. Usa «Agregar productos».";

/** Un producto del catálogo de Powip (sus variantes juntas) para el diálogo «Agregar productos». */
export interface CatalogProduct {
  productId: string;
  name: string;
  imageUrl: string | null;
  variants: number;
  from: number;
  /** Null si alguna variante no tiene stock confirmado. */
  stock: number | null;
}

export function groupCatalog(items: CatalogItem[]): CatalogProduct[] {
  const map = new Map<string, CatalogProduct>();
  for (const it of items) {
    const cur = map.get(it.productId);
    if (cur) {
      cur.variants += 1;
      cur.from = Math.min(cur.from, it.unitPrice);
      cur.imageUrl = cur.imageUrl ?? it.imageUrl ?? null;
      cur.stock = cur.stock === null || it.stockAvailable === null ? null : cur.stock + it.stockAvailable;
    } else {
      map.set(it.productId, {
        productId: it.productId,
        name: it.name,
        imageUrl: it.imageUrl ?? null,
        variants: 1,
        from: it.unitPrice,
        stock: it.stockAvailable,
      });
    }
  }
  return [...map.values()];
}

export interface ProductKpis {
  active: number;
  total: number;
  lastUnits: number;
  pautaDiff: number;
}

export function productKpis(list: StoreProduct[]): ProductKpis {
  return {
    active: list.filter((p) => p.active && p.inCatalog).length,
    total: list.length,
    lastUnits: list.filter((p) => p.lastUnits).length,
    pautaDiff: list.filter((p) => p.pautaPrice !== null && p.pautaPrice !== p.storePrice).length,
  };
}

export interface VentaDraft {
  pautaPrice: string;
  upsellProductId: string;
  upsellPrice: string;
  fallbackProductId: string;
}

export function draftOf(p: StoreProduct): VentaDraft {
  return {
    pautaPrice: p.pautaPrice === null ? "" : String(p.pautaPrice),
    upsellProductId: p.upsell?.productId ?? "",
    upsellPrice: p.upsell?.price === null || p.upsell?.price === undefined ? "" : String(p.upsell.price),
    fallbackProductId: p.fallback?.productId ?? "",
  };
}

function price(raw: string): number | null | "bad" {
  const t = raw.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0 || n > 1_000_000) return "bad";
  return Math.round(n * 100) / 100;
}

/** Cambios del diálogo «Venta». Devuelve un texto de error si algo no cuadra. */
export function patchFromDraft(d: VentaDraft): StoreProductPatch | string {
  const pauta = price(d.pautaPrice);
  if (pauta === "bad") return "El precio de pauta debe ser mayor que 0.";
  const upsellPrice = price(d.upsellPrice);
  if (upsellPrice === "bad") return "El precio del upsell debe ser mayor que 0.";
  if (d.upsellProductId && d.upsellProductId === d.fallbackProductId)
    return "El upsell y el reemplazo deben ser productos distintos.";
  return {
    pautaPrice: pauta,
    upsellProductId: d.upsellProductId || null,
    upsellPrice: d.upsellProductId ? upsellPrice : null,
    fallbackProductId: d.fallbackProductId || null,
  };
}

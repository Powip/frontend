import type { CatalogItem } from "@/types/crmSalesTools";
import { UPSELLS_MAX, type StoreProduct, type StoreProductPatch } from "@/types/crmStoreProducts";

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

/** CRM v19 (U.4): el producto no tiene fila de inventario en los almacenes de la tienda. */
export const NO_WAREHOUSE_TEXT = "Sin almacén asignado";

export function productKpis(list: StoreProduct[]): ProductKpis {
  return {
    active: list.filter((p) => p.active && p.inCatalog).length,
    total: list.length,
    lastUnits: list.filter((p) => p.lastUnits).length,
    pautaDiff: list.filter((p) => p.pautaPrice !== null && p.pautaPrice !== p.storePrice).length,
  };
}

export interface UpsellDraft {
  productId: string;
  name: string | null;
  /** Precio llevándolo junto, como lo escribe la vendedora. Vacío = su precio de tienda. */
  price: string;
}

export interface VentaDraft {
  pautaPrice: string;
  upsells: UpsellDraft[];
  fallbackProductId: string;
}

export function draftOf(p: StoreProduct): VentaDraft {
  return {
    pautaPrice: p.pautaPrice === null ? "" : String(p.pautaPrice),
    upsells: (p.upsells ?? (p.upsell ? [p.upsell] : [])).map((u) => ({
      productId: u.productId,
      name: u.name,
      price: u.price === null ? "" : String(u.price),
    })),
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
  if (d.upsells.length > UPSELLS_MAX) return `Máximo ${UPSELLS_MAX} productos para ofrecer además.`;
  const upsells: Array<{ productId: string; price: number | null }> = [];
  for (const u of d.upsells) {
    const p = price(u.price);
    if (p === "bad") return `El precio de ${u.name ?? "un upsell"} debe ser mayor que 0.`;
    if (upsells.some((x) => x.productId === u.productId)) return "Un producto está dos veces en «Ofrece además».";
    if (u.productId === d.fallbackProductId) return "El upsell y el reemplazo deben ser productos distintos.";
    upsells.push({ productId: u.productId, price: p });
  }
  return {
    pautaPrice: pauta,
    upsells,
    fallbackProductId: d.fallbackProductId || null,
  };
}

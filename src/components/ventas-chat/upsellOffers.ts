import type { StoreProduct } from "@/types/crmStoreProducts";
import type { CartLine } from "./chatQuote";

export interface UpsellOffer {
  productId: string;
  name: string;
  /** Precio llevándolo junto (o su precio de tienda). */
  price: number | null;
  /** Precio de tienda, para mostrarlo tachado si el del upsell es otro. */
  storePrice: number | null;
  /** Producto del carrito que activa la oferta. */
  withName: string;
}

/**
 * Upsells que tocan ofrecer según el carrito: los de los productos del carrito que están
 * activos en «Productos en venta», sin repetir y sin los que ya están en el carrito.
 */
export function upsellOffers(products: StoreProduct[], cart: CartLine[]): UpsellOffer[] {
  const inCart = new Set(cart.map((l) => l.productId?.toLowerCase()).filter((v): v is string => !!v));
  if (!inCart.size) return [];
  const byId = new Map(products.map((p) => [p.productId.toLowerCase(), p]));
  const out: UpsellOffer[] = [];
  const seen = new Set<string>();
  for (const id of inCart) {
    const p = byId.get(id);
    if (!p || !p.active || !p.inCatalog) continue;
    for (const u of p.upsells ?? []) {
      const key = u.productId.toLowerCase();
      if (inCart.has(key) || seen.has(key) || !u.name) continue;
      seen.add(key);
      out.push({
        productId: u.productId,
        name: u.name,
        price: u.price,
        storePrice: byId.get(key)?.storePrice ?? null,
        withName: p.name ?? "el producto",
      });
    }
  }
  return out;
}

/**
 * Supuesto A9 (v16, 15.2): con «Productos en venta» configurados en la tienda, lo que no está
 * activo ahí se puede vender igual, pero con la etiqueta «No está en pauta». Sin lista, nada se marca.
 */
export function notInPauta(products: StoreProduct[]): (productId?: string) => boolean {
  if (!products.length) return () => false;
  const active = new Set(products.filter((p) => p.active && p.inCatalog).map((p) => p.productId.toLowerCase()));
  return (productId) => !!productId && !active.has(productId.toLowerCase());
}

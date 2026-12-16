/** «Productos en venta» por tienda (v16, capítulo 15). */
export interface LinkedStoreProduct {
  productId: string;
  name: string | null;
  price: number | null;
}

export interface StoreProduct {
  id: string;
  storeId: string;
  productId: string;
  /** False si el producto ya no está en el catálogo de Powip (borrado o inactivo). */
  inCatalog: boolean;
  name: string | null;
  imageUrl: string | null;
  /** Precio de tienda: el menor de sus variantes. */
  storePrice: number | null;
  /** Null = el Core no confirmó el stock. */
  stock: number | null;
  variants: number;
  /** 3 o menos en stock. */
  lastUnits: boolean;
  active: boolean;
  pautaPrice: number | null;
  /** Precio que ofrecen la vendedora y Pau: el de pauta, o el de tienda si no hay. */
  salePrice: number | null;
  upsell: LinkedStoreProduct | null;
  fallback: LinkedStoreProduct | null;
  updatedByName: string | null;
  updatedAt: string;
}

export interface StoreProductPatch {
  active?: boolean;
  pautaPrice?: number | null;
  upsellProductId?: string | null;
  upsellPrice?: number | null;
  fallbackProductId?: string | null;
}

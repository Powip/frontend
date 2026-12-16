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
  /** El primero de `upsells`. */
  upsell: LinkedStoreProduct | null;
  /** Lo que se ofrece además, en orden, cada uno con su precio llevándolo junto. */
  upsells: LinkedStoreProduct[];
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
  /** Lista completa de upsells (reemplaza la anterior). Null en `price` = su precio de tienda. */
  upsells?: Array<{ productId: string; price: number | null }>;
}

/** Tope de upsells por producto (igual que ms-crm). */
export const UPSELLS_MAX = 5;

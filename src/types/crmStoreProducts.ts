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
  /** Stock menor o igual al umbral de Reglas de cierre (3 por defecto). */
  lastUnits: boolean;
  /** CRM v19 (U.4): sin fila de inventario en los almacenes de la tienda: «Sin almacén asignado», no «agotado». */
  noWarehouse?: boolean;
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

/** Qué precio se cobra si hay precio de pauta y una promoción de Core a la vez (v16, 17.2). */
export type PromoPriceRule = "menor" | "promo" | "pauta";

/** Promoción de Core › Packs y promociones vista desde el chat (v16, 17.2). Igual que ms-crm. */
export interface CorePromo {
  id: string;
  name: string;
  /** VOLUME, GIFT o CAMPAIGN. */
  type: string;
  typeLabel: string;
  rule: string;
  detail: string;
  combinable: boolean;
  /** Códigos de canal de Core; vacío = todos los canales. */
  channels: string[];
  /** La aplica el chat: tiene el canal POWIP CRM o no tiene canales. */
  inCrm: boolean;
  startsAt: string | null;
  endsAt: string | null;
  productIds: string[];
  variantIds: string[];
  allProducts: boolean;
  minQty: number | null;
  packPrice: number | null;
  unitPrice: number | null;
  discountType: string | null;
  discountValue: number | null;
  productDiscounts: Array<{ productId: string; discountType: string | null; discountValue: number | null }>;
}

export interface CorePromosResponse {
  promos: CorePromo[];
  priceRule: PromoPriceRule;
}

/** CRM v16, 18.1: «Cómo se venden los packs en el chat» (una configuración por negocio). */
export interface PackSettings {
  offerOnMulti: boolean;
  showOnCombo: boolean;
  mentionOnce: boolean;
  photoFirst: boolean;
  changeToRescue: boolean;
  outOfStock: "hide" | "replace";
  /** Packs apagados para el chat (interruptor «En el chat»). */
  hiddenPackIds: string[];
  updatedByName: string | null;
  updatedAt: string | null;
}

export type PackSettingsPatch = Partial<Omit<PackSettings, "hiddenPackIds" | "updatedByName" | "updatedAt">>;

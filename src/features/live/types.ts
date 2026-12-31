export type LivePlatform = "TIKTOK" | "INSTAGRAM" | "FACEBOOK" | "YOUTUBE";
export type LiveStatus = "LIVE" | "ENDED" | "CLOSED";
export type LiveReservationStatus =
  | "PENDING"
  | "ACTIVE"
  | "PAID"
  | "EXPIRED"
  | "RELEASED"
  | "RELEASING";
export type LivePaymentMethod = "yape";
/** Punto 18: bolsa de clientes que acumulan pedidos (términos que fija el negocio). */
export interface LiveBagConfig {
  enabled: boolean;
  payEach: boolean;
  deposit: boolean;
  depositPct: number;
  depositFor: "ALL" | "TRUSTED";
  days: number;
  shipping: "FIRST" | "CLOSING";
  surcharge: boolean;
  surchargeFrom: number;
  surchargeAmount: number;
}
export type LiveBagStatus = "OPEN" | "CLOSING" | "CLOSED" | "CANCELLED";
export type LiveBagPayMode = "FULL" | "DEPOSIT";
export interface LiveBagPurchase {
  checkoutId: string;
  createdAt: string;
  channel: "LIVE" | "WHATSAPP";
  platform?: string | null;
  units: number;
  items: { name: string; attributes?: string | null; quantity: number }[];
  amount: number;
  payMode: LiveBagPayMode;
  payNow: number;
  paymentStatus: "UNDER_REVIEW" | "APPROVED" | "REJECTED";
}
export interface LiveBagView {
  status: LiveBagStatus;
  orderNumber: string | null;
  openedAt: string;
  expiresAt: string;
  closedAt: string | null;
  units: number;
  total: number;
  paid: number;
  review: number;
  due: number;
  shipping: { amount: number; when: "PAID" | "CLOSING" | "NONE" };
  surcharge: number;
  canShip: boolean;
  purchases: LiveBagPurchase[];
  /** Solo en el catálogo público: enlace a su pedido. */
  trackingUrl?: string | null;
}
export interface LiveAdminBag extends LiveBagView {
  id: string;
  orderId: string;
  closeRequestedBy?: string | null;
  customer: { name: string; phone: string };
  deliveryType?: string | null;
}
/** Lo que la cotización dice de la bolsa: qué se paga hoy y qué queda para antes del envío. */
export interface LiveQuoteBag {
  orderNumber: string | null;
  units: number;
  expiresAt: string;
  pendingShipping: number;
  surcharge: number;
  canDeposit: boolean;
  depositPct: number;
  deposit: number;
  payMode: LiveBagPayMode;
  payNow: number;
  balance: number;
}
export interface LiveConfig {
  enabled: boolean;
  allowBuyNow: boolean;
  allowReservations: boolean;
  reservationMinutes: number;
  maxReservedUnits: number;
  allowAccumulation: boolean;
  /** Punto 18: bolsa de varias compras en un solo envío. Ausente = apagada. */
  bag?: LiveBagConfig;
  combineShipping: boolean;
  homeShipping: number | null;
  agencyShipping: number | null;
  reminderEnabled: boolean;
  showBackLink: boolean;
  allowSellerLive: boolean;
  closePolicy: "END_OF_DAY" | "24_HOURS" | "MANUAL";
  liveUrl: string;
  hideSoldOut?: boolean;
  slug?: string;
  advisorId?: string;
  advisorName?: string;
  /** Almacén del que salen los pedidos del live; null/ausente = el por defecto de la tienda. */
  warehouseId?: string | null;
  advisors?: { id: string; name: string; code: string; commission?: boolean }[];
  /** FEAT-33 B5: cómo ve el comprador el catálogo. El logo llega como URL firmada. */
  appearance?: LiveAppearanceConfig;
}
export interface LiveAppearanceConfig {
  theme?: "dark" | "light";
  color?: string;
  displayName?: string;
  logoUrl?: string | null;
}
export interface LiveSession {
  id: string;
  status: LiveStatus;
  platform: LivePlatform;
  pinnedVariantId: string | null;
  startedAt?: string | null;
  endedAt?: string | null;
  closesAt?: string | null;
}
export interface LiveProduct {
  variantId: string;
  productId?: string;
  name: string;
  sku: string;
  imageUrl?: string | null;
  /** FEAT-32 M7: foto PROPIA de la variante (la de su color), sin caer en la del producto. */
  variantImageUrl?: string | null;
  variantLabel?: string | null;
  attributes?: Record<string, string>;
  regularPrice: number;
  livePrice: number;
  availableStock: number;
  maxPerCustomer: number | null;
  remainingLimit?: number | null;
  enabled: boolean;
  /** Si es un pack: sus componentes. El stock ya es el de los componentes en el almacén del live. */
  packComponents?: { variantId: string; quantity: number }[];
  /** Punto 15: pack «a elegir»: las prendas del pack con las variantes que se pueden elegir (talla y color de cada una). */
  packChoose?: LivePackChooseView;
  /**
   * FEAT-32 M7 — contenido del producto en la vitrina (igual en todas sus variantes). En `/live`, `photos` son
   * las fotos del live (hasta 12); en `/catalogo`, las del Catálogo web. Ausente si ms-products no respondió.
   */
  content?: LiveProductContent;
}
export interface LivePackChooseOption {
  variantId: string;
  sku: string;
  /** Atributos de la variante (Color, Talla…). */
  attributes: Record<string, string>;
  label: string;
  imageUrl?: string | null;
  availableStock: number;
}
export interface LivePackChooseSlot {
  slot: number;
  /** Unidades de esta prenda en el pack: se elige una variante por unidad. */
  quantity: number;
  name: string;
  imageUrl?: string | null;
  options: LivePackChooseOption[];
}
export interface LivePackChooseView {
  slots: LivePackChooseSlot[];
}
/** FEAT-32 M7 — lo que trae la tarjeta en el catálogo público (liviano: se consulta cada 5 s). */
export interface LiveProductContent {
  title: string;
  shortDescription: string;
  photos: string[];
}
/** FEAT-32 M7 — detalle del producto en la vitrina (`GET live/public/:storeId/products/:productId/content`). */
export interface LiveProductContentDetail extends LiveProductContent {
  productId: string;
  /** Ya saneado por ms-products (lista blanca); el front lo vuelve a sanear antes de mostrarlo. */
  descriptionHtml: string;
  features: string[];
}
export interface LiveCustomer {
  id?: string;
  name: string;
  phone: string;
  socialUsername?: string;
  savedDelivery?: LiveDelivery;
  savedReceipt?: LivePurchaseInput["receipt"];
}
export interface LiveReservation {
  id: string;
  sessionId?: string;
  variantId: string;
  checkoutId?: string | null;
  reviewHold?: boolean;
  productName?: string;
  name?: string;
  variantLabel?: string | null;
  attributes?: Record<string, string>;
  quantity: number;
  unitPrice: number;
  customer: LiveCustomer;
  status: LiveReservationStatus;
  expiresAt: string | null;
  ownerId?: string | null;
  createdAt: string;
  type: "TIMED" | "ACCUMULATED";
  /** FEAT-33 L7b: regalo de una promo del live (a S/ 0; no cuenta en los topes). */
  isGift?: boolean;
  promoId?: string | null;
}
export interface LiveTrustedCustomer extends LiveCustomer {
  id: string;
}
export interface LiveMetrics {
  totalSales: number;
  pendingSales?: number;
  pendingPaymentCount?: number;
  orderCount: number;
  instantOrderCount: number;
  activeReservations: number;
  visits: number;
}
export interface LiveConsoleCapabilities {
  readConsole?: boolean;
  read?: boolean;
  operate: boolean;
  manage: boolean;
  reviewPayments?: boolean;
}
export interface LiveReviewConsoleData {
  store: { id: string; name: string; logoUrl?: string | null };
  capabilities: LiveConsoleCapabilities & { readConsole: false };
  serverNow: string;
}
export interface LiveConsoleData {
  readiness?: LiveReadiness;
  deliveryMethods?: LiveDeliveryMethod[];
  paymentIssues?: Array<{
    checkoutId: string;
    orderNumber: string | null;
    customer: LiveCustomer;
    total: number;
    requiresRefund: boolean;
    needsReview: boolean;
    refundStatus: string | null;
    message: string;
  }>;
  store?: { id: string; name: string; logoUrl?: string | null };
  config: LiveConfig;
  session: LiveSession | null;
  products: LiveProduct[];
  reservations: LiveReservation[];
  /** Clientes que entraron al live de esta tienda (FEAT-33 D3: buscar para marcar de confianza). */
  customers?: LiveTrustedCustomer[];
  trustedCustomers: LiveTrustedCustomer[];
  metrics: LiveMetrics;
  paymentMethods: LivePaymentMethod[];
  capabilities: LiveConsoleCapabilities;
  serverNow: string;
}
export interface LivePublicOrder {
  buyerStatus?: string;
  checkoutId?: string;
  method?: LivePaymentMethod;
  manualPayment?: LiveManualPayment | null;
  id: string;
  orderNumber?: string | null;
  status: string;
  paymentStatus: string;
  total: number;
  trackingUrl?: string | null;
  createdAt: string;
  items: {
    variantId?: string;
    name: string;
    quantity: number;
    unitPrice: number;
  }[];
}
/** FEAT-33 L7b: volumen y regalo de POWIP Live que ve cada producto. */
export interface LivePromoOffer {
  volumes: Array<{
    id: string;
    name: string;
    minQty: number;
    maxQty: number | null;
    packPrice: number;
    variantIds: string[];
  }>;
  gifts: Array<{ id: string; name: string; minAmount: number | null; giftName: string }>;
}
/** FEAT-33 L7b: el carrito (apartados sin pago) con el motor de promociones. */
export interface LiveCartPromos {
  discount: number;
  lines: Array<{ reservationId: string; promoDiscount: number; lineTotal: number; promoId: string; promoLabel: string }>;
  gift: { promoId: string; name: string; giftName: string } | null;
  suggestions: Array<
    | { kind: "VOLUME"; promoId: string; missing: number; text: string }
    | { kind: "GIFT"; promoId: string; missingAmount: number; text: string }
  >;
}
/** Línea de la cotización; con promos del live trae el neto, el descuento y el regalo a S/ 0. */
export interface LiveQuoteItem {
  variantId: string;
  name: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  regularPrice?: number;
  lineTotal?: number;
  promoDiscount?: number;
  promoId?: string | null;
  promoLabel?: string | null;
  isGift?: boolean;
}
export interface LivePublicData {
  channel?: "LIVE" | "WHATSAPP";
  /** FEAT-33 L7b: solo en POWIP Live (null en /catalogo y links). */
  promos?: LivePromoOffer | null;
  cartPromos?: LiveCartPromos | null;
  /** FEAT-33 C5: la creadora del link está en vivo (su live, con precios live). */
  creatorLive?: { name: string } | null;
  deliveryOptions?: StoreDeliveryOption[];
  deliveryMethods?: LiveDeliveryMethod[];
  /** FEAT-39 T3c: la tienda cobra el envío con su regla; las opciones se piden por destino (`shipping-options`). */
  shippingRules?: boolean;
  store: { id: string; name: string; logoUrl?: string | null };
  config: LiveConfig;
  session: LiveSession | null;
  products: LiveProduct[];
  reservations: LiveReservation[];
  serverNow: string;
  isTrusted: boolean;
  /** Punto 18: la bolsa abierta de este visitante (solo la suya). */
  bag?: LiveBagView | null;
  customer?: LiveCustomer | null;
  orders?: LivePublicOrder[];
  paymentMethods?: LivePaymentMethod[];
}
export interface LiveQuoteInput {
  items: { variantId: string; quantity: number }[];
  reservationIds?: string[];
  customer: LiveCustomer;
  delivery: LiveDelivery;
  receipt: {
    dni?: string;
    type: "BOLETA" | "FACTURA";
    ruc?: string;
    businessName?: string;
  };
  /** Punto 18: con bolsa, cuánto paga hoy (todo o el adelanto). */
  payMode?: LiveBagPayMode;
}
export interface LivePurchaseInput extends LiveQuoteInput {
  method: LivePaymentMethod;
  idempotencyKey: string;
  quoteId: string;
}
export interface LiveQuote {
  quoteId: string;
  expiresAt: string;
  items?: LiveQuoteItem[];
  serverNow?: string;
  subtotal: number;
  shipping: number;
  total: number;
  currency?: string;
  combinedOrderId?: string | null;
  combinedOrderNumber?: string | null;
  /** FEAT-39 T3c: solo con la regla de la tienda. «Por coordinar» llega con `shipping` = 0. */
  shippingStatus?: LiveShippingStatus;
  shippingLabel?: string;
  /** Punto 18: esta compra entra a una bolsa. `total` es la compra; hoy se paga `bag.payNow`. */
  bag?: LiveQuoteBag | null;
  /** Punto 18: hay bolsa, pero esta compra va a otra dirección o comprobante: pedido aparte. */
  bagNotice?: "DIFFERENT_DELIVERY" | null;
}
export type LiveShippingStatus = "OK" | "POR_COORDINAR";
/** FEAT-39 T3c: lo que cobra la regla de la tienda por un destino. */
export interface LiveShippingOption {
  status: LiveShippingStatus;
  charged: number | null;
  label: string;
}
export interface LiveShippingAgency extends LiveShippingOption {
  /** `ter_id` de Shalom: va como `agencyId`. */
  agencyKey: string;
  /** Nombre del catálogo de Shalom: va como `agency`. */
  name: string;
  address: string;
}
export interface LiveRuleShippingOptions {
  rules: true;
  /** null: no hay envío a domicilio a ese destino (fuera de Lima y Callao, o «no envío»). */
  home: LiveShippingOption | null;
  agencies: LiveShippingAgency[];
}
export type LiveShippingOptions = { rules: false } | LiveRuleShippingOptions;
export interface LiveCheckout {
  trackingUrl?: string | null;
  buyerStatus?: string;
  manualPayment?: LiveManualPayment | null;
  checkoutId?: string;
  quote?: LiveQuote;
  serverNow?: string;
  checkoutUrl?: string | null;
  paymentUrl?: string | null;
  orderId?: string;
  status?: string;
  message?: string;
}

export interface LiveYapeConfig {
  enabled: boolean;
  phone: string;
  holder: string;
  qrUrl: string | null;
  reviewHours: number;
}
export type LiveManualPaymentStatus =
  | "AWAITING_PROOF"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "EXPIRED";
export interface LiveManualPayment {
  status: LiveManualPaymentStatus;
  phone: string;
  holder: string;
  qrUrl?: string | null;
  operationNumber?: string | null;
  proofDeadlineAt: string | null;
  reviewDeadlineAt: string | null;
  proofUploadedAt?: string | null;
  overdue?: boolean;
  hasProof?: boolean;
  rejectionReason?: string | null;
  reason?: string | null;
}
export interface LiveCheckoutSnapshot extends LiveCheckout {
  paymentAttempts?: {
    status: string;
    operationNumber?: string;
    reason?: string;
    submittedAt?: string;
    reviewedAt?: string;
  }[];
  orderStatus?: string | null;
  trackingUrl?: string | null;
  checkoutId: string;
  method?: LivePaymentMethod;
  customer?: LiveCustomer;
  delivery?: LiveQuoteInput["delivery"];
  receipt?: LiveQuoteInput["receipt"];
  orderNumber?: string | null;
  createdAt?: string;
  manualPayment?: LiveManualPayment | null;
  canReview?: boolean;
}
/** Prendas con IMEI/serie del pedido Live: el negocio elige cada unidad al validar el Yape. */
export interface LiveUnitLine {
  orderItemId: string;
  variantId: string;
  sku: string;
  productName: string;
  attributes: Record<string, string>;
  quantity: number;
  trackingMode: "SERIAL" | "IMEI";
  unitIds: string[];
}
export interface LiveOrderUnits {
  orderId: string;
  inventoryId: string;
  assignmentStatus?: string | null;
  assignmentError?: string | null;
  ready: boolean;
  lines: LiveUnitLine[];
}
export interface LiveYapeReview extends LiveCheckoutSnapshot {
  reviewFlags?: string[];
  units?: LiveOrderUnits | null;
  quote: LiveQuote;
  customer: LiveCustomer;
  createdAt: string;
}

export interface LiveDelivery {
  type: "HOME" | "AGENCY";
  department?: string;
  province?: string;
  district?: string;
  address?: string;
  reference?: string;
  courier?: "MOTORIZADO" | "SHALOM" | "OLVA";
  agencyId?: string;
  agency?: string;
  dni?: string;
  lat?: number;
  lng?: number;
}
export interface StoreDeliveryOption extends LiveDelivery {
  id: string;
  enabled: boolean;
  price: number;
  hours?: string;
}

export type LiveDeliveryMethod = "HOME" | "AGENCY";
export interface LiveReadiness {
  ready: boolean;
  checks: {
    code: "YAPE" | "PRODUCTS" | "STOCK" | "SHIPPING" | "CUSTOMER_REVIEW";
    ready: boolean;
    message: string;
  }[];
}

/** FEAT-33 C1: acuerdo de comisión con cada creadora o vendedor (nunca por producto). */
export type LiveAgreement =
  | { type: "PERCENT"; percent: number }
  | { type: "PER_UNIT"; amount: number }
  | { type: "RESELLER"; percent: number }
  | { type: "VOLUME"; period: "MONTH" | "LIVE"; tiers: { from: number; percent: number }[] };
export interface LiveSellerStats {
  sales: number;
  units: number;
  orders: number;
  earned: number;
  pendingConfirmation: number;
  paid: number;
  toPay: number;
}
/** FEAT-33 L5b: acceso de la creadora a su portal (lo que ve el negocio). */
export interface LiveSellerAccess {
  status: "INVITED" | "ACTIVE" | "PAUSED";
  hasPassword: boolean;
  lastLoginAt: string | null;
  locked: boolean;
  lockedUntil: string | null;
  pendingLink: { kind: "INVITE" | "RESET"; expiresAt: string } | null;
}
export interface LiveSeller {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  social: string | null;
  code: string;
  userId: string | null;
  status: "ACTIVE" | "REMOVED";
  agreement: LiveAgreement;
  createdAt: string;
  productIds: string[];
  stats: LiveSellerStats;
  /** null = todavía no tiene acceso al portal. */
  access?: LiveSellerAccess | null;
  /** C5: está en vivo con su link. */
  onAir?: boolean;
}
export interface LiveSellersData {
  sellers: LiveSeller[];
  /** Asesoras de la configuración que todavía no venden por comisión. */
  advisors: { id: string; name: string; code: string }[];
  kpis: { sales: number; earned: number; toPay: number; pendingConfirmation: number; sellers: number };
  suggestedAgreement: LiveAgreement;
  /** Punto 14: quién asume el descuento en las ventas de creadoras. Sin valor = SELLER (como siempre). */
  discountBearer?: LiveDiscountBearer;
  /** Punto 17: quién arma los packs de las creadoras. Sin valor = solo el negocio (como siempre). */
  creatorPacks?: LiveCreatorPacksConfig;
}
export type LiveDiscountBearer = "SELLER" | "BUSINESS";
/** Punto 17: negocio = solo el negocio arma; aprobacion = la creadora arma y el negocio aprueba; limites = se publica sola si no baja del descuento máximo. */
export type LiveCreatorPackMode = "negocio" | "aprobacion" | "limites";
export interface LiveCreatorPacksConfig {
  mode: LiveCreatorPackMode;
  maxDiscountPct: number;
}
export interface LiveSellerSaleLine {
  id: string;
  orderId: string;
  orderNumber: string;
  createdAt: string;
  quantity: number;
  paid: number;
  state: "CONFIRMED" | "PENDING" | "VOID";
  commission: number;
  customer: string;
  product: string;
}
export interface LiveSellerSales {
  seller: Omit<LiveSeller, "productIds" | "stats">;
  stats: LiveSellerStats;
  lines: LiveSellerSaleLine[];
  payouts: { id: string; amount: number; note: string | null; paidAt: string }[];
}
export interface LiveSellerInput {
  name: string;
  email?: string;
  phone?: string;
  social?: string;
  agreement: LiveAgreement;
  productIds: string[];
  fromAdvisorId?: string;
}

/* FEAT-33 L5b: portal de la creadora. */
export interface LiveSellerPortalSession {
  token: string;
  expiresAt: string;
  seller: { name: string };
}
export interface LiveSellerPortalMe {
  seller: {
    name: string;
    social: string | null;
    code: string;
    agreement: LiveAgreement;
    /** C5: «Estoy en vivo»; se apaga solo en `onAirUntil` (8 h). */
    onAir?: boolean;
    onAirUntil?: string | null;
  };
  store: { name: string; slug: string };
  stats: LiveSellerStats;
  today: { units: number; orders: number };
  lastPayoutAt: string | null;
}
export interface LiveSellerPortalProduct {
  productId: string;
  name: string;
  imageUrl: string | null;
  regularPrice: number;
  livePrice: number;
  available: number;
}
/** Punto 17: «Mis packs» de la creadora. */
export type LiveCreatorPackState = "PUBLISHED" | "PAUSED" | "PENDING" | "REJECTED";
export interface LiveCreatorPackComponent {
  variantId: string;
  productId: string;
  name: string;
  variantLabel: string;
  quantity: number;
  imageUrl: string | null;
  livePrice: number;
}
export interface LiveCreatorPack {
  id: string;
  variantId: string;
  name: string;
  price: number;
  state: LiveCreatorPackState;
  components: LiveCreatorPackComponent[];
  /** Lo que sumarían sus productos a precio live. */
  liveTotal: number;
  /** Solo en «con límites»: el precio más bajo que el negocio permite. */
  minPrice: number | null;
}
export interface LiveCreatorPackCatalogItem {
  variantId: string;
  productId: string;
  name: string;
  variantLabel: string;
  imageUrl: string | null;
  livePrice: number;
  available: number;
}
export interface LiveCreatorPacksOverview {
  mode: LiveCreatorPackMode;
  maxDiscountPct: number;
  canCreate: boolean;
  maxPacks: number;
  packs: LiveCreatorPack[];
  /** Sus productos habilitados, para armar el bundle. */
  catalog: LiveCreatorPackCatalogItem[];
  /** Packs que armó el negocio y que ella también puede vender. */
  businessPacks: {
    productId: string;
    variantId: string;
    name: string;
    imageUrl: string | null;
    livePrice: number;
    available: number;
  }[];
}
export interface LiveCreatorPackInput {
  name: string;
  price: number;
  components: { variantId: string; quantity: number }[];
}
export interface LiveSellerPortalSales {
  stats: LiveSellerStats;
  lines: LiveSellerSaleLine[];
  payouts: { amount: number; paidAt: string }[];
}

/** Almacenes que se pueden elegir para los pedidos del live (GET live/stores/:id/warehouses). */
export interface LiveWarehouseOption {
  id: string;
  name: string;
  /** Vinculado a la tienda en Inventario. */
  linked: boolean;
  isDefault: boolean;
}
export interface LiveWarehouses {
  chosenId: string | null;
  /** El almacén que usa hoy el live; null si no hay uno utilizable. */
  effective: { id: string; name: string } | null;
  source: "CHOSEN" | "DEFAULT" | "OWN" | null;
  /** Por qué no hay almacén utilizable (si effective es null). */
  message: string | null;
  options: LiveWarehouseOption[];
  inactive: { id: string; name: string; linked: boolean }[];
}

/** Estado de cada promoción de la empresa frente al live (la decide ms-ventas). */
export type LivePromoState = "IN_LIVE" | "MISSING_CHANNEL" | "EXPIRED" | "SCHEDULED" | "CAMPAIGN";
export interface LivePromoOverview {
  id: string;
  name: string;
  type: string;
  state: LivePromoState;
  startsAt: string | null;
  endsAt: string | null;
}

import type { OrderDeliveryDetails } from "@/interfaces/IOrder";

export type QuotationStatus = "PREVENTA" | "VENCIDA" | "CONVERTIDA";
/** ABONOS = apartado: el cliente paga en partes (monto libre) hasta completar el total. */
export type QuotationPaymentType = "COMPLETO" | "ADELANTO" | "ABONOS";
export type QuotationPaymentMethod = "YAPE_QR" | "MERCADO_PAGO" | "TRANSFERENCIA";
export type QuotationPaymentStatus = "PENDIENTE" | "APROBADO" | "RECHAZADO";

export interface QuotationLine {
  id?: string;
  productVariantId?: string | null;
  productId?: string | null;
  sku?: string | null;
  name: string;
  variant?: string | null;
  quantity: number;
  unitPrice: number;
  isManual?: boolean;
  packId?: string | null;
  isPack?: boolean;
  isGift?: boolean;
  stockAvailable?: number | null;
  stockInsufficient?: boolean;
  addedBy?: "VENDEDOR" | "CLIENTE";
  attributes?: Record<string, unknown>;
  imageUrl?: string | null;
  /** Descuento de la línea: pct = % sobre el precio; amt = S/ por unidad (igual que Registrar venta). */
  discountMode?: "pct" | "amt" | null;
  discountValue?: number | null;
  /** COMBO = un pack BUNDLE en una sola línea con la variante elegida de cada producto. */
  kind?: "PRODUCT" | "COMBO";
  components?: QuotationLineComponent[];
}

export interface QuotationLineComponent {
  productVariantId: string;
  productId?: string | null;
  name: string;
  variant?: string | null;
  quantity: number;
  unitPrice?: number;
}

/** Descuento de pack por volumen, guardado como línea aparte (el precio de línea no cambia). */
export interface QuotationDiscount {
  promoId: string;
  label: string;
  amount: number;
  lineIds: string[];
}

export interface QuotationHistoryEntry {
  at: string;
  by: "VENDEDOR" | "CLIENTE" | "SISTEMA";
  author?: string;
  kind: "EVENTO" | "COMENTARIO";
  text: string;
}

export interface QuotationReceipt {
  type: "BOLETA" | "FACTURA";
  ruc?: string;
  businessName?: string;
}

export interface QuotationIssuer {
  businessName: string | null;
  ruc: string | null;
  address: string | null;
}

export type QuotationTab =
  | "PENDIENTES"
  | "APARTADOS"
  | "POR_CONVERTIR"
  | "CONVERTIDAS"
  | "VENCIDAS";

/** Avance de un apartado por abonos, calculado por el backend. */
export interface QuotationLayaway {
  total: number;
  /** Abonos aprobados por Finanzas. */
  paid: number;
  /** Abonos registrados que esperan revisión. */
  inReview: number;
  /** Lo que falta abonar (descuenta también lo que está en revisión). */
  remaining: number;
  fullyPaid: boolean;
  covered: boolean;
  /** Abono mínimo opcional (el saldo final siempre se acepta). */
  minimum: number | null;
  /** Fecha límite del apartado. */
  dueAt: string | null;
  overdue: boolean;
  /** Si venció sin pagar todo, lo aprobado queda como saldo a favor del cliente. */
  creditBalance: number;
}

export interface QuotationCatalogItem {
  productVariantId: string;
  productId?: string;
  name: string;
  sku?: string;
  variant?: string;
  unitPrice: number;
  stockAvailable: number | null;
  imageUrl?: string;
  attributes?: Record<string, unknown>;
}

export interface QuotationCatalogPage {
  data: QuotationCatalogItem[];
  page: number;
  limit: number;
  hasMore: boolean;
}

export type PublicQuotationCatalogPage = QuotationCatalogPage;

export interface QuotationPayment {
  id: string;
  amount: number;
  method: QuotationPaymentMethod;
  status: QuotationPaymentStatus;
  proofUrl?: string | null;
  createdAt: string;
  registeredBy?: "VENDEDOR" | "CLIENTE";
}

export interface QuotationAddress {
  address: string;
  district: string;
  department?: string;
  province?: string;
  reference?: string;
  documentNumber?: string;
}

export interface QuotationCustomer extends Partial<QuotationAddress> {
  id: string;
  name: string;
  phone: string;
}

export interface QuotationInventory {
  id: string;
  name: string;
  isActive: boolean;
}

export interface QuotationPaymentDestination {
  id: string;
  method: "YAPE_QR" | "TRANSFERENCIA";
  label: string;
  holder: string;
  phone?: string;
  bank?: string;
  accountNumber?: string;
  cci?: string;
  qrUrl?: string;
  instructions?: string;
  enabled?: boolean;
}

export interface QuotationSettings {
  storeId: string;
  destinations: QuotationPaymentDestination[];
  /** Plazo en días de los apartados por abonos (90 por defecto). */
  layawayDays?: number;
  version: number;
  canManage: boolean;
}

export interface Quotation {
  id: string;
  number: string;
  storeId: string;
  inventoryId?: string | null;
  customerName: string;
  customerPhone: string;
  status: QuotationStatus;
  paymentType: QuotationPaymentType;
  suggestedDeposit?: number | null;
  expiresAt: string;
  layawayDueAt?: string | null;
  layaway?: QuotationLayaway | null;
  lines: QuotationLine[];
  payments: QuotationPayment[];
  total: number;
  pendingBalance: number;
  approvedDeposit: number;
  depositAmount?: number;
  verifiedBalance?: number | null;
  publicToken: string;
  publicUrl: string;
  customerConfirmed: boolean;
  confirmedAt?: string | null;
  sent?: boolean;
  sentAt?: string | null;
  receipt?: QuotationReceipt | null;
  discounts?: QuotationDiscount[];
  subtotal?: number;
  discountTotal?: number;
  /** Flete / envío que se cobra con la cotización (backends anteriores no lo mandan = 0). */
  shippingTotal?: number;
  /** Total a pagar = `total` (productos con descuentos) + flete. */
  grandTotal?: number;
  history?: QuotationHistoryEntry[];
  address?: QuotationAddress | null;
  internalNote?: string | null;
  sellerName?: string | null;
  orderId?: string | null;
  orderNumber?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface CreateQuotationInput {
  storeId: string;
  inventoryId?: string;
  customerName: string;
  customerPhone: string;
  address?: QuotationAddress | null;
  lines: QuotationLine[];
  paymentType: QuotationPaymentType;
  suggestedDeposit?: number | null;
  validityHours?: number;
  expiresAt?: string;
  internalNote?: string;
  /** Flete / envío (S/); 0 = sin flete. */
  shippingTotal?: number;
}

export interface ConvertQuotationInput extends QuotationAddress {
  currency?: string;
  zone?: string;
  documentNumber?: string;
  clientType?: string;
  salesChannel: string;
  /** Ignorado por el backend: siempre «Cotización · POWIP Link». */
  closingChannel?: string;
  deliveryType: string;
  courierId?: string;
  courier?: string;
  shippingTotal?: number;
  salesRegion?: string;
  paymentMethod?: string;
  /** IMEI/series elegidos por variante (uno por unidad) para productos con seguimiento. */
  units?: { productVariantId: string; unitIds: string[] }[];
}

/** Productos de la cotización que piden IMEI/serie al crear la venta. */
export interface QuotationUnitRequirements {
  inventoryId: string | null;
  lines: {
    productVariantId: string;
    sku: string;
    name: string;
    quantity: number;
    trackingMode: "IMEI" | "SERIAL";
  }[];
}

export interface QuotationListParams {
  storeId: string;
  status?: QuotationStatus;
  tab?: QuotationTab;
  page?: number;
  limit?: number;
  search?: string;
}

export interface QuotationListResponse {
  data: Quotation[];
  total: number;
  page: number;
  limit: number;
  summary: Record<QuotationStatus, number> & {
    totalAmount: number;
    pendientes?: number;
    apartados?: number;
    porConvertir?: number;
    convertidas?: number;
    vencidas?: number;
    /** Pendientes + por convertir. */
    montoEnJuego?: number;
  };
}

export interface PublicConfirmQuotationInput {
  address?: QuotationAddress;
  receipt?: QuotationReceipt;
  note?: string;
}

export interface QuotationPaymentInput {
  amount: number;
  method: QuotationPaymentMethod;
  proofUrl?: string;
}

export interface ReconcileQuotationLeadPaymentInput {
  /** Explicit financial reconciliation; historical JSON does not declare currency. */
  currency: string;
  /** Acknowledge the approved JSON evidence with the current Finance actor. */
  confirmApproved?: boolean;
}

export interface ReconciledQuotationLeadPayment {
  id: string;
  leadId: string;
  currency: string;
  amount: number | string;
  status: "PENDING" | "PAID" | "LOST";
  leadPaymentVersion: number;
  order?: { id: string } | null;
}

/** Same public order projection returned by the normal tracking endpoint. */
export interface PublicOrderTracking {
  orderNumber: string;
  status: string;
  deliveryType: string;
  delivery?: OrderDeliveryDetails;
  createdAt: string;
  customerNotes: string | null;
  customer: {
    fullName: string;
    address?: string | null;
    district?: string;
    city?: string;
    province?: string;
  };
  items: {
    productName: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
    attributes?: Record<string, unknown>;
  }[];
  totals: {
    grandTotal: number;
    totalPaid: number;
    pendingAmount: number;
  };
  timeline: {
    step: string;
    label: string;
    completed: boolean;
    current: boolean;
  }[];
  courier?: string | null;
  businessName?: string;
  businessPhone?: string | null;
  shippingInfo?: {
    shippingKey?: string | null;
    shippingCode?: string | null;
    shalomDestinationAgency?: string | null;
    externalTrackingNumber?: string | null;
    trackingUrl?: string | null;
  } | null;
}

/** Public endpoint deliberately omits internal notes and staff/tenant identifiers. */
export interface PublicQuotation {
  number: string;
  customerName: string;
  status: QuotationStatus;
  paymentType: QuotationPaymentType;
  suggestedDeposit?: number | null;
  expiresAt: string;
  layawayDueAt?: string | null;
  layaway?: QuotationLayaway | null;
  lines: QuotationLine[];
  payments: QuotationPayment[];
  total: number;
  pendingBalance: number;
  approvedDeposit: number;
  depositAmount?: number;
  verifiedBalance?: number | null;
  customerConfirmed: boolean;
  confirmedAt?: string | null;
  sent?: boolean;
  sentAt?: string | null;
  receipt?: QuotationReceipt | null;
  discounts?: QuotationDiscount[];
  subtotal?: number;
  discountTotal?: number;
  shippingTotal?: number;
  grandTotal?: number;
  issuer?: QuotationIssuer;
  createdAt?: string;
  address?: QuotationAddress | null;
  orderNumber?: string | null;
  trackingStatus?: string | null;
  tracking?: PublicOrderTracking | null;
  trackingUrl?: string | null;
  sellerPhone?: string | null;
  storeName?: string | null;
  businessPhone?: string | null;
  businessName?: string;
  paymentDestinations?: QuotationPaymentDestination[];
}

// Tipos del comprobante del pedido. Antes vivían en printOrderLabel.ts (borrado en
// frontend#594); los usan la nota de venta en PDF, la guía de salida y las pantallas.
import { type OrderDeliveryDetails, type OrderPickupContact } from "@/interfaces/IOrder";
import type { LabelBrandCompany } from "./orderLabelFormat";
import type { PrintableReceiptItem, PrintableReceiptTracking } from "./receiptUnitCodes";

export interface OrderReceipt extends PrintableReceiptTracking {
  companyId?: string;
  orderId: string;
  orderNumber: string;
  receiptType?: string;
  status: string;
  createdAt: string;
  notes?: string | null;
  customerNotes?: string | null;
  salesChannel?: string;
  closingChannel?: string;
  callStatus?: string;
  callAttempts?: number;
  callbackAt?: string | null;
  delivery?: OrderDeliveryDetails;
  pickupContact?: OrderPickupContact | null;
  customer: {
    id?: string;
    fullName: string;
    phoneNumber?: string;
    dni?: string;
    address?: string;
    district?: string;
    city?: string;
    province?: string;
    clientType?: string;
    reference?: string;
    googleMapsUrl?: string | null;
  };
  items: (PrintableReceiptItem & {
    productName: string;
    sku?: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
    discountAmount: number;
    attributes?: Record<string, any>;
    isPromoItem?: boolean;
    addedByUserId?: string | null;
    addedByUserName?: string | null;
    addedAt?: string | null;
  })[];
  payments: {
    id: string;
    paymentMethod: string;
    amount: number;
    paymentDate: string;
    status: string;
  }[];
  totals: {
    /** FEAT-44: lo que se cobra en su pedido vinculado, no en este. */
    saldoVinculado?: number;
    productsTotal: number;
    taxTotal: number;
    shippingTotal: number;
    discountTotal: number;
    grandTotal: number;
    totalPaid: number;
    pendingAmount: number;
    /** FEAT-43 T2: null = sin definir (lo paga el negocio). */
    fletePaga?: "negocio" | "cliente" | null;
  };
  externalTrackingNumber?: string | null;
  shippingCode?: string | null;
  shippingKey?: string | null;
  hasShippingKey?: boolean | null;
  shippingOffice?: string | null;
  upsellOffered?: boolean;
  upsellAccepted?: boolean;
  upsellDetails?: string | null;
  externalSource?: string | null;
}

export interface PrintLabelCompany extends LabelBrandCompany {
  billingAddress?: string;
  phone?: string;
}

export const PRINT_DELIVERY_TYPE_LABEL: Record<string, string> = {
  DOMICILIO: "Envío a domicilio",
  RETIRO_TIENDA: "Retiro en tienda negocio",
  PUNTO_EXTERNO: "Recojo en tienda courier",
};

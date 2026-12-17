import JsBarcode from "jsbarcode";
import QRCode from "qrcode";
import { format } from "date-fns";
import { toast } from "sonner";
import { type OrderDeliveryDetails, type OrderPickupContact } from "@/interfaces/IOrder";
import { asShippingRecipient } from "./shippingRecipient";
import { operationalStatus, receiptFinancialState } from "./orderState";
import type { OrderStatus } from "@/interfaces/IOrder";
import { renderReceiptCustomerNotesHtml } from "./receiptCustomerNotes";
import {
  formatLabelLocation,
  labelAgency,
  labelBrand,
  nonZeroTotalsSegments,
  orderLabelStatus,
  printablePaymentMethods,
  printableSku,
  printableText,
  type LabelBrandCompany,
} from "./orderLabelFormat";
import {
  renderPrintableUnitCodesHtml,
  escapePrintHtml,
  type PrintableReceiptItem,
  type PrintableReceiptTracking,
  type PrintDocumentOptions,
} from "./receiptUnitCodes";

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
    productsTotal: number;
    taxTotal: number;
    shippingTotal: number;
    discountTotal: number;
    grandTotal: number;
    totalPaid: number;
    pendingAmount: number;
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

/**
 * FEAT-40 F0 — datos del pedido que el receipt no trae (tienda, courier,
 * almacén…). Los pone quien imprime: el OrderHeader en los modales, el `Sale`
 * de la lista en los lotes. OrderHeader es asignable tal cual.
 */
export interface LabelOrderContext {
  storeId?: string | null;
  stockStoreName?: string | null;
  courier?: string | null;
  deliveryType?: string | null;
  callbackAt?: string | null;
  status?: string | null;
  /** Segundo contacto del pedido (#556): la etiqueta sale a su nombre si `receives`. */
  pickupContact?: OrderPickupContact | null;
}

export function toLabelOrderContext(source: LabelOrderContext): LabelOrderContext {
  const { storeId, stockStoreName, courier, deliveryType, callbackAt, status, pickupContact } = source;
  return { storeId, stockStoreName, courier, deliveryType, callbackAt, status, pickupContact };
}

type LabelPayment = { paymentMethod: string; amount?: number; status?: string; id?: string; paymentDate?: string };

/**
 * Lo que lee la etiqueta. `OrderReceipt` (modales) y el `ReceiptData` del lote
 * son asignables: en lote un receipt puede llegar sin items, pagos ni totales
 * y no debe tumbar la impresión de todo el lote.
 */
export type LabelReceipt = Omit<OrderReceipt, "items" | "payments" | "totals" | "createdAt" | "status" | "customer"> & {
  status?: string;
  createdAt?: string;
  customer: Partial<OrderReceipt["customer"]> & { fullName: string };
  items?: OrderReceipt["items"];
  payments?: LabelPayment[];
  totals?: OrderReceipt["totals"];
};

export interface LabelEntry {
  receipt: LabelReceipt;
  context?: LabelOrderContext | null;
}

export const PRINT_DELIVERY_TYPE_LABEL: Record<string, string> = {
  DOMICILIO: "Envío a domicilio",
  RETIRO_TIENDA: "Retiro en tienda negocio",
  PUNTO_EXTERNO: "Recojo en tienda courier",
};

export async function generateQR(text: string, size = 120): Promise<string> {
  try {
    return await QRCode.toDataURL(text, { width: size });
  } catch (err) {
    console.error("Error generating QR", err);
    return "";
  }
}

export interface GenerateBarcodeOptions {
  width?: number;
  height?: number;
  fontSize?: number;
  /** Zona de silencio (quiet zone) en px a cada lado — 0 mantiene el
   * comportamiento previo; subirlo ayuda a que el lector escanee cuando el
   * código va a imprimirse muy pegado a otros elementos. */
  margin?: number;
  /** true (default) mantiene el comportamiento previo — texto legible debajo
   * de las barras. Desactivarlo ahorra una línea por código cuando ese mismo
   * número ya se muestra aparte (ej. una fila de tabla con 50+ códigos). */
  displayValue?: boolean;
}

export function generateBarcode(
  text: string,
  options?: GenerateBarcodeOptions,
): string {
  try {
    const canvas = document.createElement("canvas");
    JsBarcode(canvas, text, {
      format: "CODE128",
      width: options?.width ?? 2,
      height: options?.height ?? 40,
      displayValue: options?.displayValue ?? true,
      fontSize: options?.fontSize ?? 12,
      margin: options?.margin ?? 0,
    });
    return canvas.toDataURL();
  } catch (err) {
    console.error("Error generating barcode", err);
    return "";
  }
}

const LABEL_STYLES = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: Arial, sans-serif;
    font-size: 13.5px;
    font-weight: 700;
    padding: 14px;
    max-width: 380px;
    margin: 0 auto;
    color: #000;
  }
  .label-page { max-width: 380px; margin: 0 auto; }
  .company-header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding-bottom: 10px;
    border-bottom: 2px solid #000;
    margin-bottom: 10px;
  }
  .logo-box {
    width: 48px;
    height: 48px;
    border-radius: 8px;
    border: 1.5px solid transparent;
    color: #000;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 10px;
    font-weight: 700;
    flex-shrink: 0;
    overflow: hidden;
  }
  .logo-box img { width: 100%; height: 100%; object-fit: contain; }
  .company-name { font-size: 18px; font-weight: 700; }
  .company-meta { font-size: 11.5px; color: #000; font-weight: 700; margin-top: 2px; }

  .order-block {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    margin-bottom: 8px;
  }
  .order-qr { width: 72px; height: 72px; flex-shrink: 0; }
  .order-number { font-size: 23px; font-weight: 700; letter-spacing: 0.5px; }
  .order-dates { font-size: 11.5px; color: #000; font-weight: 700; margin-top: 3px; display: flex; gap: 10px; }
  .order-dates b { color: #000; }
  /* Los rellenos de color (pastel o solidos) no imprimen bien en impresoras
     térmicas monocromas — el dithering vuelve el texto ilegible (fondo negro
     con letras blancas, o pasteles que quedan sin contraste). Todos los
     "badges" de esta etiqueta usan borde + texto negro en vez de relleno de
     color, que es lo único que se lee consistente en térmica. */
  .status-badge {
    display: inline-block;
    margin-top: 5px;
    padding: 3px 10px;
    border: 1.5px solid #000;
    border-radius: 4px;
    font-size: 11px;
    font-weight: 700;
    color: #000;
  }

  .barcode-wrap { text-align: center; margin: 8px 0 10px; padding-bottom: 8px; border-bottom: 1px dashed #999; }
  .barcode-wrap img { max-width: 100%; height: 48px; }

  .cod-banner {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: #000;
    color: #fff;
    padding: 9px 11px;
    border: 2.5px solid #000;
    border-radius: 6px;
    margin-bottom: 10px;
  }
  .cod-banner .cod-label { font-size: 11.5px; font-weight: 700; text-transform: uppercase; line-height: 1.4; }
  .cod-banner .cod-amount { font-size: 23px; font-weight: 700; white-space: nowrap; }
  .paid-banner {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: #fff;
    color: #000;
    padding: 9px 11px;
    border: 2.5px solid #000;
    border-radius: 6px;
    margin-bottom: 10px;
    font-size: 13px;
    font-weight: 700;
  }

  .info-row { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 8px; padding-bottom: 8px; border-bottom: 1px dashed #999; }
  .customer-info { font-size: 12px; line-height: 1.6; }
  .customer-info b { font-weight: 700; }
  .location-info { text-align: right; font-size: 11.5px; flex-shrink: 0; }
  .district-pill {
    display: inline-block;
    background: #fff;
    color: #000;
    font-weight: 700;
    padding: 3px 9px;
    border: 1.5px solid #000;
    border-radius: 4px;
    font-size: 12px;
    margin-bottom: 3px;
  }
  .location-info div { color: #000; font-weight: 700; }

  .courier-row {
    display: flex;
    justify-content: space-between;
    font-size: 12px;
    padding: 6px 0;
    border-bottom: 1px dashed #999;
    margin-bottom: 8px;
    color: #000;
  }
  .courier-row b { font-weight: 700; }

  .picking-header {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-bottom: 6px;
  }
  .picking-title { font-size: 12.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; }
  .picking-almacen { font-size: 11px; color: #000; font-weight: 700; text-align: right; }

  .pick-item { display: flex; gap: 8px; align-items: flex-start; padding: 7px 0; border-bottom: 1px dotted #999; }
  .pick-checkbox { width: 15px; height: 15px; border: 1.5px solid #000; border-radius: 2px; margin-top: 2px; flex-shrink: 0; }
  .pick-qty { text-align: center; width: 28px; flex-shrink: 0; }
  .pick-qty .num { font-size: 17px; font-weight: 700; line-height: 1; }
  .pick-qty .unit { font-size: 9.5px; color: #000; font-weight: 700; }
  .pick-body { flex: 1; min-width: 0; }
  .pick-name { font-weight: 700; font-size: 12.5px; }
  .pick-meta { font-size: 11px; color: #000; font-weight: 700; margin-top: 1px; }
  .pick-price { font-size: 12.5px; font-weight: 700; white-space: nowrap; }
  .pick-summary { font-size: 11px; color: #000; font-weight: 700; margin-top: 6px; }

  .totals { margin-top: 10px; padding-top: 8px; border-top: 1px solid #000; font-size: 12px; }
  .totals-line { color: #000; font-weight: 700; margin-bottom: 4px; }
  .total-main { display: flex; justify-content: space-between; align-items: baseline; }
  .total-main .label { font-size: 16px; font-weight: 700; }
  .total-main .value { font-size: 20px; font-weight: 700; }
  .advance-line { display: flex; justify-content: space-between; font-size: 11.5px; color: #000; font-weight: 700; margin-top: 3px; }

  .tracking-section {
    margin-top: 10px;
    padding-top: 8px;
    border-top: 1px dashed #000;
    font-size: 11.5px;
  }
  .tracking-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
  .tracking-item { line-height: 1.25; }
  .tracking-label { color: #000; font-weight: 700; font-size: 10px; text-decoration: underline; }
  .tracking-value { font-weight: 700; display: block; color: #000; font-size: 12.5px; }
  .totals, .tracking-section { break-inside: avoid; page-break-inside: avoid; }

  @media print {
    body { padding: 8px; }
    @page { margin: 5mm; size: 100mm auto; }
  }
`;

/** Monto con el formato de hoy; los que restan llevan «−» (U+2212). */
const money = (amount: number, negative = false) => `${negative ? "−" : ""}S/ ${amount.toFixed(2)}`;

function hasFinancialPayments(payments: LabelPayment[] | undefined): payments is (LabelPayment & { amount: number })[] {
  return !!payments && payments.every((p) => p.amount !== undefined);
}

/**
 * Arma el contenido de UNA etiqueta (sin abrir ventana ni imprimir) — usado
 * por `buildOrderLabelDocument`, que comparten la impresión individual, la
 * de lote (`bulk-receipt-printer.ts`) y la vista previa del comprobante, para
 * no mantener plantillas divergentes (FEAT-40 F0).
 */
async function buildOrderLabelHtml(
  receipt: LabelReceipt,
  context: LabelOrderContext | null | undefined,
  company?: PrintLabelCompany | null,
  pageBreakAfter = false,
): Promise<string> {
  // A quién sale el envío (#556): el segundo contacto si Ventas lo marcó como quien recibe; si el receipt no lo trae,
  // el del pedido que pasó quien imprime.
  receipt = asShippingRecipient(receipt.pickupContact ? receipt : { ...receipt, pickupContact: context?.pickupContact });

  // El QR apunta al link público de rastreo (mismo que "Copiar link de
  // rastreo" en el modal) — antes codificaba el orderId crudo (un UUID), que
  // al escanearlo solo mostraba texto plano, no información del pedido.
  const trackingUrlForQr = `${process.env.NEXT_PUBLIC_LANDING_URL}/rastreo/${receipt.orderNumber}`;
  const qrDataUrl = await generateQR(trackingUrlForQr);
  const barcodeDataUrl = generateBarcode(receipt.orderNumber);

  const items = receipt.items ?? [];
  const payments = receipt.payments ?? [];
  // Approval, collection labels and key visibility share the same financial projection.
  const { totalPaid, pendingAmount, isPaid } = receiptFinancialState({
    totals: receipt.totals ?? { grandTotal: Number.NaN },
    payments: hasFinancialPayments(receipt.payments) ? receipt.payments : undefined,
  });
  const keyLocked = !isPaid;

  const brand = labelBrand(company, context?.storeId);
  // "Almacén": el de salida si quien imprime lo conoce; si no, la tienda del
  // pedido, como antes.
  const storeName = company?.stores?.find((s) => s.id === context?.storeId)?.name;
  const warehouseName = context?.stockStoreName || storeName;
  const hasTrackedItems = items.some(item => item.trackingMode === "SERIAL" || item.trackingMode === "IMEI");
  const rawStatus = operationalStatus((hasTrackedItems ? receipt.status : context?.status ?? receipt.status) as OrderStatus);
  const statusLabel = orderLabelStatus(rawStatus);
  // Un tipo de entrega que no se conoce sale como viene; sin ninguno (o con relleno) no se imprime nada.
  const deliveryLabel = printableText(
    receipt.delivery
      ? receipt.delivery.type === "AGENCY" ? "Recojo en tienda courier" : "Envío a domicilio"
      : PRINT_DELIVERY_TYPE_LABEL[context?.deliveryType ?? ""] ?? context?.deliveryType,
  );
  const courier = printableText(context?.courier);
  const channel = printableText(receipt.salesChannel);
  const brandName = printableText(brand.name);
  // FEAT-40 auditoría #78: «Pago:» solo con medios reales y sin repetir contra entrega (el banner ya lo dice).
  const paymentMethods = printablePaymentMethods(payments.map((p) => p.paymentMethod));
  const phone = printableText(receipt.customer.phoneNumber);
  const dni = printableText(receipt.customer.dni);
  const contact = [phone ? `<b>Tel:</b> ${escapePrintHtml(phone)}` : "", dni ? `<b>DNI:</b> ${escapePrintHtml(dni)}` : ""]
    .filter(Boolean)
    .join(" · ");
  const reference = printableText(receipt.customer.reference);
  const shippingCode = printableText(receipt.shippingCode);
  const totalUnidades = items.reduce((s, it) => s + it.quantity, 0);
  const fmtShort = (d: string | Date) => format(new Date(d), "dd/MM/yy");
  const deliveryDate = context?.callbackAt ?? receipt.callbackAt;
  const destination = receipt.delivery ? {
    address: receipt.delivery.address, district: receipt.delivery.district,
    department: receipt.delivery.department, province: receipt.delivery.province,
  } : {
    address: receipt.customer.address, district: receipt.customer.district,
    department: receipt.customer.city, province: receipt.customer.province,
  };
  const agency = labelAgency(receipt.delivery, receipt.shippingOffice);
  const location = formatLabelLocation(destination);
  const address = printableText(destination.address);
  const totalsSegments = receipt.totals ? nonZeroTotalsSegments(receipt.totals) : [];
  // Bloque de retiro: una sola lista decide qué se imprime y si el bloque se abre, así no puede quedar una caja vacía
  // (p. ej. con la oficina igual a la agencia, que ya sale en «Agencia:», y sin tracking, código ni clave).
  const trackingNumber = printableText(receipt.externalTrackingNumber);
  const office = printableText(receipt.shippingOffice);
  const shippingKey = printableText(receipt.shippingKey);
  const trackingItems: { label: string; valueHtml: string }[] = [
    trackingNumber ? { label: "Tracking:", valueHtml: escapePrintHtml(trackingNumber) } : null,
    office && office !== agency ? { label: "Oficina:", valueHtml: escapePrintHtml(office) } : null,
    shippingCode ? { label: "Código:", valueHtml: escapePrintHtml(shippingCode) } : null,
    shippingKey
      ? {
          label: "Clave:",
          valueHtml: keyLocked
            ? '<span style="color:red; font-weight:bold;">CLAVE OCULTA (Pago Pendiente)</span>'
            : escapePrintHtml(shippingKey),
        }
      : null,
  ].filter((item): item is { label: string; valueHtml: string } => item !== null);

  return `
    <div class="label-page" style="${pageBreakAfter ? "page-break-after: always;" : ""}">
      <div class="company-header">
        <div class="logo-box">
          ${brand.logoUrl ? `<img src="${escapePrintHtml(brand.logoUrl)}" alt="Logo">` : escapePrintHtml(brand.initials)}
        </div>
        <div>
          ${brandName ? `<div class="company-name">${escapePrintHtml(brandName)}</div>` : ""}
          ${brand.ruc ? `<div class="company-meta">RUC ${escapePrintHtml(brand.ruc)}</div>` : ""}
        </div>
      </div>

      <div class="order-block">
        ${qrDataUrl ? `<img src="${escapePrintHtml(qrDataUrl)}" alt="QR" class="order-qr">` : ""}
        <div>
          <div class="order-number">${escapePrintHtml(receipt.orderNumber)}</div>
          <div class="order-dates">
            ${receipt.createdAt ? `<span>Creado: <b>${fmtShort(receipt.createdAt)}</b></span>` : ""}
            ${deliveryDate ? `<span>Entrega: <b>${fmtShort(deliveryDate)}</b></span>` : ""}
          </div>
          <div class="status-badge">${escapePrintHtml(statusLabel)}</div>
        </div>
      </div>

      ${barcodeDataUrl ? `<div class="barcode-wrap"><img src="${escapePrintHtml(barcodeDataUrl)}" alt="Código de barras"></div>` : ""}

      ${
        !isPaid
          ? `
      <div class="cod-banner">
        <div class="cod-label">Por cobrar contra entrega${paymentMethods ? `<br/>Pago: ${escapePrintHtml(paymentMethods)}` : ""}</div>
        <div class="cod-amount">${Number.isFinite(pendingAmount) ? money(pendingAmount) : "Pago por verificar"}</div>
      </div>`
          : `
      <div class="paid-banner">
        <span>✓ Pagado</span>
        <span>${money(receipt.totals?.grandTotal ?? 0)}</span>
      </div>`
      }

      <div class="info-row">
        <div class="customer-info">
          <div><b>Cliente:</b> ${escapePrintHtml(receipt.customer.fullName)}</div>
          ${contact ? `<div>${contact}</div>` : ""}
          ${agency
            ? `<div><b>Agencia:</b> ${escapePrintHtml(agency)}</div>`
            : address ? `<div><b>Dir:</b> ${escapePrintHtml(address)}</div>` : ""}
          ${reference ? `<div><b>Ref:</b> ${escapePrintHtml(reference)}</div>` : ""}
        </div>
        <div class="location-info">
          ${destination.district ? `<div class="district-pill">${escapePrintHtml(destination.district)}</div>` : ""}
          ${location ? `<div class="location-line">${escapePrintHtml(location)}</div>` : ""}
          ${channel ? `<div>Canal: ${escapePrintHtml(channel)}</div>` : ""}
        </div>
      </div>

      ${courier || deliveryLabel
        ? `<div class="courier-row">
        ${courier ? `<span><b>Courier:</b> ${escapePrintHtml(courier)}</span>` : ""}
        ${deliveryLabel ? `<span>${escapePrintHtml(deliveryLabel)}</span>` : ""}
      </div>`
        : ""}

      <div class="picking-header">
        <div class="picking-title">Preparar / Picking</div>
        ${warehouseName ? `<div class="picking-almacen">Almacén<br/><b>${escapePrintHtml(warehouseName)}</b></div>` : ""}
      </div>

      ${items
        .map((item) => {
          const attrs = item.attributes
            ? Object.values(item.attributes).join(" / ")
            : "";
          const sku = printableSku(item.sku);
          const meta = [attrs ? escapePrintHtml(attrs) : "", sku ? `SKU: ${escapePrintHtml(sku)}` : ""].filter(Boolean).join(" · ");
          return `
        <div class="pick-item">
          <div class="pick-checkbox"></div>
          <div class="pick-qty">
            <div class="num">${escapePrintHtml(item.quantity)}</div>
            <div class="unit">und</div>
          </div>
          <div class="pick-body">
            <div class="pick-name">${escapePrintHtml(item.productName)}</div>
            <div class="pick-meta">${meta}</div>
            ${renderPrintableUnitCodesHtml(receipt, item)}
          </div>
          <div class="pick-price">${money(Math.round(Number(item.unitPrice) * 100 * item.quantity) / 100)}</div>
        </div>`;
        })
        .join("")}

      <div class="pick-summary">Total a preparar: ${items.length} ítem${items.length === 1 ? "" : "s"} · ${escapePrintHtml(totalUnidades)} unidad${totalUnidades === 1 ? "" : "es"}</div>

      ${renderReceiptCustomerNotesHtml(receipt.customerNotes)}

      <div class="totals">
        ${totalsSegments.length > 0
          ? `<div class="totals-line">${totalsSegments.map((segment) => `${segment.label} ${money(segment.amount, segment.negative)}`).join(" · ")}</div>`
          : ""}
        <div class="total-main">
          <span class="label">Total</span>
          <span class="value">${receipt.totals ? money(receipt.totals.grandTotal) : "-"}</span>
        </div>
        ${
          totalPaid > 0
            ? `<div class="advance-line"><span>Adelanto pagado</span><span>${money(totalPaid, true)}</span></div>`
            : ""
        }
      </div>

      ${
        trackingItems.length
          ? `
      <div class="tracking-section">
        <div class="tracking-grid">
          ${trackingItems
            .map(
              (item) => `
          <div class="tracking-item">
            <span class="tracking-label">${item.label}</span>
            <span class="tracking-value">${item.valueHtml}</span>
          </div>`,
            )
            .join("")}
        </div>
      </div>
      `
          : ""
      }
    </div>
  `;
}

// "size: 100mm auto" no es CSS válido y el navegador cae a Carta. Aquí se fija una
// página de 100 mm de ancho y el alto de la etiqueta más larga (mínimo 150 mm).
function fitLabelPage(doc: Document): void {
  const width = doc.createElement("style");
  width.textContent = ".label-page { width: 85mm; }";
  doc.head.appendChild(width);
  const tallest = Math.max(0, ...Array.from(doc.querySelectorAll<HTMLElement>(".label-page"), (page) => page.offsetHeight));
  const height = Math.max(150, Math.ceil((tallest * 25.4) / 96) + 16);
  const page = doc.createElement("style");
  page.textContent = `@media print { @page { margin: 5mm; size: 100mm ${height}mm; } }`;
  doc.head.appendChild(page);
}

/**
 * Documento completo de etiquetas de picking (una por página) — el mismo
 * string que se previsualiza (iframe) y que se imprime (ventana o iframe).
 */
export async function buildOrderLabelDocument(
  entries: LabelEntry[],
  company?: PrintLabelCompany | null,
  title = "Etiquetas",
): Promise<string> {
  const labels = await Promise.all(
    entries.map(({ receipt, context }, index) =>
      buildOrderLabelHtml(receipt, context, company, index < entries.length - 1),
    ),
  );
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${escapePrintHtml(title)}</title>
  <style>${LABEL_STYLES}</style>
</head>
<body>
  ${labels.join("")}
</body>
</html>`;
}

function openAndPrint(printWindow: Window, documentHtml: string, isCurrent?: () => boolean, signal?: AbortSignal, fitPage = false): Promise<void> {
  if (signal?.aborted || (isCurrent && !isCurrent())) {
    printWindow.close();
    return Promise.resolve();
  }

  printWindow.document.write(documentHtml);
  printWindow.document.close();

  // Esperar a que cargue el contenido y el QR antes de imprimir
  return new Promise<void>((resolve, reject) => {
    const cancel = () => {
      printWindow.onload = null;
      printWindow.close();
      resolve();
    };
    signal?.addEventListener("abort", cancel, { once: true });
    printWindow.onload = () => {
      signal?.removeEventListener("abort", cancel);
      if (isCurrent && !isCurrent()) {
        printWindow.close();
        resolve();
        return;
      }
      try {
        if (fitPage) fitLabelPage(printWindow.document);
        printWindow.focus();
        printWindow.print();
        printWindow.close();
        resolve();
      } catch (error) {
        reject(error);
      }
    };
  });
}

async function printBuiltLabelDocument(
  build: () => Promise<string>,
  { isCurrent, signal }: PrintDocumentOptions = {},
  fitPage = false,
): Promise<void> {
  if (signal?.aborted || (isCurrent && !isCurrent())) return;
  const printWindow = window.open("", "_blank", "width=420,height=750");
  if (!printWindow) {
    toast.error("No se pudo abrir la ventana de impresión");
    return;
  }
  const cancelBuild = () => printWindow.close();
  signal?.addEventListener("abort", cancelBuild, { once: true });
  try {
    const documentHtml = await build();
    signal?.removeEventListener("abort", cancelBuild);
    if (signal?.aborted) return;
    await openAndPrint(printWindow, documentHtml, isCurrent, signal, fitPage);
  } catch (error) {
    printWindow.close();
    throw error;
  } finally {
    signal?.removeEventListener("abort", cancelBuild);
  }
}

/**
 * Arma y abre la etiqueta de picking (10cm de ancho, alto automático) en una
 * ventana nueva lista para imprimir/guardar como PDF desde el diálogo del
 * navegador. Compartida entre el modal de pedido (Ventas/Operaciones/CC) y el
 * modal de éxito de registro de venta, para que ambos generen exactamente la
 * misma etiqueta en vez de mantener dos plantillas divergentes.
 */
export async function printOrderLabel(
  receipt: LabelReceipt,
  orderHeader: LabelOrderContext | null,
  company?: PrintLabelCompany | null,
  options?: PrintDocumentOptions,
): Promise<void> {
  await printBuiltLabelDocument(
    () => buildOrderLabelDocument([{ receipt, context: orderHeader }], company, `Etiqueta - ${receipt.orderNumber}`),
    options,
  );
}

/**
 * Misma etiqueta pixel-perfect de `printOrderLabel`, pero para varios
 * pedidos en una sola ventana/impresión (una etiqueta por página) — usada
 * donde antes se armaba un HTML de etiqueta aparte y más simple (ej. el
 * modal de éxito de "Enviar a Shalom"), para no mantener dos diseños de
 * etiqueta distintos.
 */
export async function printOrderLabelsBatch(
  items: { receipt: LabelReceipt; orderHeader: LabelOrderContext | null }[],
  company?: PrintLabelCompany | null,
  isCurrent?: () => boolean,
  signal?: AbortSignal,
): Promise<void> {
  if (items.length === 0) return;
  await printBuiltLabelDocument(
    () => buildOrderLabelDocument(
      items.map(({ receipt, orderHeader }) => ({ receipt, context: orderHeader })),
      company,
      "Etiquetas de despacho",
    ),
    { isCurrent, signal },
  );
}

/**
 * «Imprimir etiquetas» de Detalles de Guía: la misma etiqueta, pero los datos se
 * cargan con la ventana ya abierta (si no, el navegador la bloquea). Un campo sin
 * dato no imprime su línea, igual que en las demás etiquetas (FEAT-40 auditoría #78).
 */
export async function printGuideOrderLabels(
  load: () => Promise<{ receipt: LabelReceipt; orderHeader: LabelOrderContext | null }[]>,
  company?: PrintLabelCompany | null,
  options?: PrintDocumentOptions,
): Promise<void> {
  await printBuiltLabelDocument(
    async () => {
      const items = await load();
      return buildOrderLabelDocument(
        items.map(({ receipt, orderHeader }) => ({ receipt, context: orderHeader })),
        company,
        "Etiquetas de pedidos",
      );
    },
    options,
    true,
  );
}

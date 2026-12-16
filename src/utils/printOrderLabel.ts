import JsBarcode from "jsbarcode";
import QRCode from "qrcode";
import { format } from "date-fns";
import { toast } from "sonner";
import { OrderHeader, type OrderDeliveryDetails, type OrderPickupContact } from "@/interfaces/IOrder";
import { asShippingRecipient } from "./shippingRecipient";
import { operationalStatus, receiptFinancialState } from "./orderState";
import type { OrderStatus } from "@/interfaces/IOrder";
import { renderReceiptCustomerNotesHtml } from "./receiptCustomerNotes";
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

export interface PrintLabelCompany {
  name?: string;
  cuit?: string;
  logoUrl?: string;
  billingAddress?: string;
  stores?: { id: string; name: string }[];
}

/**
 * Etiqueta de estado para la impresión — vocabulario de despacho, no el enum
 * crudo. Sin color (solo `label`): el `.status-badge` es borde + texto negro
 * para todos los estados, porque el relleno de color no se lee en impresoras
 * térmicas monocromas.
 */
const PRINT_STATUS_LABEL: Record<string, { label: string }> = {
  PENDIENTE: { label: "POR DESPACHAR" },
  PREPARADO: { label: "POR DESPACHAR" },
  LLAMADO: { label: "POR DESPACHAR" },
  ASIGNADO_A_GUIA: { label: "ASIGNADO A GUÍA" },
  EN_ENVIO: { label: "EN ENVÍO" },
  DESPACHADO: { label: "DESPACHADO" },
  ENTREGADO: { label: "ENTREGADO" },
  ANULADO: { label: "ANULADO" },
};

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

  @media print {
    body { padding: 8px; }
    @page { margin: 5mm; size: 100mm auto; }
  }
`;

/**
 * Arma el contenido de UNA etiqueta (sin abrir ventana ni imprimir) — usado
 * tanto por `printOrderLabel` (una sola orden) como por
 * `printOrderLabelsBatch` (varias, una por página) para no mantener dos
 * plantillas divergentes.
 */
async function buildOrderLabelHtml(
  receipt: OrderReceipt,
  orderHeader: OrderHeader | null,
  company?: PrintLabelCompany | null,
  pageBreakAfter = false,
  showMissing = false,
): Promise<string> {
  receipt = asShippingRecipient(receipt.pickupContact ? receipt : { ...receipt, pickupContact: orderHeader?.pickupContact });

  // El QR apunta al link público de rastreo (mismo que "Copiar link de
  // rastreo" en el modal) — antes codificaba el orderId crudo (un UUID), que
  // al escanearlo solo mostraba texto plano, no información del pedido.
  const trackingUrlForQr = `${process.env.NEXT_PUBLIC_LANDING_URL}/rastreo/${receipt.orderNumber}`;
  const qrDataUrl = await generateQR(trackingUrlForQr);
  const barcodeDataUrl = generateBarcode(receipt.orderNumber);

  // Approval, collection labels and key visibility share the same financial projection.
  const { totalPaid, pendingAmount, isPaid } = receiptFinancialState(receipt);
  const keyLocked = !isPaid;

  // "Almacén" = nombre de la tienda del pedido — no existe un concepto de
  // almacén/bodega separado en el sistema hoy, es el dato más cercano.
  const storeName = company?.stores?.find((s) => s.id === orderHeader?.storeId)?.name;
  const hasTrackedItems = receipt.items.some(item => item.trackingMode === "SERIAL" || item.trackingMode === "IMEI");
  const rawStatus = operationalStatus((hasTrackedItems ? receipt.status : orderHeader?.status ?? receipt.status) as OrderStatus);
  const statusInfo = PRINT_STATUS_LABEL[rawStatus] ?? { label: rawStatus };
  const deliveryLabel = receipt.delivery
    ? receipt.delivery.type === "AGENCY" ? "Recojo en tienda courier" : "Envío a domicilio"
    : PRINT_DELIVERY_TYPE_LABEL[orderHeader?.deliveryType ?? ""] ??
    orderHeader?.deliveryType ??
    "-";
  const paymentMethods =
    Array.from(new Set(receipt.payments.map((p) => p.paymentMethod))).join(" / ") || "-";
  const totalUnidades = receipt.items.reduce((s, it) => s + it.quantity, 0);
  const fmtShort = (d: string | Date) => format(new Date(d), "dd/MM/yy");
  const destination = receipt.delivery ? {
    address: receipt.delivery.address, district: receipt.delivery.district,
    city: receipt.delivery.department, province: receipt.delivery.province,
  } : receipt.customer;

  return `
    <div class="label-page" style="${pageBreakAfter ? "page-break-after: always;" : ""}">
      <div class="company-header">
        <div class="logo-box">
          ${company?.logoUrl ? `<img src="${escapePrintHtml(company.logoUrl)}" alt="Logo">` : "LOGO"}
        </div>
        <div>
          <div class="company-name">${escapePrintHtml(company?.name ?? "-")}</div>
          ${company?.cuit || showMissing ? `<div class="company-meta">RUC ${escapePrintHtml(company?.cuit || "-")}</div>` : ""}
        </div>
      </div>

      <div class="order-block">
        ${qrDataUrl ? `<img src="${escapePrintHtml(qrDataUrl)}" alt="QR" class="order-qr">` : ""}
        <div>
          <div class="order-number">${escapePrintHtml(receipt.orderNumber)}</div>
          <div class="order-dates">
            <span>Creado: <b>${fmtShort(receipt.createdAt)}</b></span>
            ${orderHeader?.callbackAt ? `<span>Entrega: <b>${fmtShort(orderHeader.callbackAt)}</b></span>` : showMissing ? `<span>Entrega: <b>-</b></span>` : ""}
          </div>
          <div class="status-badge">${escapePrintHtml(statusInfo.label)}</div>
        </div>
      </div>

      ${barcodeDataUrl ? `<div class="barcode-wrap"><img src="${escapePrintHtml(barcodeDataUrl)}" alt="Código de barras"></div>` : ""}

      ${
        !isPaid
          ? `
      <div class="cod-banner">
        <div class="cod-label">Por cobrar contra entrega<br/>Pago: ${escapePrintHtml(paymentMethods)}</div>
        <div class="cod-amount">${Number.isFinite(pendingAmount) ? `S/ ${pendingAmount.toFixed(2)}` : "Pago por verificar"}</div>
      </div>`
          : `
      <div class="paid-banner">
        <span>✓ Pagado</span>
        <span>S/ ${receipt.totals.grandTotal.toFixed(2)}</span>
      </div>`
      }

      <div class="info-row">
        <div class="customer-info">
          <div><b>Cliente:</b> ${escapePrintHtml(receipt.customer.fullName)}</div>
          <div><b>Tel:</b> ${escapePrintHtml(receipt.customer.phoneNumber || "-")} · <b>DNI:</b> ${escapePrintHtml(receipt.customer.dni || "-")}</div>
          <div><b>Dir:</b> ${escapePrintHtml(destination.address || "-")}</div>
          ${receipt.delivery?.type === "AGENCY" && receipt.delivery.agency ? `<div><b>Agencia:</b> ${escapePrintHtml(receipt.delivery.agency)}</div>` : ""}
          ${receipt.customer.reference || showMissing ? `<div><b>Ref:</b> ${escapePrintHtml(receipt.customer.reference || "-")}</div>` : ""}
        </div>
        <div class="location-info">
          ${destination.district ? `<div class="district-pill">${escapePrintHtml(destination.district)}</div>` : ""}
          <div>${escapePrintHtml(destination.city || "-")}</div>
          <div>Prov. ${escapePrintHtml(destination.province || "-")}</div>
          <div>Canal: ${escapePrintHtml(receipt.salesChannel || "-")}</div>
        </div>
      </div>

      <div class="courier-row">
        <span><b>Courier:</b> ${escapePrintHtml(orderHeader?.courier || "-")}</span>
        <span>${escapePrintHtml(deliveryLabel)}</span>
      </div>

      <div class="picking-header">
        <div class="picking-title">Preparar / Picking</div>
        ${storeName || showMissing ? `<div class="picking-almacen">Almacén<br/><b>${escapePrintHtml(storeName || "-")}</b></div>` : ""}
      </div>

      ${receipt.items
        .map((item) => {
          const attrs = item.attributes
            ? Object.values(item.attributes).join(" / ")
            : "";
          return `
        <div class="pick-item">
          <div class="pick-checkbox"></div>
          <div class="pick-qty">
            <div class="num">${escapePrintHtml(item.quantity)}</div>
            <div class="unit">und</div>
          </div>
          <div class="pick-body">
            <div class="pick-name">${escapePrintHtml(item.productName)}</div>
            <div class="pick-meta">${attrs ? `${escapePrintHtml(attrs)} · ` : ""}${item.sku ? `SKU: ${escapePrintHtml(item.sku)}` : ""}</div>
            ${renderPrintableUnitCodesHtml(receipt, item)}
          </div>
          <div class="pick-price">S/ ${Number(item.subtotal).toFixed(2)}</div>
        </div>`;
        })
        .join("")}

      <div class="pick-summary">Total a preparar: ${receipt.items.length} ítem${receipt.items.length === 1 ? "" : "s"} · ${escapePrintHtml(totalUnidades)} unidad${totalUnidades === 1 ? "" : "es"}</div>

      ${renderReceiptCustomerNotesHtml(receipt.customerNotes)}

      <div class="totals">
        <div class="totals-line">
          Productos S/ ${receipt.totals.productsTotal.toFixed(2)} · IGV 18% S/ ${receipt.totals.taxTotal.toFixed(2)} · Envío S/ ${receipt.totals.shippingTotal.toFixed(2)} · Desc S/ ${receipt.totals.discountTotal.toFixed(2)}
        </div>
        <div class="total-main">
          <span class="label">Total</span>
          <span class="value">S/ ${receipt.totals.grandTotal.toFixed(2)}</span>
        </div>
        ${
          totalPaid > 0
            ? `<div class="advance-line"><span>Adelanto pagado</span><span>- S/ ${totalPaid.toFixed(2)}</span></div>`
            : ""
        }
      </div>

      ${
        showMissing ||
        receipt.externalTrackingNumber ||
        receipt.shippingCode ||
        receipt.shippingKey ||
        receipt.shippingOffice
          ? `
      <div class="tracking-section">
        <div class="tracking-grid">
          ${
            receipt.externalTrackingNumber
              ? `
          <div class="tracking-item">
            <span class="tracking-label">Tracking:</span>
            <span class="tracking-value">${escapePrintHtml(receipt.externalTrackingNumber)}</span>
          </div>`
              : ""
          }
          ${
            receipt.shippingOffice
              ? `
          <div class="tracking-item">
            <span class="tracking-label">Oficina:</span>
            <span class="tracking-value">${escapePrintHtml(receipt.shippingOffice)}</span>
          </div>`
              : ""
          }
          ${
            receipt.shippingCode || showMissing
              ? `
          <div class="tracking-item">
            <span class="tracking-label">Código:</span>
            <span class="tracking-value">${escapePrintHtml(receipt.shippingCode || "-")}</span>
          </div>`
              : ""
          }
          ${
            receipt.shippingKey
              ? `
          <div class="tracking-item">
            <span class="tracking-label">Clave:</span>
            <span class="tracking-value">${
              keyLocked
                ? '<span style="color:red; font-weight:bold;">CLAVE OCULTA (Pago Pendiente)</span>'
                : escapePrintHtml(receipt.shippingKey)
            }</span>
          </div>`
              : ""
          }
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

function openAndPrint(printWindow: Window, title: string, bodyHtml: string, isCurrent?: () => boolean, signal?: AbortSignal, fitPage = false): Promise<void> {
  if (signal?.aborted || (isCurrent && !isCurrent())) {
    printWindow.close();
    return Promise.resolve();
  }
  const printContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>${escapePrintHtml(title)}</title>
        <style>${LABEL_STYLES}</style>
      </head>
      <body>
        ${bodyHtml}
      </body>
      </html>
    `;

  printWindow.document.write(printContent);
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
  title: string,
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
    const bodyHtml = await build();
    signal?.removeEventListener("abort", cancelBuild);
    if (signal?.aborted) return;
    await openAndPrint(printWindow, title, bodyHtml, isCurrent, signal, fitPage);
  } catch (error) {
    printWindow.close();
    throw error;
  } finally {
    signal?.removeEventListener("abort", cancelBuild);
  }
}

/**
 * Arma y abre la etiqueta de despacho (10cm de ancho, alto automático) en una
 * ventana nueva lista para imprimir/guardar como PDF desde el diálogo del
 * navegador. Compartida entre el modal de pedido (Ventas/Operaciones/CC) y el
 * modal de éxito de registro de venta, para que ambos generen exactamente la
 * misma etiqueta en vez de mantener dos plantillas divergentes.
 */
export async function printOrderLabel(
  receipt: OrderReceipt,
  orderHeader: OrderHeader | null,
  company?: PrintLabelCompany | null,
  options?: PrintDocumentOptions,
): Promise<void> {
  await printBuiltLabelDocument(
    `Etiqueta - ${receipt.orderNumber}`,
    () => buildOrderLabelHtml(receipt, orderHeader, company),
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
  items: { receipt: OrderReceipt; orderHeader: OrderHeader | null }[],
  company?: PrintLabelCompany | null,
  isCurrent?: () => boolean,
  signal?: AbortSignal,
): Promise<void> {
  if (items.length === 0) return;
  await printBuiltLabelDocument(
    "Etiquetas de despacho",
    async () => (
      await Promise.all(
        items.map(({ receipt, orderHeader }, index) =>
          buildOrderLabelHtml(receipt, orderHeader, company, index < items.length - 1),
        ),
      )
    ).join(""),
    { isCurrent, signal },
  );
}

/**
 * «Imprimir etiquetas» de Detalles de Guía: la misma etiqueta, pero los datos se
 * cargan con la ventana ya abierta (si no, el navegador la bloquea) y los campos
 * sin dato salen con «-».
 */
export async function printGuideOrderLabels(
  load: () => Promise<{ receipt: OrderReceipt; orderHeader: OrderHeader | null }[]>,
  company?: PrintLabelCompany | null,
  options?: PrintDocumentOptions,
): Promise<void> {
  await printBuiltLabelDocument(
    "Etiquetas de pedidos",
    async () => {
      const items = await load();
      const labels = await Promise.all(
        items.map(({ receipt, orderHeader }, index) =>
          buildOrderLabelHtml(receipt, orderHeader, company, index < items.length - 1, true),
        ),
      );
      return labels.join("");
    },
    options,
    true,
  );
}

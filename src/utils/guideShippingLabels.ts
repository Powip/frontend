/**
 * FEAT-40 F0 — rótulo de despacho de una guía (uno por pedido, una página
 * por rótulo). Sale de `GuideDetailsModal.handlePrintShippingLabels`, que
 * sigue a cargo de la ventana, el QR, las barras y la impresión.
 */
import type { OrderDetail, ShippingGuide } from "@/components/modals/GuideDetailsModal";
import type { PrintLabelCompany } from "./printOrderLabel";
import { escapePrintHtml, renderPrintableUnitCodesHtml } from "./receiptUnitCodes";
import { formatLabelLocation, labelAgency, labelBrand, printableText } from "./orderLabelFormat";

export interface GuideLabelEntry {
  order: OrderDetail;
  qrDataUrl: string;
  barcodeDataUrl: string;
}

const GUIDE_LABEL_STYLES = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: Arial, sans-serif; padding: 20px; color: #000; font-weight: 600; }
  .label-page { display: flex; justify-content: center; margin-bottom: 20px; }
  .label-card {
    width: 380px;
    border: 3px solid #000;
    border-radius: 22px;
    padding: 20px;
    background: #fff;
  }
  .lc-row { border-top: 1.5px solid #000; padding-top: 12px; margin-top: 12px; }
  .lc-header { display: flex; align-items: flex-start; justify-content: space-between; }
  .lc-brand { display: flex; align-items: center; gap: 12px; }
  .lc-logo {
    width: 40px; height: 40px; border: 2px solid #000; border-radius: 10px;
    display: flex; align-items: center; justify-content: center;
    font-weight: 800; font-size: 16px; flex-shrink: 0; overflow: hidden;
  }
  .lc-logo img { width: 100%; height: 100%; object-fit: contain; }
  .lc-company-name { font-weight: 800; font-size: 15px; }
  .lc-company-meta { font-size: 10px; font-weight: 700; color: #222; margin-top: 3px; max-width: 240px; }
  .lc-remite { font-size: 10px; font-weight: 800; color: #333; letter-spacing: 0.04em; white-space: nowrap; }
  .lc-two-col { display: flex; }
  .lc-col { flex: 1; }
  .lc-col-border { border-left: 1.5px solid #000; padding-left: 16px; margin-left: 16px; }
  .lc-label { font-size: 10px; font-weight: 800; color: #333; text-transform: uppercase; letter-spacing: 0.04em; }
  .lc-value { font-size: 19px; font-weight: 800; margin-top: 2px; }
  .lc-sub { font-size: 11px; font-weight: 700; color: #222; margin-top: 2px; }
  .lc-dest-name { font-size: 25px; font-weight: 800; margin-top: 4px; }
  .lc-dest-fields { margin-top: 8px; }
  .lc-dest-fields > div { display: flex; }
  .lc-dest-fields > div > span:first-child { flex: 1; }
  .lc-dest-values { font-size: 15px; font-weight: 800; margin-top: 2px; }
  .lc-dest-location { font-size: 12px; font-weight: 700; margin-top: 8px; }
  .lc-dest-address { font-size: 12px; font-weight: 700; margin-top: 2px; }
  .lc-order { display: flex; align-items: center; gap: 16px; }
  .lc-qr { width: 92px; height: 92px; flex-shrink: 0; }
  .lc-order-info { flex: 1; min-width: 0; }
  .lc-order-number { font-size: 22px; font-weight: 800; letter-spacing: 0.02em; }
  .lc-guide { font-size: 12px; font-weight: 700; color: #222; margin-top: 2px; }
  .lc-items { font-size: 12px; font-weight: 800; margin-top: 2px; }
  .lc-barcode { border-top: 1.5px dashed #000; margin-top: 12px; padding-top: 10px; text-align: center; }
  .lc-barcode img { max-width: 100%; height: 58px; }
  .lc-footer { display: flex; justify-content: space-between; align-items: center; margin-top: 12px; padding-top: 10px; border-top: 1.5px solid #000; font-size: 10px; font-weight: 800; color: #222; }
  @media print {
    body { padding: 0; }
    .label-page { margin-bottom: 0; }
  }
`;

function buildGuideShippingLabelHtml(
  { order, qrDataUrl, barcodeDataUrl }: GuideLabelEntry,
  input: { guide: ShippingGuide | null; company?: PrintLabelCompany | null; zonaLabel: string; courierSubtitle: string },
  isLast: boolean,
): string {
  const { guide, company, zonaLabel, courierSubtitle } = input;
  // Remitente: la marca de la tienda de la guía (no la razón social con su
  // inicial suelta); la razón social con RUC solo si la tienda no aparece.
  const brand = labelBrand(company, guide?.storeId);
  const brandName = brand.name || "MI EMPRESA";
  const brandMeta = [brand.ruc ? `RUC ${brand.ruc}` : "", company?.billingAddress?.trim() ?? "", company?.phone?.trim() ?? ""]
    .filter(Boolean)
    .join(" · ");
  const courierName = guide?.courierName || "COURIER";
  // Agencia una sola vez: `shippingOffice` ya trae el nombre completo
  // («Shalom Nazca»), antes se le anteponía el courier («Shalom Shalom Nazca»).
  const agency = labelAgency(order.delivery, order.shippingOffice);
  const destination = order.delivery
    ? { district: order.delivery.district, province: order.delivery.province, department: order.delivery.department }
    : { district: order.customer.district, province: order.customer.province, department: order.customer.city };
  const location = formatLabelLocation(destination);
  const address = printableText(order.delivery?.address) || printableText(order.customer.address);
  // FEAT-40 auditoría #78: DNI y teléfono vacíos no se imprimen con «—»; sin ninguno, tampoco el bloque.
  const recipientFields = [
    { label: "DNI", value: printableText(order.customer.dni) },
    { label: "Teléfono", value: printableText(order.customer.phoneNumber) },
  ].filter((field) => field.value);
  const recipientFieldsHtml = recipientFields.length
    ? `<div class="lc-dest-fields">
            <div>${recipientFields
              .map((field, index) => `<span class="lc-label"${index > 0 ? ' style="margin-left:32px"' : ""}>${field.label}</span>`)
              .join("")}</div>
            <div class="lc-dest-values">${recipientFields.map((field) => `<span>${escapePrintHtml(field.value)}</span>`).join("")}</div>
          </div>`
    : "";
  const itemsCount = order.items?.length ?? 0;
  const unitDetails = (order.items ?? [])
    .filter((item) => item.trackingMode === "SERIAL" || item.trackingMode === "IMEI")
    .map((item) => `<div class="lc-row lc-unit-item"><b>${escapePrintHtml(item.productName)}</b>${renderPrintableUnitCodesHtml(order, item)}</div>`)
    .join("");

  return `
    <div class="label-page" style="${isLast ? "" : "page-break-after: always;"}">
      <div class="label-card">
        <div class="lc-header">
          <div class="lc-brand">
            <div class="lc-logo">${
              brand.logoUrl
                ? `<img src="${escapePrintHtml(brand.logoUrl)}" alt="Logo">`
                : escapePrintHtml(brand.initials)
            }</div>
            <div>
              <div class="lc-company-name">${escapePrintHtml(brandName)}</div>
              <div class="lc-company-meta">${escapePrintHtml(brandMeta)}</div>
            </div>
          </div>
          <div class="lc-remite">REMITE</div>
        </div>

        <div class="lc-row lc-two-col">
          <div class="lc-col">
            <div class="lc-label">Courier</div>
            <div class="lc-value">${escapePrintHtml(courierName)}</div>
            ${courierSubtitle ? `<div class="lc-sub">${escapePrintHtml(courierSubtitle)}</div>` : ""}
          </div>
          <div class="lc-col lc-col-border">
            <div class="lc-label">Zona</div>
            <div class="lc-value">${escapePrintHtml(zonaLabel)}</div>
            ${destination.district ? `<div class="lc-sub">${escapePrintHtml(destination.district)}</div>` : ""}
          </div>
        </div>

        <div class="lc-row">
          <div class="lc-label">Destinatario</div>
          <div class="lc-dest-name">${escapePrintHtml(order.customer.fullName)}</div>
          ${recipientFieldsHtml}
          ${location ? `<div class="lc-dest-location">${escapePrintHtml(location)}</div>` : ""}
          ${agency
            ? `<div class="lc-dest-address">Agencia: ${escapePrintHtml(agency)}</div>`
            : address ? `<div class="lc-dest-address">${escapePrintHtml(address)}</div>` : ""}
        </div>

        <div class="lc-row lc-order">
          ${qrDataUrl ? `<img src="${escapePrintHtml(qrDataUrl)}" alt="QR" class="lc-qr">` : ""}
          <div class="lc-order-info">
            <div class="lc-label">Pedido</div>
            <div class="lc-order-number">${escapePrintHtml(order.orderNumber)}</div>
            ${guide?.guideNumber ? `<div class="lc-guide">Guía ${escapePrintHtml(guide.guideNumber)}</div>` : ""}
            <div class="lc-items">${itemsCount} ítem${itemsCount === 1 ? "" : "s"}</div>
          </div>
        </div>

        ${unitDetails}

        ${barcodeDataUrl ? `<div class="lc-barcode"><img src="${escapePrintHtml(barcodeDataUrl)}" alt="Código de barras"></div>` : ""}

        <div class="lc-footer">
          <span>◆ Generado por POWIP</span>
          <span>powip.lat/seguimiento</span>
        </div>
      </div>
    </div>
  `;
}

/** Documento completo de rótulos de la guía, uno por página. */
export function buildGuideShippingLabelsDocument(input: {
  guide: ShippingGuide | null;
  entries: GuideLabelEntry[];
  company?: PrintLabelCompany | null;
  zonaLabel: string;
  courierSubtitle: string;
}): string {
  const labelsHtml = input.entries
    .map((entry, index) => buildGuideShippingLabelHtml(entry, input, index === input.entries.length - 1))
    .join("");
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Etiquetas de Envío — ${escapePrintHtml(input.guide?.guideNumber || "")}</title>
  <style>${GUIDE_LABEL_STYLES}</style>
</head>
<body>
  ${labelsHtml}
</body>
</html>`;
}

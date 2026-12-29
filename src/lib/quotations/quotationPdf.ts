import { PDFDocument, type PDFFont, type PDFPage, rgb, StandardFonts } from "pdf-lib";
import QRCode from "qrcode";
import type { PublicQuotation } from "@/types/quotations";

/** Morado del brandbook Powip (#4C2FB5). */
const BRAND = rgb(0x4c / 255, 0x2f / 255, 0xb5 / 255);
const MUTED = rgb(0.4, 0.4, 0.45);
const TEXT = rgb(0.1, 0.1, 0.12);
const GREEN = rgb(0.02, 0.47, 0.34);

const methodLabels: Record<string, string> = {
  YAPE_QR: "Yape",
  TRANSFERENCIA: "Transferencia",
  MERCADO_PAGO: "Mercado Pago",
  CONTRAENTREGA: "Contraentrega",
};

export const pdfMoney = (value: number) =>
  `S/ ${(Math.round((Number(value) || 0) * 100) / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

/** Las fuentes estándar de PDF solo codifican WinAnsi: se cambian los caracteres fuera de rango. */
export function pdfText(value: unknown): string {
  return String(value ?? "")
    .replace(/[−–—]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, "...")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF•]/g, "");
}

const dateText = (value?: string | null) =>
  value
    ? new Date(value).toLocaleString("es-PE", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "America/Lima",
      })
    : "-";

/** Montos que salen en el PDF: los mismos que ve el cliente en el link. */
export function quotationPdfAmounts(quote: PublicQuotation) {
  const discountTotal = (quote.discounts ?? []).reduce((sum, d) => sum + d.amount, 0);
  const subtotal =
    quote.subtotal ?? quote.lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const advance = quote.approvedDeposit ?? 0;
  const shipping = Number(quote.shippingTotal) > 0 ? Number(quote.shippingTotal) : 0;
  const grandTotal = quote.grandTotal ?? Math.round((quote.total + shipping) * 100) / 100;
  return {
    subtotal,
    discountTotal,
    total: quote.total,
    shipping,
    grandTotal,
    advance,
    balance: quote.pendingBalance ?? Math.max(0, grandTotal - advance),
  };
}

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const words = pdfText(text).split(" ");
  const rows: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) > width && current) {
      rows.push(current);
      current = word;
    } else current = next;
  }
  if (current) rows.push(current);
  return rows;
}

export async function buildQuotationPdf(quote: PublicQuotation, publicUrl: string) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Cotizacion ${quote.number}`);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const width = 595.28;
  const height = 841.89;
  const margin = 40;
  let page: PDFPage = pdf.addPage([width, height]);
  let y = height - margin;

  const ensure = (space: number) => {
    if (y - space < margin) {
      page = pdf.addPage([width, height]);
      y = height - margin;
    }
  };
  const write = (
    text: string,
    x: number,
    opts: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; right?: boolean } = {},
  ) => {
    const size = opts.size ?? 10;
    const font = opts.font ?? regular;
    const clean = pdfText(text);
    const drawX = opts.right ? x - font.widthOfTextAtSize(clean, size) : x;
    page.drawText(clean, { x: drawX, y, size, font, color: opts.color ?? TEXT });
  };
  const paragraph = (text: string, size = 9, color = MUTED) => {
    for (const row of wrap(text, regular, size, width - margin * 2)) {
      ensure(size + 4);
      write(row, margin, { size, color });
      y -= size + 4;
    }
  };
  const heading = (text: string) => {
    ensure(28);
    y -= 8;
    write(text, margin, { size: 11, font: bold, color: BRAND });
    y -= 16;
  };

  // Encabezado: emisor y número
  const issuer = quote.issuer;
  const issuerName = issuer?.businessName || quote.businessName || quote.storeName || "";
  page.drawRectangle({ x: 0, y: height - 6, width, height: 6, color: BRAND });
  write(issuerName || "Cotización", margin, { size: 15, font: bold });
  write("COTIZACIÓN", width - margin, { size: 15, font: bold, color: BRAND, right: true });
  y -= 16;
  if (issuer?.ruc) write(`RUC ${issuer.ruc}`, margin, { size: 9, color: MUTED });
  write(`N° ${quote.number}`, width - margin, { size: 11, font: bold, right: true });
  y -= 13;
  if (issuer?.address) {
    write(issuer.address.slice(0, 80), margin, { size: 9, color: MUTED });
    y -= 13;
  }
  write(`Emisión: ${dateText(quote.createdAt)}`, margin, { size: 9 });
  write(
    quote.customerConfirmed
      ? `Confirmada el ${dateText(quote.confirmedAt)}`
      : `Válida hasta: ${dateText(quote.expiresAt)}`,
    width - margin,
    { size: 9, right: true },
  );
  y -= 10;

  // Cliente y comprobante
  heading("Cliente");
  write(quote.customerName, margin, { size: 10, font: bold });
  y -= 13;
  if (quote.address?.address) {
    paragraph(
      [
        quote.address.address,
        quote.address.district,
        quote.address.province,
        quote.address.department,
      ]
        .filter(Boolean)
        .join(", "),
    );
  }
  if (quote.address?.documentNumber) paragraph(`DNI ${quote.address.documentNumber}`);
  paragraph(
    quote.receipt?.type === "FACTURA"
      ? `Comprobante: Factura · RUC ${quote.receipt.ruc} · ${quote.receipt.businessName}`
      : quote.receipt?.type === "BOLETA"
        ? "Comprobante: Boleta"
        : "Comprobante: por definir al confirmar",
  );

  // Productos
  heading("Productos");
  const cols = { qty: width - margin - 210, unit: width - margin - 90, total: width - margin };
  write("Producto", margin, { size: 8, font: bold, color: MUTED });
  write("Cant.", cols.qty, { size: 8, font: bold, color: MUTED, right: true });
  write("P. unit.", cols.unit, { size: 8, font: bold, color: MUTED, right: true });
  write("Importe", cols.total, { size: 8, font: bold, color: MUTED, right: true });
  y -= 6;
  page.drawLine({
    start: { x: margin, y },
    end: { x: width - margin, y },
    thickness: 0.5,
    color: MUTED,
  });
  y -= 13;
  for (const line of quote.lines) {
    const detail =
      line.kind === "COMBO"
        ? (line.components ?? [])
            .map((c) => `${c.quantity} x ${c.name}${c.variant ? ` (${c.variant})` : ""}`)
            .join(", ")
        : line.variant || "";
    const nameRows = wrap(line.name, bold, 9, cols.qty - margin - 40);
    const detailRows = detail ? wrap(detail, regular, 8, cols.qty - margin - 40) : [];
    ensure(12 * (nameRows.length + detailRows.length) + 6);
    write(String(line.quantity), cols.qty, { size: 9, right: true });
    write(pdfMoney(line.unitPrice), cols.unit, { size: 9, right: true });
    write(pdfMoney(line.unitPrice * line.quantity), cols.total, { size: 9, right: true });
    nameRows.forEach((row, index) => {
      write(row, margin, { size: 9, font: bold });
      if (index < nameRows.length - 1 || detailRows.length) y -= 11;
    });
    detailRows.forEach((row, index) => {
      write(row, margin, { size: 8, color: MUTED });
      if (index < detailRows.length - 1) y -= 10;
    });
    y -= 16;
  }

  // Totales
  const amounts = quotationPdfAmounts(quote);
  ensure(110);
  page.drawLine({
    start: { x: margin, y: y + 6 },
    end: { x: width - margin, y: y + 6 },
    thickness: 0.5,
    color: MUTED,
  });
  y -= 6;
  const totalRow = (
    label: string,
    value: string,
    opts: { bold?: boolean; color?: ReturnType<typeof rgb>; size?: number } = {},
  ) => {
    ensure(16);
    const font = opts.bold ? bold : regular;
    write(label, cols.unit - 10, { size: opts.size ?? 9, font, color: opts.color, right: true });
    write(value, cols.total, { size: opts.size ?? 9, font, color: opts.color, right: true });
    y -= (opts.size ?? 9) + 6;
  };
  if ((quote.discounts ?? []).length) {
    totalRow("Subtotal", pdfMoney(amounts.subtotal));
    for (const discount of quote.discounts ?? [])
      totalRow(discount.label, `- ${pdfMoney(discount.amount)}`, { color: GREEN });
  }
  // Flete / envío aparte: el total es lo que se paga (productos + flete).
  if (amounts.shipping > 0) {
    totalRow("Total productos", pdfMoney(amounts.total));
    totalRow("Flete / envío", pdfMoney(amounts.shipping));
  }
  totalRow("Total", pdfMoney(amounts.grandTotal), { bold: true, size: 12, color: BRAND });
  totalRow("Adelanto pagado", pdfMoney(amounts.advance));
  totalRow("Saldo", pdfMoney(amounts.balance), { bold: true });

  // Formas de pago
  const destinations = (quote.paymentDestinations ?? []).filter((d) => d.enabled !== false);
  heading("Formas de pago");
  if (!destinations.length) paragraph("Coordina la cuenta de pago con el vendedor.");
  for (const d of destinations) {
    const parts =
      d.method === "YAPE_QR"
        ? [`Yape: ${d.phone ?? ""}`, d.holder]
        : [
            `${d.bank ?? "Transferencia"}: ${d.accountNumber ?? ""}`,
            d.cci ? `CCI ${d.cci}` : "",
            d.holder,
          ];
    paragraph(`${d.label ? `${d.label} · ` : ""}${parts.filter(Boolean).join(" · ")}`, 9, TEXT);
  }
  const payments = quote.payments.filter((p) => p.status !== "RECHAZADO");
  if (payments.length) paragraph("Pagos registrados:", 9, TEXT);
  for (const p of payments)
    paragraph(
      `${methodLabels[p.method] ?? p.method}: ${pdfMoney(p.amount)} (${p.status === "APROBADO" ? "aprobado" : "por validar"})`,
    );

  // QR al link y condiciones
  const qrSize = 92;
  ensure(qrSize + 30);
  heading("Revisa y confirma tu cotización");
  const qrTop = y + 10;
  const qrPng = await QRCode.toBuffer(publicUrl, { margin: 1, width: 300 });
  const qr = await pdf.embedPng(qrPng);
  page.drawImage(qr, { x: margin, y: y - qrSize + 10, width: qrSize, height: qrSize });
  const textX = margin + qrSize + 14;
  const linkRows = wrap(publicUrl, regular, 8, width - textX - margin);
  write("Escanea el código o abre el link:", textX, { size: 9 });
  y -= 13;
  for (const row of linkRows) {
    write(row, textX, { size: 8, color: BRAND });
    y -= 11;
  }
  y = Math.min(y, qrTop - qrSize - 6);

  heading("Condiciones");
  const conditions = [
    "Precios en soles (PEN), con impuestos incluidos.",
    quote.paymentType === "ABONOS" && quote.customerConfirmed && quote.layaway?.dueAt
      ? `Apartado: completar el pago hasta ${dateText(quote.layaway.dueAt).replace(/\.$/, "")}.`
      : quote.customerConfirmed
        ? "Cotización confirmada por el cliente: ya no vence."
        : `Válida hasta ${dateText(quote.expiresAt).replace(/\.$/, "")}. Al confirmarla desde el link deja de vencer.`,
    "El stock se reserva al crear la venta. Los pagos reportados se validan antes de aplicarse.",
    quote.paymentType === "COMPLETO"
      ? "Forma de pago acordada: pago completo antes del despacho."
      : quote.paymentType === "ABONOS"
        ? "Forma de pago acordada: abonos hasta completar el total; el pedido se entrega pagado."
        : "Forma de pago acordada: adelanto y saldo según lo coordinado con el vendedor.",
  ];
  for (const row of conditions) paragraph(`• ${row}`);

  return pdf.save();
}

import type { AnticipoDetalle, ComprobanteDoc, EstadoCuentaDoc } from "@/services/anticiposService";
import { fecha, fechaHora, METODO_LABEL, money, reglaDesisteCorta } from "./anticiposFormat";

// PDF del comprobante/constancia de un abono y del estado de cuenta. Se arman en el navegador con jsPDF
// a partir del JSON de ms-ventas (GET .../comprobante y .../estado-cuenta).

const PRIMARY: [number, number, number] = [76, 47, 181];

export function tituloComprobante(doc: ComprobanteDoc) {
  if (!doc.comprobante) return "CONSTANCIA DE ABONO";
  return doc.comprobante.tipo === "FACTURA" ? "FACTURA ELECTRÓNICA" : "BOLETA DE VENTA ELECTRÓNICA";
}
export function codigoComprobante(doc: ComprobanteDoc) {
  return doc.comprobante?.codigo || doc.abono.constancia || "—";
}
function metodo(m: string) {
  return METODO_LABEL[m as keyof typeof METODO_LABEL] || m;
}

async function qrDataUrl(text: string) {
  const QRCode = (await import("qrcode")).default;
  return QRCode.toDataURL(text, { margin: 0, width: 220 });
}

export async function pdfComprobante(doc: ComprobanteDoc) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a5" });
  const W = pdf.internal.pageSize.getWidth();
  let y = 14;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(12);
  pdf.text(doc.emisor.razon_social || doc.tienda || "", 10, y);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  y += 5;
  if (doc.emisor.ruc) pdf.text(`RUC ${doc.emisor.ruc}`, 10, y);
  y += 4;
  if (doc.emisor.direccion) pdf.text(doc.emisor.direccion, 10, y);
  y += 4;
  if (doc.tienda) pdf.text(`Tienda: ${doc.tienda}`, 10, y);

  // Caja del tipo de comprobante
  pdf.setDrawColor(...PRIMARY);
  pdf.roundedRect(W - 62, 9, 52, 22, 2, 2);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  pdf.setTextColor(...PRIMARY);
  pdf.text(pdf.splitTextToSize(tituloComprobante(doc), 46), W - 36, 15, { align: "center" });
  pdf.setTextColor(0, 0, 0);
  pdf.setFontSize(10);
  pdf.text(codigoComprobante(doc), W - 36, 25, { align: "center" });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(6.5);
  pdf.text("Anticipo · Tipo de operación: venta interna", W - 36, 29, { align: "center" });

  y = 38;
  pdf.setFontSize(8.5);
  const fila = (k: string, v: string) => {
    pdf.setFont("helvetica", "bold");
    pdf.text(k, 10, y);
    pdf.setFont("helvetica", "normal");
    pdf.text(v, 42, y);
    y += 5;
  };
  fila("Cliente", doc.cliente.nombre);
  fila(doc.cliente.tipo_comprobante === "FACTURA" ? "RUC" : "DNI", doc.cliente.doc || "—");
  fila("Fecha de emisión", fechaHora(doc.abono.fecha));
  fila("Anticipo", doc.anticipo.codigo);
  fila("Atendido por", doc.atendido_por || "—");

  y += 2;
  pdf.setFillColor(245, 243, 255);
  pdf.rect(10, y - 4, W - 20, 6, "F");
  pdf.setFont("helvetica", "bold");
  pdf.text("Descripción", 12, y);
  pdf.text("Importe", W - 12, y, { align: "right" });
  y += 6;
  pdf.setFont("helvetica", "normal");
  const desc =
    doc.comprobante?.descripcion ||
    (doc.anticipo.tipo === "LIBRE"
      ? `Anticipo N° ${doc.abono.numero ?? "—"} a cuenta de compra futura`
      : `Anticipo N° ${doc.abono.numero ?? "—"} para: ${doc.anticipo.producto}`);
  const lines = pdf.splitTextToSize(desc, W - 60);
  pdf.text(lines, 12, y);
  pdf.text(money(doc.abono.monto), W - 12, y, { align: "right" });
  y += lines.length * 4 + 1;
  pdf.setFontSize(7.5);
  pdf.setTextColor(110, 110, 110);
  pdf.text(
    `${metodo(doc.abono.metodo)}${doc.abono.n_operacion ? ` · Op. ${doc.abono.n_operacion}` : ""}`,
    12,
    y,
  );
  pdf.setTextColor(0, 0, 0);
  y += 7;
  pdf.setFontSize(8.5);
  const tot = (k: string, v: string, bold = false) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.text(k, W - 60, y);
    pdf.text(v, W - 12, y, { align: "right" });
    y += 5;
  };
  if (doc.comprobante) {
    tot("Op. gravada", money(doc.comprobante.valor_venta));
    tot("IGV 18%", money(doc.comprobante.igv));
    tot("Total", money(doc.comprobante.total), true);
  } else tot("Monto abonado", money(doc.abono.monto), true);

  // Avance
  y += 3;
  pdf.setDrawColor(220, 220, 230);
  pdf.roundedRect(10, y, W - 50, 24, 2, 2);
  const pct =
    doc.avance.meta > 0
      ? Math.min(100, Math.round((doc.avance.abonado / doc.avance.meta) * 100))
      : 0;
  pdf.setFont("helvetica", "bold");
  pdf.text(`Tu avance · ${pct}%`, 13, y + 6);
  pdf.setFillColor(230, 230, 240);
  pdf.rect(13, y + 8, W - 56, 2, "F");
  pdf.setFillColor(...PRIMARY);
  pdf.rect(13, y + 8, ((W - 56) * pct) / 100, 2, "F");
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7.5);
  pdf.text(`Total abonado ${money(doc.avance.abonado)}`, 13, y + 15);
  pdf.text(`Meta ${money(doc.avance.meta)}`, 13, y + 19);
  pdf.text(`Saldo ${money(doc.avance.saldo)}`, 55, y + 15);
  try {
    pdf.addImage(await qrDataUrl(doc.link), "PNG", W - 36, y, 24, 24);
  } catch {
    /* sin QR si falla la librería */
  }
  y += 29;
  pdf.setFontSize(6.5);
  pdf.setTextColor(110, 110, 110);
  pdf.text(pdf.splitTextToSize(doc.link, W - 20), 10, y);
  y += 5;
  const legal = doc.comprobante
    ? `Representación impresa del comprobante electrónico de anticipo. Estado SUNAT: ${doc.comprobante.sunat_estado}. Al convertir en venta, el comprobante final descuenta este anticipo.`
    : "Constancia de abono (documento no tributario). El comprobante electrónico se emite al convertir en venta.";
  pdf.text(pdf.splitTextToSize(legal, W - 20), 10, y);
  pdf.save(`${codigoComprobante(doc)}.pdf`);
}

export async function pdfEstadoCuenta(edo: EstadoCuentaDoc) {
  const { jsPDF } = await import("jspdf");
  const a: AnticipoDetalle = edo.anticipo;
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const W = pdf.internal.pageSize.getWidth();
  let y = 16;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(15);
  pdf.setTextColor(...PRIMARY);
  pdf.text("Estado de cuenta", 14, y);
  pdf.setTextColor(0, 0, 0);
  pdf.setFontSize(9);
  pdf.setFont("helvetica", "normal");
  y += 6;
  pdf.text(
    `${edo.emisor.razon_social || a.tienda?.nombre || ""}${edo.emisor.ruc ? ` · RUC ${edo.emisor.ruc}` : ""}`,
    14,
    y,
  );
  pdf.text(`${a.codigo} · ${fecha(edo.generado_en, true)}`, W - 14, y, { align: "right" });
  y += 9;
  pdf.setFont("helvetica", "bold");
  pdf.text("Cliente", 14, y);
  pdf.text("Plan", W / 2, y);
  pdf.setFont("helvetica", "normal");
  y += 5;
  pdf.text(`${a.cliente.nombre} · ${a.cliente.telefono}`, 14, y);
  pdf.text(pdf.splitTextToSize(a.plan_texto, W / 2 - 14), W / 2, y);
  y += 10;
  pdf.setFillColor(245, 243, 255);
  pdf.rect(14, y - 4.5, W - 28, 7, "F");
  pdf.setFont("helvetica", "bold");
  const cols = [16, 30, 70, 110, W - 16];
  ["N°", "Fecha", "Método", "Comprobante"].forEach((t, i) => {
    pdf.text(t, cols[i], y);
  });
  pdf.text("Monto", cols[4], y, { align: "right" });
  pdf.setFont("helvetica", "normal");
  y += 7;
  const aprobados = a.abonos.filter((x) => x.estado === "APROBADO");
  for (const ab of aprobados) {
    if (y > 270) {
      pdf.addPage();
      y = 20;
    }
    pdf.text(String(ab.numero_mostrado ?? "—"), cols[0], y);
    pdf.text(fecha(ab.aprobado_en || ab.created_at, true), cols[1], y);
    pdf.text(metodo(ab.metodo), cols[2], y);
    pdf.text(ab.comprobante?.codigo || ab.constancia_codigo || "—", cols[3], y);
    pdf.text(money(ab.monto), cols[4], y, { align: "right" });
    y += 6;
  }
  if (!aprobados.length) {
    pdf.text("Todavía no hay abonos aprobados.", 16, y);
    y += 6;
  }
  y += 4;
  const tot = (k: string, v: string, bold = false) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.text(k, W - 70, y);
    pdf.text(v, W - 16, y, { align: "right" });
    y += 6;
  };
  tot("Meta", money(a.avance.meta));
  tot("Total abonado", money(a.avance.abonado), true);
  tot("Saldo", money(a.avance.saldo), true);
  y += 4;
  pdf.setFontSize(8);
  pdf.setTextColor(110, 110, 110);
  pdf.text(`Fecha límite: ${fecha(a.fecha_limite, true)} · ${reglaDesisteCorta(a.reglas)}.`, 14, y);
  y += 5;
  pdf.text(pdf.splitTextToSize(`Detalle y comprobantes: ${a.link}`, W - 28), 14, y);
  pdf.save(`Estado-de-cuenta-${a.codigo}.pdf`);
}

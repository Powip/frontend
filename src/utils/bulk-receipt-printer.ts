import {
  buildOrderLabelDocument,
  type LabelOrderContext,
  type LabelReceipt,
  type PrintLabelCompany,
} from "./printOrderLabel";

/**
 * Receipt del lote: el mismo `/order-header/:id/receipt` que usan los modales
 * (ver `OrderReceipt` en `printOrderLabel.ts`), con items, pagos y totales
 * opcionales — un pedido puede llegar con el receipt incompleto y eso no debe
 * tumbar la impresión de todo el lote. `labelContext` lo pone quien imprime
 * (tienda, courier, estado y entrega del pedido en la lista).
 */
export type ReceiptData = LabelReceipt & { labelContext?: LabelOrderContext | null };

/** Datos de empresa para el header de cada etiqueta — mismo shape que `auth.company`. */
export type PrintCompany = PrintLabelCompany;

/**
 * Abre la ventana de impresión con un placeholder mientras se arman las
 * etiquetas. Hay que llamarla de forma SÍNCRONA, apenas arranca el handler
 * del click y antes de cualquier `await` (fetch de recibos, generación de
 * QR/código de barras, etc.) — los navegadores solo confían en
 * `window.open()` como originado por el usuario si no hubo awaits de por
 * medio. Si se abre más tarde, el popup queda bloqueado en silencio y recién
 * se nota como un error genérico al final de todo el flujo.
 */
export function openPrintWindow(): Window | null {
  const printWindow = window.open("", "_blank", "width=420,height=750");
  printWindow?.document.write(
    `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Etiquetas</title></head>` +
      `<body style="font-family:Arial,sans-serif;padding:24px;color:#666;">Generando etiquetas…</body></html>`,
  );
  return printWindow;
}
export async function buildReceiptsDocument(
  receipts: ReceiptData[],
  company: PrintCompany | null | undefined,
): Promise<string> {
  if (receipts.length === 0) {
    throw new Error("No receipts to print");
  }
  // FEAT-40 F0: la misma etiqueta que la impresión individual (antes B tenía
  // su propio HTML, con otro encabezado y estados con relleno de color).
  return buildOrderLabelDocument(
    receipts.map(({ labelContext, ...receipt }) => ({ receipt, context: labelContext })),
    company,
    "Impresión de Etiquetas",
  );
}
/**
 * Prints multiple receipts using the label format (logo, QR de rastreo,
 * código de barras, banner de cobro/pago, checklist de picking) — mismo
 * diseño que el botón "Imprimir" de un solo pedido (CustomerServiceModal),
 * uno por página. Escribe el contenido final en la ventana ya abierta
 * (ver `openPrintWindow`) y dispara el diálogo de impresión.
 *
 * @param receipts - Array of receipt data to print
 * @param company - Datos de la empresa (auth.company) para el header — opcional.
 * @param printWindow - Ventana obtenida con `openPrintWindow()` antes de esperar nada.
 * @returns Promise that resolves when print dialog is triggered, or rejects on error
 */
export async function printReceipts(
  receipts: ReceiptData[],
  company: PrintCompany | null | undefined,
  printWindow: Window | null,
  isCurrent: () => boolean = () => true,
): Promise<void> {
  if (receipts.length === 0) {
    throw new Error("No receipts to print");
  }
  if (!printWindow) {
    throw new Error(
      "No se pudo abrir la ventana de impresión. Verifica que los popups no estén bloqueados.",
    );
  }

  const printContent = await buildReceiptsDocument(receipts, company);
  if (!isCurrent()) {
    printWindow.close();
    throw new Error("La sesión cambió. Vuelve a seleccionar los recibos para imprimir.");
  }

  // Reemplaza el placeholder de openPrintWindow() por el contenido final.
  printWindow.document.open();
  printWindow.document.write(printContent);
  printWindow.document.close();

  // Wait for content to load then print
  return new Promise((resolve, reject) => {
    printWindow.onload = () => {
      if (!isCurrent()) {
        printWindow.close();
        reject(new Error("La sesión cambió. Vuelve a seleccionar los recibos para imprimir."));
        return;
      }
      printWindow.focus();
      printWindow.print();
      printWindow.close();
      resolve();
    };
  });
}

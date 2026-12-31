import { SUNAT_DOCUMENT_TYPES } from "../enums/sunat-document.enums";
import type { SunatDocument } from "../models/sunat-document.model";
import { countsAsIssued } from "./counts-as-issued";
import { findActiveTaxDocument, findCancelledTaxDocuments } from "./find-active-tax-document";
import { findOpenPrepayments } from "./prepayments";

export interface OrderCreditStatus {
  /** Factura o boleta que todavía necesita la nota (o un anticipo sin comprobante final). */
  comprobante: SunatDocument | null;
  /** Nota de crédito ya emitida, si la hay. */
  nota: SunatDocument | null;
}

export const fullNumber = (document: Pick<SunatDocument, "series" | "correlative">) =>
  `${document.series}-${document.correlative}`;

/** Lo que tiene un pedido anulado: su comprobante y la nota de crédito que lo corrige. */
export function orderCreditStatus(
  documents: readonly SunatDocument[],
  orderId: string,
): OrderCreditStatus {
  const own = documents.filter((document) => document.orderId === orderId);
  const comprobante = findActiveTaxDocument(own) ?? findOpenPrepayments(own)[0] ?? null;
  const corregidos = new Set(
    [comprobante, ...findCancelledTaxDocuments(own)].flatMap((d) => (d ? [d.id] : [])),
  );
  const notas = own.filter(
    (document) =>
      document.taxDocumentType === SUNAT_DOCUMENT_TYPES.CREDIT_NOTE && countsAsIssued(document),
  );
  const nota =
    notas.find((n) => n.referenceDocumentId && corregidos.has(n.referenceDocumentId)) ??
    // Un anticipo con su nota ya no figura como abierto.
    (comprobante ? null : (notas[0] ?? null));
  return { comprobante, nota };
}

/**
 * Cuánto acreditar cuando el pedido se anuló y una parte de lo pagado se quedó en el negocio:
 * todo el comprobante menos esa parte. `total: true` = la nota cancela el comprobante completo.
 */
export function suggestedCredit(grandTotal: number, balance: number, queda: number) {
  const monto = Math.min(balance, Math.max(0, Math.round((grandTotal - queda) * 100) / 100));
  return { total: queda < 0.01 && Math.abs(balance - grandTotal) < 0.01, monto };
}

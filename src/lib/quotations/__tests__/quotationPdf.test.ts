/** @jest-environment node */
import { inflateSync } from "node:zlib";
import type { PublicQuotation } from "@/types/quotations";
import { buildQuotationPdf, pdfText, quotationPdfAmounts } from "../quotationPdf";

const quote = {
  number: "COT-0099",
  customerName: "María Quispe",
  status: "PREVENTA",
  paymentType: "ADELANTO",
  expiresAt: "2026-12-01T12:00:00.000Z",
  createdAt: "2026-11-27T12:00:00.000Z",
  lines: [{ id: "a", name: "Jean Slim", variant: "Azul / 28", quantity: 2, unitPrice: 99 }],
  payments: [
    { id: "p1", amount: 50, method: "YAPE_QR", status: "APROBADO", createdAt: "" },
    { id: "p2", amount: 20, method: "TRANSFERENCIA", status: "POR_VALIDAR", createdAt: "" },
  ],
  discounts: [{ promoId: "pack-2", label: "Pack 2 Jean Slim (1 × 2)", amount: 39, lineIds: ["a"] }],
  subtotal: 198,
  total: 159,
  approvedDeposit: 50,
  pendingBalance: 109,
  customerConfirmed: false,
  issuer: { businessName: "Tienda Demo SAC", ruc: "20123456789", address: "Av. Siempre Viva 123" },
  receipt: { type: "FACTURA", ruc: "20999999999", businessName: "Cliente SAC" },
} as unknown as PublicQuotation;

/** Texto visible del PDF: descomprime cada stream y decodifica los textos en hex de pdf-lib. */
function pdfVisibleText(bytes: Uint8Array) {
  const raw = Buffer.from(bytes).toString("latin1");
  const parts: string[] = [];
  const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  for (let match = re.exec(raw); match; match = re.exec(raw)) {
    let body: string;
    try {
      body = inflateSync(Buffer.from(match[1], "latin1")).toString("latin1");
    } catch {
      body = match[1];
    }
    for (const hex of body.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g))
      parts.push(Buffer.from(hex[1], "hex").toString("latin1"));
    for (const lit of body.matchAll(/\(([^)]*)\)\s*Tj/g)) parts.push(lit[1]);
  }
  return parts.join("\n");
}

describe("PDF de la cotización", () => {
  it("uses the same amounts as the public link", () => {
    expect(quotationPdfAmounts(quote)).toEqual({
      subtotal: 198,
      discountTotal: 39,
      total: 159,
      shipping: 0,
      grandTotal: 159,
      advance: 50,
      balance: 109,
    });
  });

  it("con flete, el total del documento es productos + flete (lo que paga el cliente)", async () => {
    const withShipping = { ...quote, shippingTotal: 25, grandTotal: 184, pendingBalance: 134 } as PublicQuotation;
    expect(quotationPdfAmounts(withShipping)).toMatchObject({ total: 159, shipping: 25, grandTotal: 184, balance: 134 });
    // Backends anteriores no mandan grandTotal: se calcula.
    expect(quotationPdfAmounts({ ...withShipping, grandTotal: undefined, pendingBalance: undefined } as unknown as PublicQuotation))
      .toMatchObject({ grandTotal: 184, balance: 134 });
    const text = pdfVisibleText(await buildQuotationPdf(withShipping, "https://powip.lat/c/token"));
    expect(text).toContain("Total productos");
    expect(text).toContain("Flete / env");
    expect(text).toMatch(/S\/\s*184\.00/);
  });

  it("sin flete no agrega filas de flete", async () => {
    const text = pdfVisibleText(await buildQuotationPdf(quote, "https://powip.lat/c/token"));
    expect(text).not.toContain("Flete");
    expect(text).not.toContain("Total productos");
  });

  it("only writes characters the standard fonts can encode", () => {
    expect(pdfText("Pack 2 × 1 − “oferta”…\n")).toBe('Pack 2 × 1 - "oferta"... ');
  });

  it("prints issuer, client, the line price, discount, totals and conditions", async () => {
    const bytes = await buildQuotationPdf(quote, "http://localhost:3001/c/token-demo");
    expect(Buffer.from(bytes).subarray(0, 5).toString()).toBe("%PDF-");
    const text = pdfVisibleText(bytes);
    for (const expected of [
      "Tienda Demo SAC",
      "RUC 20123456789",
      "N° COT-0099",
      "María Quispe",
      "Factura · RUC 20999999999 · Cliente SAC",
      "S/ 99.00", // precio por línea, igual que en el detalle y el link
      "S/ 198.00",
      "- S/ 39.00",
      "S/ 159.00",
      "S/ 50.00",
      "S/ 109.00",
      "Yape: S/ 50.00 (aprobado)",
      "Transferencia: S/ 20.00 (por validar)",
      "Condiciones",
      "http://localhost:3001/c/token-demo",
    ])
      expect(text).toContain(expected);
  });
});

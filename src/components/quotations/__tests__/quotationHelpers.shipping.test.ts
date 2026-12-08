import { quotationGrandTotal, quotationShipping, quotationWhatsAppMessage } from "../quotationHelpers";

describe("quotationHelpers › flete / envío", () => {
  it("lee el flete (0 si falta o no es válido) y calcula el total a pagar", () => {
    expect(quotationShipping({})).toBe(0);
    expect(quotationShipping({ shippingTotal: 12.5 })).toBe(12.5);
    expect(quotationShipping({ shippingTotal: -3 })).toBe(0);
    expect(quotationGrandTotal({ total: 100 })).toBe(100);
    expect(quotationGrandTotal({ total: 100.1, shippingTotal: 0.2 })).toBe(100.3);
    expect(quotationGrandTotal({ total: 100, shippingTotal: 10, grandTotal: 110 })).toBe(110);
  });

  it("el mensaje de WhatsApp muestra el total a pagar y aclara el flete", () => {
    const base = { customerName: "Ana Pérez", number: "COT-7", publicUrl: "https://powip.lat/c/t", total: 100 };
    expect(quotationWhatsAppMessage(base)).toContain("Total: S/");
    expect(quotationWhatsAppMessage(base)).not.toContain("flete");
    const message = quotationWhatsAppMessage({ ...base, shippingTotal: 15, grandTotal: 115 });
    expect(message).toMatch(/Total: S\/\s?115\.00 \(incluye flete S\/\s?15\.00\)/);
  });
});

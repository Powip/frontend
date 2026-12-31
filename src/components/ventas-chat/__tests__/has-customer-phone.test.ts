import { hasCustomerPhone } from "../format";

describe("hasCustomerPhone (aviso de número oculto en la cabecera)", () => {
  it("WhatsApp con número: sí; con nombre de usuario (BSUID) o vacío: no", () => {
    expect(hasCustomerPhone({ channel: "whatsapp", contactPhone: "51900330245" })).toBe(true);
    expect(hasCustomerPhone({ channel: "whatsapp", contactPhone: "PE.ENT.abc123" })).toBe(false);
    expect(hasCustomerPhone({ channel: "whatsapp", contactPhone: "  " })).toBe(false);
  });

  it("Messenger, Instagram y TikTok: solo si el equipo guardó el teléfono", () => {
    for (const channel of ["messenger", "instagram", "tiktok"] as const) {
      expect(hasCustomerPhone({ channel, contactPhone: "psid-123", customerPhone: null })).toBe(false);
      expect(hasCustomerPhone({ channel, contactPhone: "psid-123", customerPhone: "51911222333" })).toBe(true);
    }
  });
});

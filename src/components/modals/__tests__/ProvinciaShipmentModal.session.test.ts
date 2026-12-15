import { readFileSync } from "fs";
import { join } from "path";

/**
 * ms-courier cierra /shipping-guides/* a quien no traiga sesión de la empresa de la guía.
 * Este modal guarda datos de envío y sube el comprobante: debe usar el cliente con Authorization.
 */
describe("ProvinciaShipmentModal — llamadas a ms-courier con sesión", () => {
  const source = readFileSync(join(__dirname, "..", "ProvinciaShipmentModal.tsx"), "utf8");

  it("usa axiosAuth y no axios pelado", () => {
    expect(source).toMatch(/import axios from "@\/lib\/axiosAuth";/);
    expect(source).not.toMatch(/import axios from "axios";/);
  });

  it("sigue llamando PATCH /shipping-guides/:id y /upload-proof", () => {
    expect(source).toContain("/shipping-guides/${guide.id}`");
    expect(source).toContain("/shipping-guides/${guide.id}/upload-proof`");
  });
});

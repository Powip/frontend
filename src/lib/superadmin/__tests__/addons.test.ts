/**
 * Tests: lo que queda de los add-ons en el navegador (FEAT-37 T4-2, T5-1) — texto de cada estado, códigos, última
 * oferta y datos para «Ofrecer». El estado, el uso y el ingreso de cada add-on se calculan en ms-subscription.
 */
import { CANAL_OFERTA, datosParaOfrecer, mismoCodigo, textoEstado, ultimaOferta } from "../addons";
import type { AdminOffer } from "../types";

describe("textoEstado", () => {
  it("cada estado tiene su texto y su tono", () => {
    expect(textoEstado("CONTRATADO")).toEqual({ texto: "Contratado", tono: "ok" });
    expect(textoEstado("SIN_COBRAR")).toEqual({ texto: "Sin cobrar", tono: "warn" });
    expect(textoEstado("NO_TIENE")).toEqual({ texto: "No tiene", tono: "neutro" });
    expect(textoEstado("PROXIMAMENTE")).toEqual({ texto: "Próximamente", tono: "info" });
  });
});

describe("mismoCodigo", () => {
  it("los códigos se comparan sin mayúsculas y sin código no hay coincidencia", () => {
    expect(mismoCodigo("Courier", "courier")).toBe(true);
    expect(mismoCodigo(null, "courier")).toBe(false);
    expect(mismoCodigo("courier", undefined)).toBe(false);
    expect(mismoCodigo(null, null)).toBe(false);
  });
});

describe("ultimaOferta", () => {
  const oferta = (over: Partial<AdminOffer> = {}): AdminOffer => ({
    id: "o1",
    userId: "u1",
    companyId: "c1",
    addOnCode: "courier",
    channel: "WHATSAPP",
    discount: "NONE",
    message: "Hola",
    responsible: null,
    createdAt: "2026-12-01T15:00:00Z",
    createdBy: "admin1",
    ...over,
  });

  it("devuelve la más reciente de ese dueño y ese add-on, sin distinguir mayúsculas", () => {
    const ofertas = [
      oferta({ id: "vieja" }),
      oferta({ id: "nueva", addOnCode: "COURIER", createdAt: "2026-12-06T15:00:00Z" }),
      oferta({ id: "ajena", userId: "u2", createdAt: "2026-12-09T15:00:00Z" }),
      oferta({ id: "otro", addOnCode: "sunat", createdAt: "2026-12-09T15:00:00Z" }),
    ];
    expect(ultimaOferta(ofertas, "u1", "courier")?.id).toBe("nueva");
    expect(ultimaOferta(ofertas, "u1", "marketplace")).toBeNull();
  });

  it("sin ofertas, dueño o código no hay nada", () => {
    expect(ultimaOferta(undefined, "u1", "courier")).toBeNull();
    expect(ultimaOferta([oferta()], null, "courier")).toBeNull();
    expect(ultimaOferta([oferta()], "u1", null)).toBeNull();
  });
});

describe("datosParaOfrecer y CANAL_OFERTA", () => {
  const fila = (over: Partial<Parameters<typeof datosParaOfrecer>[0]> = {}): Parameters<typeof datosParaOfrecer>[0] => ({
    companyId: "c1",
    name: "Empresa c1",
    ownerId: "u1",
    owner: { email: "dueno@ejemplo.test", phoneNumber: "+51 999 888 777" },
    ...over,
  });

  it("la oferta es para el dueño: su teléfono y su correo, no los de la empresa", () => {
    expect(datosParaOfrecer(fila())).toEqual({
      empresa: "Empresa c1",
      companyId: "c1",
      userId: "u1",
      telefono: "+51 999 888 777",
      email: "dueno@ejemplo.test",
    });
  });

  it("sin dueño no hay a quién ofrecerle, y sin contacto va null", () => {
    expect(datosParaOfrecer(fila({ ownerId: null }))).toBeNull();
    expect(datosParaOfrecer(fila({ owner: null }))).toMatchObject({ telefono: null, email: null });
  });

  it("nombra los tres canales", () => {
    expect(CANAL_OFERTA).toEqual({ WHATSAPP: "WhatsApp", EMAIL: "Email", CALL: "Llamada" });
  });
});

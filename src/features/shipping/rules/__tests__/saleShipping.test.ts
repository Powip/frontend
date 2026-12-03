import type { ShippingQuote } from "../../types";
import { agencyNameOf, chargedFromQuote, courierQuoteSuffix, isShippingQuote, saleRegion } from "../saleShipping";

const quote = (patch: Partial<ShippingQuote> = {}): ShippingQuote => ({
  status: "OK",
  charged: 10,
  rule: { kind: "MODO", label: "Lima S/ 10.00", scope: "STORE" },
  region: "LIMA",
  zoneId: null,
  couriers: [
    { courierId: "a", name: "A", integration: null, deliveryMode: null, status: "OK", noShipping: false, label: "S/ 8.00" },
    { courierId: "b", name: "B", integration: null, deliveryMode: null, status: "NO_ATIENDE", noShipping: false, label: "No atiende" },
    { courierId: "c", name: "C", integration: null, deliveryMode: null, status: "SIN_TARIFA", noShipping: false, label: "Sin tarifa" },
    { courierId: "d", name: "D", integration: null, deliveryMode: null, status: "OK", noShipping: true, label: "S/ 8.00" },
  ],
  ...patch,
});

/** FEAT-39 T3b — ayudas de Registrar venta para el envío cobrado. */
describe("saleShipping", () => {
  it("región de la venta: Lima Metropolitana y Callao son Lima; Huaral y el resto, provincia", () => {
    expect(saleRegion("Lima", "Lima")).toBe("LIMA");
    expect(saleRegion("Callao", "Prov. Const. del Callao")).toBe("LIMA");
    expect(saleRegion("Lima", "Huaral")).toBe("PROVINCIA");
    expect(saleRegion("Cusco", "Cusco")).toBe("PROVINCIA");
    // Cliente viejo sin provincia: por el departamento, como antes.
    expect(saleRegion("Lima", "")).toBe("LIMA");
    expect(saleRegion("Callao", null)).toBe("LIMA");
    expect(saleRegion("Piura", "")).toBe("PROVINCIA");
  });

  it("solo acepta una cotización con la forma esperada", () => {
    expect(isShippingQuote(quote())).toBe(true);
    expect(isShippingQuote({ ok: true })).toBe(false);
    expect(isShippingQuote(null)).toBe(false);
    expect(isShippingQuote("<html>")).toBe(false);
  });

  it("el campo se llena solo con un monto OK; «por coordinar» y «no envío» lo dejan al vendedor", () => {
    expect(chargedFromQuote(quote())).toBe(10);
    expect(chargedFromQuote(quote({ charged: 0 }))).toBe(0);
    expect(chargedFromQuote(quote({ status: "POR_COORDINAR", charged: null }))).toBeNull();
    expect(chargedFromQuote(quote({ status: "NO_ENVIO", charged: null }))).toBeNull();
  });

  it("texto al lado del courier", () => {
    const q = quote();
    expect(courierQuoteSuffix(q, "a")).toBe("");
    expect(courierQuoteSuffix(q, "b")).toBe(" — no atiende este destino");
    expect(courierQuoteSuffix(q, "c")).toBe(" — sin tarifa");
    expect(courierQuoteSuffix(q, "d")).toBe(" — no envío a este destino");
    expect(courierQuoteSuffix(q, "otro")).toBe("");
    expect(courierQuoteSuffix(null, "a")).toBe("");
  });

  it("nombre de la agencia sin el prefijo de Shalom", () => {
    expect(agencyNameOf("Shalom — Trujillo Centro")).toBe("Trujillo Centro");
    expect(agencyNameOf("Agencia Olva Lince")).toBe("Agencia Olva Lince");
    expect(agencyNameOf("  ")).toBeNull();
  });
});

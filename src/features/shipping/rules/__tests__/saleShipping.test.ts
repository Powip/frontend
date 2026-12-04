import type { ShippingQuote } from "../../types";
import { DeliveryType } from "@/enum/Order.enum";
import {
  agencyNameOf,
  chargedFromQuote,
  courierQuoteSuffix,
  deliveryOptionsOf,
  fallbackDeliveryMode,
  fallbackSaleCouriers,
  isSaleCouriersResponse,
  isShalomCourier,
  isShippingQuote,
  saleCourierSuffix,
  salePlaceKey,
  saleRegion,
  saleZoneOf,
  shippingNeedsAmount,
} from "../saleShipping";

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

/** FEAT-39 T6 (6.1, 6.2, 6.5, 6.6) — couriers de la venta, tipo de entrega, monto obligatorio y zona. */
describe("saleShipping — T6", () => {
  it("tipo de entrega según el courier: agencia, domicilio o los dos (domicilio primero)", () => {
    expect(deliveryOptionsOf("AGENCIA")).toEqual([DeliveryType.PUNTO_EXTERNO]);
    expect(deliveryOptionsOf("DOMICILIO")).toEqual([DeliveryType.DOMICILIO]);
    expect(deliveryOptionsOf("AMBOS")).toEqual([DeliveryType.DOMICILIO, DeliveryType.PUNTO_EXTERNO]);
  });

  // Misma tabla que `effectiveDeliveryMode` de ms-courier sin ficha (plan-T6 C1).
  it.each([
    ["Shalom", "AGENCIA"],
    ["SHALOM EMPRESAS", "AGENCIA"],
    ["shalom pro", "AGENCIA"],
    ["Olva Courier", "AMBOS"],
    ["OLVA", "AMBOS"],
    ["Motorizado propio", "DOMICILIO"],
    ["Indrive", "DOMICILIO"],
    ["", "DOMICILIO"],
    [null, "DOMICILIO"],
  ])("sin ficha, «%s» → %s", (name, mode) => {
    expect(fallbackDeliveryMode(name)).toBe(mode);
  });

  it("Shalom por la integración o por el nombre", () => {
    expect(isShalomCourier({ name: "Courier del sur", integration: "SHALOM" })).toBe(true);
    expect(isShalomCourier({ name: "Shalom Empresas", integration: null })).toBe(true);
    expect(isShalomCourier({ name: "Olva", integration: "OLVA" })).toBe(false);
    expect(isShalomCourier(null)).toBe(false);
  });

  it("lista de respaldo (ms-courier no respondió): tipo de entrega e integración por el nombre, sin tarifa conocida", () => {
    expect(fallbackSaleCouriers([{ id: "s", name: "Shalom" }, { id: "o", name: "Olva Courier" }, { id: "m", name: "Motorizado" }])).toEqual([
      { courierId: "s", name: "Shalom", integration: "SHALOM", deliveryMode: "AGENCIA", deliveryModeFrom: "NOMBRE", tariffKind: null },
      { courierId: "o", name: "Olva Courier", integration: "OLVA", deliveryMode: "AMBOS", deliveryModeFrom: "NOMBRE", tariffKind: null },
      { courierId: "m", name: "Motorizado", integration: null, deliveryMode: "DOMICILIO", deliveryModeFrom: "DEFECTO", tariffKind: null },
    ]);
  });

  it("solo acepta una respuesta de couriers de la venta con la forma esperada", () => {
    const courier = { courierId: "a", name: "A", integration: null, deliveryMode: "DOMICILIO", deliveryModeFrom: "DEFECTO", tariffKind: "MANUAL" };
    expect(isSaleCouriersResponse({ ruleScope: "STORE", restricted: true, couriers: [courier] })).toBe(true);
    expect(isSaleCouriersResponse({ ruleScope: null, restricted: false, couriers: [] })).toBe(true);
    expect(isSaleCouriersResponse([])).toBe(false);
    expect(isSaleCouriersResponse({ couriers: "x" })).toBe(false);
    expect(isSaleCouriersResponse({ ruleScope: null, restricted: false, couriers: [{ name: "A" }] })).toBe(false);
    expect(isSaleCouriersResponse(null)).toBe(false);
  });

  it("sufijo del courier: con cotización, lo que dice la cotización; sin cotización, solo «sin tarifa» (por viaje no se marca)", () => {
    const option = (tariffKind: "API" | "MANUAL" | "SIN_TARIFA" | null) =>
      ({ courierId: "c", name: "C", integration: null, deliveryMode: "DOMICILIO" as const, deliveryModeFrom: "DEFECTO" as const, tariffKind });
    expect(saleCourierSuffix(option("SIN_TARIFA"), null)).toBe(" — sin tarifa");
    expect(saleCourierSuffix(option("MANUAL"), null)).toBe("");
    expect(saleCourierSuffix(option(null), null)).toBe("");
    expect(saleCourierSuffix({ ...option("MANUAL"), courierId: "b" }, quote())).toBe(" — no atiende este destino");
    expect(saleCourierSuffix(option("SIN_TARIFA"), quote())).toBe(" — sin tarifa");
    const porViaje = quote({ couriers: [{ courierId: "c", name: "C", integration: null, deliveryMode: null, status: "POR_VIAJE", noShipping: false, label: "Se define en la guía" }] });
    expect(saleCourierSuffix(option("MANUAL"), porViaje)).toBe("");
  });

  describe("monto obligatorio (D-B)", () => {
    const base = { shipsToCustomer: true, quoteEnabled: true, quote: null, quoteError: null, manualText: null };
    it.each([
      ["por coordinar sin monto", { quote: quote({ status: "POR_COORDINAR", charged: null }) }, "POR_COORDINAR"],
      ["cotización caída sin monto", { quoteError: "No se pudo calcular el envío" }, "ERROR"],
      ["no envío sin monto", { quote: quote({ status: "NO_ENVIO", charged: null }) }, "NO_ENVIO"],
      ["por coordinar con un 0 escrito (gratis acordado)", { quote: quote({ status: "POR_COORDINAR", charged: null }), manualText: "0" }, null],
      ["cotización caída con monto escrito", { quoteError: "x", manualText: "12.5" }, null],
      ["modo manual con el campo vacío no cuenta", { quote: quote({ status: "POR_COORDINAR", charged: null }), manualText: "  " }, "POR_COORDINAR"],
      ["regla OK", { quote: quote() }, null],
      ["calculando", {}, null],
      ["retiro en tienda", { shipsToCustomer: false, quoteError: "x" }, null],
      ["venta guardada sin «Recalcular» u otra moneda", { quoteEnabled: false, quoteError: "x" }, null],
    ])("%s", (_name, patch, expected) => {
      expect(shippingNeedsAmount({ ...base, ...patch } as Parameters<typeof shippingNeedsAmount>[0])).toBe(expected);
    });
  });

  it("zona calculada: Lima Metropolitana, Callao o Provincia; sin departamento no hay zona", () => {
    expect(saleZoneOf("Lima", "Lima")).toBe("LIMA");
    expect(saleZoneOf("Callao", "Prov. Const. del Callao")).toBe("CALLAO");
    expect(saleZoneOf("Lima", "Huaral")).toBe("PROVINCIA");
    expect(saleZoneOf("Cusco", "Cusco")).toBe("PROVINCIA");
    expect(saleZoneOf("Lima", "")).toBe("LIMA");
    expect(saleZoneOf("Callao", null)).toBe("CALLAO");
    expect(saleZoneOf("Piura", "")).toBe("PROVINCIA");
    expect(saleZoneOf("", "")).toBeNull();
    expect(saleZoneOf(null, "Lima")).toBeNull();
  });

  it("clave del lugar: ignora mayúsculas, tildes y espacios; cambia si cambia el departamento o la provincia", () => {
    expect(salePlaceKey("Lima", "Cañete")).toBe(salePlaceKey(" LIMA ", "cañete"));
    expect(salePlaceKey("Lima", "Huaral")).not.toBe(salePlaceKey("Lima", "Lima"));
    expect(salePlaceKey("Lima", "Lima")).not.toBe(salePlaceKey("Callao", "Lima"));
    expect(salePlaceKey(null, undefined)).toBe(salePlaceKey("", ""));
  });
});

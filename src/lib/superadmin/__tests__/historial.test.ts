/**
 * Tests: texto de cada acción del historial del superadmin (FEAT-37 tanda 2). Datos inventados.
 */
import { textoAccion, TIPOS_ACCION } from "../historial";
import type { AdminAction } from "../types";

const accion = (action: string, detail: Record<string, unknown> | null = null): AdminAction => ({
  id: "a1",
  createdAt: "2026-12-10T15:00:00Z",
  actorUserId: "admin1",
  action,
  targetUserId: "u1",
  companyId: null,
  subscriptionId: "s1",
  reason: null,
  detail,
  source: "suscripciones",
});

it("texto de cada acción", () => {
  const pago = (renew: boolean) =>
    accion("PAYMENT_REGISTERED", {
      before: { status: "ACTIVE", startDate: "2026-11-13", endDate: "2026-12-12" },
      after: { status: "ACTIVE", startDate: "2026-12-13", endDate: renew ? "2027-01-11" : "2026-12-12" },
      payment: { amount: 129, paidOn: "2026-12-10", method: "YAPE", operation: null, renew },
    });
  expect(textoAccion(pago(true))).toBe("Registró un pago de S/ 129 (Yape) y renovó hasta el 11-01");
  expect(textoAccion(pago(false))).toBe("Registró un pago de S/ 129 (Yape)");
  expect(textoAccion(accion("SUBSCRIPTION_EXTENDED", { before: { endDate: "2026-12-12" }, after: { endDate: "2027-01-15" } }))).toBe(
    "Extendió hasta el 15-01",
  );
  expect(
    textoAccion(accion("ADDON_ADDED", { code: "COURIER", name: "Courier", before: null, after: { amount: 25, courtesy: false, endDate: null } })),
  ).toBe("Agregó Courier (S/ 25)");
  expect(
    textoAccion(accion("ADDON_ADDED", { code: "COURIER", name: "Courier", before: null, after: { amount: 0, courtesy: true, endDate: "2026-12-31" } })),
  ).toBe("Agregó Courier de cortesía hasta el 31-12");
  expect(textoAccion(accion("ADDON_REMOVED", { code: "COURIER", name: "Courier" }))).toBe("Quitó Courier");
  expect(textoAccion(accion("EXEMPTION_SET", { replaced: [], after: { kind: "EXEMPT", until: "2026-12-31" } }))).toBe("Eximió hasta el 31-12");
  expect(textoAccion(accion("EXEMPTION_SET", { replaced: [], after: { kind: "EXEMPT", until: null } }))).toBe("Eximió sin fecha");
  expect(textoAccion(accion("EXEMPTION_LIFTED", { lifted: [] }))).toBe("Quitó la exención");
  expect(textoAccion(accion("SUSPENSION_SET", { after: { kind: "SUSPEND" } }))).toBe("Suspendió");
  expect(textoAccion(accion("SUSPENSION_LIFTED", { lifted: [] }))).toBe("Levantó la suspensión");
});

it("acción desconocida muestra su nombre", () => {
  expect(textoAccion(accion("USER_DEACTIVATED"))).toBe("USER_DEACTIVATED");
});

it("un detalle incompleto no rompe el texto", () => {
  expect(textoAccion(accion("PAYMENT_REGISTERED", null))).toBe("Registró un pago");
  expect(textoAccion(accion("ADDON_ADDED", { code: "COURIER" }))).toBe("Agregó COURIER");
  expect(textoAccion(accion("SUBSCRIPTION_EXTENDED", {}))).toBe("Extendió la suscripción");
});

it("texto del canal de adquisición y de los supuestos de Unit Economics", () => {
  expect(
    textoAccion(accion("SET_ACQUISITION_CHANNEL", { before: null, after: { channel: "META_ADS", partnerCode: null } })),
  ).toBe("Canal de adquisición: Meta Ads");
  expect(
    textoAccion(
      accion("SET_ACQUISITION_CHANNEL", {
        before: { channel: "META_ADS", partnerCode: null },
        after: { channel: "REFERRAL_PARTNER", partnerCode: "PARTNER-1" },
      }),
    ),
  ).toBe("Canal de adquisición: Referido / Partner");
  expect(textoAccion(accion("SET_UNIT_ECONOMICS_INPUTS", { month: "2026-12" }))).toBe("Cambió los supuestos de diciembre 2026");
});

it("el canal del historial usa las mismas etiquetas que el backend", () => {
  const etiqueta = (channel: string) => textoAccion(accion("SET_ACQUISITION_CHANNEL", { after: { channel, partnerCode: null } }));
  expect(etiqueta("META_ADS")).toBe("Canal de adquisición: Meta Ads");
  expect(etiqueta("GOOGLE_LANDING")).toBe("Canal de adquisición: Google / Landing");
  expect(etiqueta("WHATSAPP_DIRECT")).toBe("Canal de adquisición: WhatsApp directo");
  expect(etiqueta("REFERRAL_PARTNER")).toBe("Canal de adquisición: Referido / Partner");
  expect(etiqueta("GOOGLE_FORM")).toBe("Canal de adquisición: Google Form");
  expect(etiqueta("OTHER")).toBe("Canal de adquisición: Otro");
  // Un código nuevo que este front todavía no conoce se muestra tal cual.
  expect(etiqueta("TIKTOK")).toBe("Canal de adquisición: TIKTOK");
});

it("un detalle incompleto de Unit Economics no rompe el texto", () => {
  expect(textoAccion(accion("SET_ACQUISITION_CHANNEL", null))).toBe("Canal de adquisición");
  expect(textoAccion(accion("SET_ACQUISITION_CHANNEL", { before: null, after: { channel: null } }))).toBe("Canal de adquisición");
  expect(textoAccion(accion("SET_UNIT_ECONOMICS_INPUTS", {}))).toBe("Cambió los supuestos");
});

it("el filtro del historial tiene el grupo Unit Economics", () => {
  expect(TIPOS_ACCION.find((t) => t.id === "unit-economics")).toEqual({
    id: "unit-economics",
    label: "Unit Economics",
    acciones: ["SET_UNIT_ECONOMICS_INPUTS", "SET_ACQUISITION_CHANNEL"],
  });
});

it("ofrecer un add-on dice qué se ofreció y por dónde", () => {
  const oferta = (detail: Record<string, unknown> | null) => textoAccion(accion("OFFER_ADDON", detail));
  expect(oferta({ addOnCode: "courier", addOnName: "Courier", channel: "WHATSAPP", discount: "NONE" })).toBe("Ofreció Courier por WhatsApp");
  expect(oferta({ addOnCode: "sunat", addOnName: "Facturación electrónica", channel: "EMAIL" })).toBe("Ofreció Facturación electrónica por Email");
  expect(oferta({ addOnCode: "marketplace", addOnName: "Marketplace", channel: "CALL" })).toBe("Ofreció Marketplace por Llamada");
});

it("ofrecer un add-on sin nombre usa el código; sin canal conocido lo dice tal cual o lo omite", () => {
  const oferta = (detail: Record<string, unknown> | null) => textoAccion(accion("OFFER_ADDON", detail));
  expect(oferta({ addOnCode: "courier", channel: "WHATSAPP" })).toBe("Ofreció courier por WhatsApp");
  expect(oferta({ addOnCode: "courier", addOnName: "  ", channel: "EMAIL" })).toBe("Ofreció courier por Email");
  expect(oferta({ addOnName: "Courier", channel: "SMS" })).toBe("Ofreció Courier por SMS");
  expect(oferta({ addOnName: "Courier" })).toBe("Ofreció Courier");
  expect(oferta(null)).toBe("Ofreció un add-on");
});

it("el filtro del historial tiene el grupo Ofertas", () => {
  expect(TIPOS_ACCION.find((t) => t.id === "ofertas")).toEqual({ id: "ofertas", label: "Ofertas", acciones: ["OFFER_ADDON"] });
});

/**
 * Tests: texto de cada acción del historial del superadmin (FEAT-37 tanda 2). Datos inventados.
 */
import { textoAccion } from "../historial";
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

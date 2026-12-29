import { liveConfigChanges, liveConfigDraft, liveConfigErrors, LIVE_BAG_DEFAULTS } from "../liveSettingsForm";
import type { LiveConfig } from "../types";

const saved: LiveConfig = {
  enabled: true,
  allowBuyNow: true,
  allowReservations: true,
  reservationMinutes: 15,
  maxReservedUnits: 5,
  allowAccumulation: false,
  combineShipping: false,
  homeShipping: null,
  agencyShipping: null,
  reminderEnabled: false,
  showBackLink: false,
  allowSellerLive: false,
  closePolicy: "END_OF_DAY",
  liveUrl: "",
};
const on = { ...liveConfigDraft(saved), bagEnabled: true };

describe("bolsa de clientes que acumulan (punto 18): formulario", () => {
  test("viene apagada por defecto, con los valores del servidor", () => {
    const draft = liveConfigDraft(saved);
    expect(draft.bagEnabled).toBe(false);
    expect(draft).toMatchObject({
      bagPayEach: true,
      bagDeposit: true,
      bagDepositPct: "30",
      bagDepositFor: "ALL",
      bagDays: "7",
      bagShipping: "FIRST",
      bagSurcharge: false,
      bagSurchargeFrom: "10",
      bagSurchargeAmount: "5",
    });
    expect(LIVE_BAG_DEFAULTS.enabled).toBe(false);
    expect(liveConfigChanges(saved, draft)).toEqual({});
  });

  test("lee lo que el negocio ya guardó", () => {
    const draft = liveConfigDraft({
      ...saved,
      bag: { ...LIVE_BAG_DEFAULTS, enabled: true, depositPct: 50, days: 14, shipping: "CLOSING" },
    });
    expect(draft).toMatchObject({ bagEnabled: true, bagDepositPct: "50", bagDays: "14", bagShipping: "CLOSING" });
  });

  test("manda solo lo que cambió, dentro de bag y con números", () => {
    const draft = { ...liveConfigDraft(saved), bagEnabled: true, bagDays: "10", bagDepositFor: "TRUSTED" as const };
    expect(liveConfigChanges(saved, draft)).toEqual({
      bag: { enabled: true, days: 10, depositFor: "TRUSTED" },
    });
  });

  test("el recargo acepta coma y manda el monto como número", () => {
    const draft = { ...on, bagSurcharge: true, bagSurchargeFrom: "8", bagSurchargeAmount: "7,50" };
    expect(liveConfigChanges(saved, draft).bag).toEqual({
      enabled: true,
      surcharge: true,
      surchargeFrom: 8,
      surchargeAmount: 7.5,
    });
    expect(liveConfigErrors(saved, draft)).toEqual({});
  });

  test.each([
    ["9", "El adelanto va de 10% a 90%."],
    ["91", "El adelanto va de 10% a 90%."],
    ["30.5", "El adelanto va de 10% a 90%."],
    ["", "El adelanto va de 10% a 90%."],
  ])("rechaza adelanto %p", (value, message) => {
    expect(liveConfigErrors(saved, { ...on, bagDepositPct: value })).toEqual({ bagDepositPct: message });
  });

  test("el adelanto de 10 y de 90 sí vale", () => {
    expect(liveConfigErrors(saved, { ...on, bagDepositPct: "10" })).toEqual({});
    expect(liveConfigErrors(saved, { ...on, bagDepositPct: "90" })).toEqual({});
  });

  test("si no se acepta adelanto, su porcentaje no se revisa", () => {
    expect(liveConfigErrors(saved, { ...on, bagDeposit: false, bagDepositPct: "5" })).toEqual({});
  });

  test.each(["0", "61", "", "2.5"])("rechaza plazo %p", (value) => {
    expect(liveConfigErrors(saved, { ...on, bagDays: value })).toEqual({ bagDays: "Entre 1 y 60 días." });
  });

  test("plazo de 1 y de 60 días vale", () => {
    expect(liveConfigErrors(saved, { ...on, bagDays: "1" })).toEqual({});
    expect(liveConfigErrors(saved, { ...on, bagDays: "60" })).toEqual({});
  });

  test("pide activar al menos una forma de acumular", () => {
    const draft = { ...on, bagPayEach: false, bagDeposit: false, allowAccumulation: false };
    expect(liveConfigErrors(saved, draft)).toEqual({ bagMode: "Activa al menos una forma de acumular." });
  });

  test("«Separan sin pagar» (allowAccumulation) cuenta como una forma", () => {
    const draft = { ...on, bagPayEach: false, bagDeposit: false, allowAccumulation: true };
    expect(liveConfigErrors(saved, draft)).toEqual({});
  });

  test("con la bolsa apagada no exige formas ni plazo", () => {
    const draft = { ...liveConfigDraft(saved), bagPayEach: false, bagDeposit: false };
    expect(liveConfigErrors(saved, draft)).toEqual({});
  });

  test.each([
    ["1", "5"],
    ["", "5"],
    ["10", "0"],
    ["10", ""],
    ["10", "5.555"],
    ["10", "10000"],
  ])("recargo con %p prendas y monto %p se rechaza", (from, amount) => {
    const draft = { ...on, bagSurcharge: true, bagSurchargeFrom: from, bagSurchargeAmount: amount };
    expect(liveConfigErrors(saved, draft)).toEqual({
      bagSurchargeFrom: "Escribe desde cuántas prendas (2 o más) y el monto.",
    });
  });

  test("un cambio ajeno no revalida la bolsa que ya estaba guardada", () => {
    const legacy: LiveConfig = {
      ...saved,
      bag: { ...LIVE_BAG_DEFAULTS, enabled: true, payEach: false, deposit: false },
    };
    const draft = { ...liveConfigDraft(legacy), reservationMinutes: "20" };
    expect(liveConfigErrors(legacy, draft)).toEqual({});
  });

  test("al quitar «Separan sin pagar» se revisa que quede otra forma", () => {
    const base: LiveConfig = {
      ...saved,
      allowAccumulation: true,
      bag: { ...LIVE_BAG_DEFAULTS, enabled: true, payEach: false, deposit: false },
    };
    const draft = { ...liveConfigDraft(base), allowAccumulation: false };
    expect(liveConfigErrors(base, draft)).toEqual({ bagMode: "Activa al menos una forma de acumular." });
  });
});

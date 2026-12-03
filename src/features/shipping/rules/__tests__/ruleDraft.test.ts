import type { ShippingRule } from "../../types";
import { districtsLabel, draftError, draftFromRule, draftToInput, emptyException, parseMoney, ruleSummary } from "../ruleDraft";

const rule = (patch: Partial<ShippingRule> = {}): ShippingRule => ({
  mode: "LIMA_PROV",
  fixedAmount: null,
  limaAmount: 10,
  callaoAmount: null,
  provinciaAmount: 15,
  extraAmount: null,
  freeFrom: 150,
  courierIds: ["c1"],
  zones: [],
  exceptions: [],
  marketplaceMode: null,
  marketplaceCourierId: null,
  marketplacePoint: null,
  marketplacePointKey: null,
  updatedAt: "2026-12-03 10:00:00+00",
  ...patch,
});

describe("borrador de la regla de envío (FEAT-39 T3)", () => {
  it("lee montos con coma o punto y rechaza lo que no es un monto", () => {
    expect(parseMoney("8,70")).toBe(8.7);
    expect(parseMoney(" 10 ")).toBe(10);
    expect(parseMoney("")).toBeNull();
    expect(parseMoney("1.234")).toBeNaN();
    expect(parseMoney("-1")).toBeNaN();
    expect(parseMoney("abc")).toBeNaN();
  });

  it("ida y vuelta: la regla guardada vuelve igual al cuerpo para ms-courier", () => {
    const saved = rule({
      exceptions: [{ kind: "DISTRICTS", courierId: null, districtKeys: ["LIMA|LIMA|SAN ISIDRO"], agencyKey: null, agencyName: null, action: "CHARGE", amount: 5 }],
    });
    const expected: Record<string, unknown> = { ...saved, zones: [] };
    delete expected.updatedAt;
    expect(draftToInput(draftFromRule(saved))).toEqual(expected);
  });

  it("solo manda los montos del modo elegido y las zonas con monto", () => {
    const draft = { ...draftFromRule(rule()), mode: "ZONES" as const, zones: { z1: "8", z2: "" } };
    expect(draftToInput(draft)).toMatchObject({ mode: "ZONES", limaAmount: null, provinciaAmount: null, zones: [{ zoneId: "z1", amount: 8 }] });
    expect(draftToInput({ ...draftFromRule(null), mode: "" })).toMatchObject({ mode: null, freeFrom: null, courierIds: [] });
  });

  it("revisión T3a: «gratis desde» oculto no viaja ni se valida; los couriers inactivos se sueltan", () => {
    const draft = { ...draftFromRule(rule({ freeFrom: 150 })), mode: "MARKETPLACE" as const, marketplaceMode: "PICKUP" as const, freeFrom: "x" };
    expect(draftError(draft)).toBeNull();
    expect(draftToInput(draft)).toMatchObject({ mode: "MARKETPLACE", freeFrom: null, marketplacePointKey: null });
    expect(draftToInput({ ...draft, mode: "FREE" })).toMatchObject({ freeFrom: null });
    expect(draftFromRule(rule({ courierIds: ["c1", "inactivo"] }), ["c1", "c2"]).courierIds).toEqual(["c1"]);
    const drop = { ...draft, marketplaceMode: "DROP_OFF" as const, marketplacePointKey: "LIMA|LIMA|SAN ISIDRO" };
    expect(draftToInput(drop)).toMatchObject({ marketplacePointKey: "LIMA|LIMA|SAN ISIDRO" });
  });

  it("explica el primer problema del borrador", () => {
    const empty = draftFromRule(null);
    expect(draftError(empty)).toBeNull();
    expect(draftError({ ...empty, mode: "FIXED" })).toBe("Escribe el monto de la tarifa fija");
    expect(draftError({ ...empty, mode: "FIXED", fixed: "1,234" })).toBe("Tarifa fija: escribe un monto en soles (hasta 2 decimales)");
    expect(draftError({ ...empty, mode: "COURIER_PLUS" })).toBe("Escribe el monto que se suma a la tarifa del courier");
    expect(draftError({ ...empty, mode: "MARKETPLACE" })).toBe("Elige cómo llega el paquete al marketplace");
    expect(draftError({ ...empty, mode: "ZONES", zones: { z1: "x" } }, [{ zoneId: "z1", name: "Lima Top" }])).toBe(
      "Lima Top: escribe un monto en soles (hasta 2 decimales)",
    );
    expect(draftError({ ...empty, exceptions: [emptyException("DISTRICTS")] })).toBe("Excepción 1: elige al menos un distrito");
    expect(draftError({ ...empty, exceptions: [emptyException("AGENCY")] })).toBe("Excepción 1: elige la agencia");
    expect(draftError({ ...empty, exceptions: [{ ...emptyException("AGENCY"), agencyName: "LUYA" }] })).toBe(
      "Excepción 1: escribe el monto o elige «No envío»",
    );
    expect(draftError({ ...empty, exceptions: [{ ...emptyException("AGENCY"), agencyName: "LUYA", action: "NO_SHIPPING" }] })).toBeNull();
  });

  it("resume la regla en una línea", () => {
    expect(ruleSummary(null)).toBe("Sin regla: por coordinar");
    expect(ruleSummary(rule())).toBe("Lima S/ 10.00 · Callao igual que Lima · Provincia S/ 15.00 · gratis desde S/ 150.00");
    expect(ruleSummary(rule({ mode: "FREE", freeFrom: 150 }))).toBe("Envío gratis");
    expect(ruleSummary(rule({ mode: null, freeFrom: null }))).toBe("Por coordinar");
    expect(ruleSummary(rule({ mode: "LIMA_PROV", limaAmount: 0, callaoAmount: 5, provinciaAmount: null, freeFrom: null }))).toBe(
      "Lima gratis · Callao S/ 5.00 · Provincia por coordinar",
    );
    expect(
      ruleSummary(
        rule({
          mode: "ZONES",
          freeFrom: null,
          zones: [{ zoneId: "z1", zoneName: "Lima Top", amount: 8 }],
          exceptions: [
            { kind: "AGENCY", courierId: "c1", districtKeys: [], agencyKey: "77", agencyName: "LUYA", action: "NO_SHIPPING", amount: null },
            { kind: "AGENCY", courierId: "c1", districtKeys: [], agencyKey: "78", agencyName: "JAEN", action: "NO_SHIPPING", amount: null },
          ],
        }),
      ),
    ).toBe("Lima Top S/ 8.00 · 2 excepciones");
    expect(ruleSummary(rule({ mode: "COURIER_PLUS", extraAmount: 2, freeFrom: null }))).toBe("Courier + S/ 2.00");
  });

  it("nombra los distritos de una excepción", () => {
    expect(districtsLabel(["LIMA|LIMA|MIRAFLORES"])).toBe("Miraflores");
    expect(districtsLabel(["LIMA|LIMA|MIRAFLORES", "LIMA|LIMA|SAN ISIDRO", "LIMA|LIMA|SURQUILLO"])).toBe("Miraflores, San Isidro y 1 más");
  });
});

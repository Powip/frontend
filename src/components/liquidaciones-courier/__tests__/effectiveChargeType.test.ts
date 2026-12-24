import { chargeTypeFromProfile, effectiveChargeType, isT5Guide, listChargeType, T5_RULES_FROM_ISO } from "../effectiveChargeType";

// FEAT-39 T5 R1/R9 — misma tabla de casos que la calculadora de ms-courier (sin el paso 1: el tipo guardado en Liquidaciones).
describe("effectiveChargeType: tipo con el que se va a liquidar la guía", () => {
  describe("(1) contra entrega o sin tipo → A, diga lo que diga la ficha", () => {
    it.each([
      ["CONTRA_ENTREGA", null, "Shalom"],
      ["CONTRA_ENTREGA", "B", "Motorizado Juan"],
      ["CONTRA_ENTREGA", "C", "Olva Courier"],
      ["CONTRA_ENTREGA", "A", "Motorizado Juan"],
      [null, null, "Shalom"],
      [undefined, "C", "Olva"],
      ["", "B", "Motorizado Juan"],
    ] as const)("%s + ficha %s + %s → A", (guideType, profile, courier) => {
      expect(effectiveChargeType(guideType, profile, courier)).toBe("A");
      expect(chargeTypeFromProfile(guideType, profile)).toBe(false);
    });
  });

  describe("(2) prepagado o cortesía con ficha B o C → el de la ficha", () => {
    it.each([
      ["PREPAGADO", "B", "Motorizado Juan", "B"],
      ["PREPAGADO", "C", "Motorizado Juan", "C"],
      ["CORTESIA", "B", "Motorizado Juan", "B"],
      ["CORTESIA", "C", "Motorizado Juan", "C"],
      // La ficha manda aunque el nombre diga Shalom u Olva.
      ["PREPAGADO", "B", "Shalom", "B"],
      ["CORTESIA", "B", "OLVA COURIER", "B"],
    ] as const)("%s + ficha %s + %s → %s (de la ficha)", (guideType, profile, courier, expected) => {
      expect(effectiveChargeType(guideType, profile, courier)).toBe(expected);
      expect(chargeTypeFromProfile(guideType, profile)).toBe(true);
    });
  });

  describe("(3) si no: Shalom u Olva → C; el resto → B", () => {
    it.each([
      ["PREPAGADO", null, "Shalom", "C"],
      ["PREPAGADO", null, "Shalom Pro", "C"],
      ["PREPAGADO", null, "OLVA Courier", "C"],
      ["CORTESIA", null, "Olvá", "C"],
      ["CORTESIA", null, "  SHALÓM  ", "C"],
      ["PREPAGADO", null, "Motorizado Juan", "B"],
      ["CORTESIA", null, "Otros", "B"],
      ["PREPAGADO", null, null, "B"],
      ["PREPAGADO", null, undefined, "B"],
      // Una ficha A no aplica a una guía prepagada: sigue la regla del nombre.
      ["PREPAGADO", "A", "Shalom", "C"],
      ["CORTESIA", "A", "Motorizado Juan", "B"],
      // Un tipo de guía desconocido cae en la regla del nombre.
      ["OTRO", "B", "Motorizado Juan", "B"],
      ["OTRO", "C", "Olva", "C"],
    ] as const)("%s + ficha %s + %s → %s", (guideType, profile, courier, expected) => {
      expect(effectiveChargeType(guideType, profile, courier)).toBe(expected);
      expect(chargeTypeFromProfile(guideType, profile)).toBe(false);
    });
  });
});

// FEAT-39 T6 (6.10) — la columna «Tipo» de Guías activas usa el mismo corte que la liquidación de ms-courier.
describe("isT5Guide / listChargeType: antes del corte de T5 la ficha no se usa", () => {
  it("el corte es exactamente el de ms-courier (liquidation-calculator.ts)", () => {
    expect(T5_RULES_FROM_ISO).toBe("2026-12-04T19:30:00.000Z");
  });

  it.each([
    ["2026-12-04T19:30:00.000Z", true],
    ["2026-12-04T19:29:59.999Z", false],
    ["2026-12-05T10:00:00Z", true],
    ["2026-11-30T10:00:00Z", false],
    [null, false],
    [undefined, false],
    ["", false],
    ["no es fecha", false],
  ] as const)("guía creada %s → reglas de T5: %s", (createdAt, expected) => {
    expect(isT5Guide(createdAt)).toBe(expected);
  });

  it("acepta un Date y otro corte (solo pruebas)", () => {
    expect(isT5Guide(new Date("2026-12-04T19:30:00.000Z"))).toBe(true);
    expect(isT5Guide("2026-12-01T00:00:00Z", "2026-11-01T00:00:00Z")).toBe(true);
  });

  it("prepagada con ficha B: después del corte toma la ficha; antes, la regla del nombre", () => {
    expect(listChargeType("PREPAGADO", "2026-12-05T10:00:00Z", "B", "Shalom")).toBe("B");
    expect(listChargeType("PREPAGADO", "2026-12-03T10:00:00Z", "B", "Shalom")).toBe("C");
    expect(listChargeType("CORTESIA", "2026-12-03T10:00:00Z", "C", "Motorizado Juan")).toBe("B");
  });

  it("contra entrega es A antes y después; sin ficha sigue la regla del nombre", () => {
    expect(listChargeType("CONTRA_ENTREGA", "2026-12-05T10:00:00Z", "C", "Olva")).toBe("A");
    expect(listChargeType("CONTRA_ENTREGA", "2026-12-01T10:00:00Z", null, "Olva")).toBe("A");
    expect(listChargeType("PREPAGADO", "2026-12-05T10:00:00Z", null, "Olva Courier")).toBe("C");
    expect(listChargeType("PREPAGADO", "2026-12-05T10:00:00Z", undefined, "Indriver 1")).toBe("B");
  });
});

describe("FEAT-43 T3: con la versión 2.3 Shalom es Tipo B", () => {
  it("salvo que su ficha diga otra cosa", () => {
    expect(effectiveChargeType("CONTRA_ENTREGA", null, "Shalom", true)).toBe("B");
    expect(effectiveChargeType("PREPAGADO", "C", "SHALOM", true)).toBe("C");
    expect(effectiveChargeType("CONTRA_ENTREGA", "A", "Shalom", true)).toBe("A");
    expect(effectiveChargeType("PREPAGADO", "A", "Shalom", true)).toBe("B");
    expect(effectiveChargeType("CONTRA_ENTREGA", null, "Olva", true)).toBe("A");
  });
  it("en el listado, solo las guías creadas desde el corte", () => {
    expect(listChargeType("CONTRA_ENTREGA", "2026-12-24T18:59:59Z", null, "Shalom", true)).toBe("A");
    expect(listChargeType("CONTRA_ENTREGA", "2026-12-24T19:00:00Z", null, "Shalom", true)).toBe("B");
    expect(listChargeType("CONTRA_ENTREGA", "2026-12-24T19:00:00Z", null, "Shalom")).toBe("A");
  });
});

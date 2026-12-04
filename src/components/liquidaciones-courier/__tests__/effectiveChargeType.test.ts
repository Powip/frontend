import { chargeTypeFromProfile, effectiveChargeType } from "../effectiveChargeType";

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

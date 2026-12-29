import { diaElegido } from "../useAgentePerformance";

describe("rango del panel de agentes", () => {
  it("manda el día que la persona ve en el calendario, sin hora", () => {
    expect(diaElegido(new Date(2026, 11, 26, 0, 0))).toBe("2026-12-26");
    expect(diaElegido(new Date(2026, 11, 26, 23, 59))).toBe("2026-12-26");
    expect(diaElegido(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(diaElegido(undefined)).toBeUndefined();
  });
});

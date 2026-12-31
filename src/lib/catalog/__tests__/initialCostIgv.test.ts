import { costWithoutIgv } from "../initialCostIgv";

describe("costWithoutIgv", () => {
  it("quita el IGV y redondea a 4 decimales", () => {
    expect(costWithoutIgv(36.1, true, true)).toBe(30.5932);
  });

  it("deja lo escrito si el costo no incluye IGV", () => {
    expect(costWithoutIgv(36.1, false, true)).toBe(36.1);
  });

  it("deja lo escrito si la empresa no está afecta al IGV", () => {
    expect(costWithoutIgv(36.1, true, false)).toBe(36.1);
  });
});

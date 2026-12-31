import { cadaCuanto } from "../codRefresco";

const estado = (dataUpdatedAt: number, errorUpdatedAt: number, status = "success") => ({ state: { dataUpdatedAt, errorUpdatedAt, status } }) as never;
const T = 1_790_000_000_000;

describe("cada cuánto se refresca Gestión COD", () => {
  it("todo bien: cada tanto, con unos segundos de diferencia entre pantallas", () => {
    const uno = cadaCuanto(30_000)(estado(T, 0));
    expect(uno).toBeGreaterThanOrEqual(30_000);
    expect(uno).toBeLessThan(35_000);
    expect(cadaCuanto(30_000)(estado(T + 1_234, 0))).not.toBe(uno);
  });
  it("si falla, espera cada vez más, hasta tres minutos", () => {
    const tras = (ms: number) => cadaCuanto(30_000)(estado(T, T + ms, "error"));
    expect(tras(31_000)).toBeGreaterThanOrEqual(31_000);
    expect(tras(90_000)).toBeGreaterThan(tras(31_000));
    expect(tras(3_600_000)).toBeLessThan(186_000);
  });
  it("si nunca cargó, insiste cada un minuto", () => {
    const nunca = cadaCuanto(30_000)(estado(0, T, "error"));
    expect(nunca).toBeGreaterThanOrEqual(60_000);
    expect(nunca).toBeLessThan(65_000);
  });
});

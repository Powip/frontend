import { orderNumberFromLabelCode, sameOrderNumber } from "../pickingLabelCode";

describe("orderNumberFromLabelCode", () => {
  it("el código de barras de la etiqueta es el número de pedido", () => {
    expect(orderNumberFromLabelCode("VT-00123")).toBe("VT-00123");
  });

  it("limpia espacios y saltos de línea que algunos lectores agregan", () => {
    expect(orderNumberFromLabelCode("  VT-00123\r\n")).toBe("VT-00123");
  });

  it("el QR de la etiqueta trae el link de rastreo: saca el número de pedido", () => {
    expect(orderNumberFromLabelCode("https://powip.pe/rastreo/VT-00123")).toBe("VT-00123");
    expect(orderNumberFromLabelCode("https://powip.pe/rastreo/VT-00123?utm=x#a")).toBe("VT-00123");
    expect(orderNumberFromLabelCode("https://powip.pe/rastreo/VT%2000123")).toBe("VT 00123");
  });

  it("un % mal escrito en el link no rompe el lector", () => {
    expect(orderNumberFromLabelCode("https://powip.pe/rastreo/VT-%ZZ")).toBe("VT-%ZZ");
  });

  it("sin nada que leer devuelve null", () => {
    expect(orderNumberFromLabelCode("")).toBeNull();
    expect(orderNumberFromLabelCode("   ")).toBeNull();
    expect(orderNumberFromLabelCode(null)).toBeNull();
    expect(orderNumberFromLabelCode(undefined)).toBeNull();
    expect(orderNumberFromLabelCode(42)).toBeNull();
  });
});

describe("sameOrderNumber", () => {
  it("compara sin mayúsculas ni espacios de los bordes, pero exacto", () => {
    expect(sameOrderNumber("vt-1", " VT-1 ")).toBe(true);
    expect(sameOrderNumber("VT-1", "VT-10")).toBe(false);
    expect(sameOrderNumber("", "")).toBe(false);
    expect(sameOrderNumber(null, "VT-1")).toBe(false);
  });
});

/**
 * Tests: formatos compartidos del superadmin (T5) — porcentaje con un decimal y punto, «—» sin dato, y las décimas que
 * miran los colores por rango.
 */
import { conDecimales, decimasPct, dolares, porcentaje } from "../formato";

it("una fracción se ve con un decimal y punto, como los montos de la misma pantalla", () => {
  expect(porcentaje(0.6563)).toBe("65.6 %");
  expect(porcentaje(1)).toBe("100.0 %");
  expect(porcentaje(1.25)).toBe("125.0 %");
  expect(porcentaje(0)).toBe("0.0 %");
});

it("sin dato (null, undefined o NaN) es «—», nunca 0", () => {
  expect(porcentaje(null)).toBe("—");
  expect(porcentaje(undefined)).toBe("—");
  expect(porcentaje(Number.NaN)).toBe("—");
});

it("las décimas son las que se ven: 0,8996 es «90.0 %» y da 900", () => {
  expect(porcentaje(0.8996)).toBe("90.0 %");
  expect(decimasPct(0.8996)).toBe(900);
  expect(decimasPct(null)).toBeNull();
  expect(porcentaje(-0.00001)).toBe("0.0 %");
});

it("dólares con 2 decimales y su propio signo; sin dato «—»", () => {
  expect(dolares(1250)).toBe("US$ 1,250.00");
  expect(dolares(-3.5)).toBe("−US$ 3.50");
  expect(dolares(null)).toBe("—");
});

it("promedios con hasta 2 decimales", () => {
  expect(conDecimales(2.666)).toBe("2.67");
  expect(conDecimales(3)).toBe("3");
  expect(conDecimales(undefined)).toBe("—");
});

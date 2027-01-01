import { leerMonto } from "../retornos/Ventana";
import type { Retorno, RetornoEtiqueta } from "@/services/retornosService";
import { getOperationsTab } from "@/utils/domain/operations-pedidos-tabs";
import { getAvailableStatuses, getStatusLabel, ORDER_STATUS_FLOW } from "@/utils/domain/orders-status-flow";
import type { OrderHeader } from "@/interfaces/IOrder";
import { cuentaEnvio, dondeSePide, etiquetaRetorno, mensajeCobrarle, resumenDinero } from "../retornos/textos";

const etiqueta = (c: Partial<RetornoEtiqueta>): RetornoEtiqueta => ({ id: "r", estado: "reenviado", nroEnvio: 2, resultado: "reenviado", monto: 10, courier: "Shalom", ...c } as RetornoEtiqueta);

it("la etiqueta dice qué envío es y qué pagó", () => {
  expect(etiquetaRetorno(etiqueta({}))).toMatch(/^2\.º envío: pagó S\/\s?10\.00 de envío$/);
  expect(etiquetaRetorno(etiqueta({ monto: 0 }))).toBe("2.º envío");
  expect(etiquetaRetorno(etiqueta({ pagado: false }))).toMatch(/debe S\/\s?10\.00/);
  expect(etiquetaRetorno(etiqueta({ estado: "por_pedir", resultado: null, courier: "SHALOM" }))).toBe("Falta pedir el retorno en Shalom Pro");
  expect(etiquetaRetorno(etiqueta({ estado: "recibido", resultado: null }))).toBe("Volvió a la tienda, por resolver");
  expect(etiquetaRetorno(etiqueta({ estado: "cancelado", resultado: null }))).toBeNull();
});

it("nadie elige a mano los estados del retorno", () => {
  for (const destinos of Object.values(ORDER_STATUS_FLOW)) {
    expect(destinos).not.toContain("EN_RETORNO");
    expect(destinos).not.toContain("DEVUELTO_POR_RESOLVER");
  }
  expect(getAvailableStatuses("EN_RETORNO")).toEqual(["EN_RETORNO"]);
  expect(getStatusLabel("DEVUELTO_POR_RESOLVER")).toBe("Devuelto, por resolver");
  expect(getOperationsTab({ status: "EN_RETORNO" } as OrderHeader)).toBe("atencion");
});

it("los textos dicen dónde se pide, cuánto cuesta y nunca la clave", () => {
  expect(dondeSePide("SHALOM")).toBe("Shalom Pro");
  expect(dondeSePide("Olva")).toBe("Olva");
  expect(cuentaEnvio(10, 10, 16)).toContain("16.00");
  expect(JSON.stringify(resumenDinero(50, 16, "NEGOCIO", 0))).toContain("34.00");
  const m = mensajeCobrarle({ cliente: "Ana Paz", nuevo: { monto: 10, agencia: "Trujillo" } } as unknown as Retorno);
  expect(m).toContain("Hola Ana");
  expect(m).not.toMatch(/clave/i);
});

it("acepta montos de cinco cifras y no lo que no es un monto", () => {
  expect(leerMonto("12500,50")).toBe(12500.5);
  expect(leerMonto("12.345")).toBeNull();
  expect(leerMonto("-5")).toBeNull();
});

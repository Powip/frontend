import { errorEnvio } from "../envioVenta";

const base = { monto: 0, aceptaCliente: true, courier: "Motorizado Propio" };

it("«Cliente paga» no exige el monto; «Cobrar envío» sí", () => {
  expect(errorEnvio({ ...base, modo: "cliente" })).toBeNull();
  expect(errorEnvio({ ...base, modo: "cobrar" })).toBe("Escribe cuánto cobras de envío");
  expect(errorEnvio({ ...base, modo: null })).toBe("Elige quién paga el envío");
});

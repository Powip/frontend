import { operationCheckResult } from "@/lib/paymentProofDuplicate";
import { sinComprobante } from "@/lib/validarPagos";

describe("operationCheckResult", () => {
  it("código repetido de 4 o más: bloquea", () => {
    expect(operationCheckResult({ available: false, message: "Ya existe" })).toMatchObject({ state: "duplicate" });
  });

  it("código corto repetido: solo avisa", () => {
    const r = operationCheckResult({ available: true, warning: "Código corto, revisa el banco" });
    expect(r).toEqual({ state: "warning", message: "Código corto, revisa el banco" });
  });

  it("código libre: ok", () => {
    expect(operationCheckResult({ available: true })).toMatchObject({ state: "ok" });
  });
});

describe("sinComprobante", () => {
  it("Yape sin captura se marca; con captura no", () => {
    expect(sinComprobante({ comprobanteUrl: null, metodo: "YAPE" })).toBe(true);
    expect(sinComprobante({ comprobanteUrl: "https://x/y.png", metodo: "YAPE" })).toBe(false);
  });

  it("efectivo nunca se marca", () => {
    expect(sinComprobante({ comprobanteUrl: null, metodo: "EFECTIVO" })).toBe(false);
  });
});

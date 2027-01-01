import { MOTIVOS, buscaEn, haceX, motivoLabel, motivoPreseleccionado, soles, nroOperacionValido } from "../validarPagos";
import { esImagenRepetida, mensajeError } from "../../services/validarPagosService";
import { archivoValido } from "../../components/finanzas/validar-pagos/RegistrarPago";

describe("validarPagos helpers", () => {
  it("formatea soles", () => expect(soles(1234.5)).toMatch(/^S\/ 1.234,50$|^S\/ 1,234\.50$/));
  it("hace X", () => {
    expect(haceX(0)).toBe("hace un momento");
    expect(haceX(45)).toBe("hace 45 min");
    expect(haceX(125)).toBe("hace 2 h 5 min");
    expect(haceX(60 * 49)).toBe("hace 2 d");
  });
  it("motivo preseleccionado: repetido → Comprobante repetido", () => {
    expect(motivoPreseleccionado({ repetido: true })).toBe("REPETIDO");
    expect(motivoPreseleccionado({ repetido: false })).toBe("NO_LLEGO");
    expect(motivoLabel("REPETIDO")).toBe("Comprobante repetido");
    expect(MOTIVOS).toHaveLength(4);
  });
  it("busca en cuenta", () => {
    const p = { nroOperacion: "123456", cuenta: { id: "1", alias: "Yape Lima", numero: "999", entidad: "YAPE" }, entidad: "YAPE", metodo: "YAPE" };
    expect(buscaEn(p)).toBe("Busca 123456 en Yape Lima · 999");
    expect(buscaEn({ ...p, nroOperacion: null })).toBeNull();
  });
  it("detecta 409 de imagen repetida y lee el mensaje", () => {
    const e = { response: { status: 409, data: { code: "PAYMENT_PROOF_DUPLICATE", message: "Ya se usó." } } };
    expect(esImagenRepetida(e)).toBe(true);
    expect(mensajeError(e, "x")).toBe("Ya se usó.");
    expect(esImagenRepetida({ response: { status: 400 } })).toBe(false);
    expect(mensajeError({}, "fallback")).toBe("fallback");
  });
  it("valida archivo", () => {
    expect(archivoValido({ size: 1000, type: "image/png" })).toBe(true);
    expect(archivoValido({ size: 11 * 1024 * 1024, type: "image/png" })).toBe(false);
    expect(archivoValido({ size: 10, type: "text/plain" })).toBe(false);
  });
});

describe("nroOperacionValido", () => {
  it("pide 3 a 24 caracteres contando los ceros de la izquierda", () => {
    expect(nroOperacionValido("")).toBe(false);
    expect(nroOperacionValido("12")).toBe(false);
    expect(nroOperacionValido("469")).toBe(true);
    expect(nroOperacionValido("0469")).toBe(true);
    expect(nroOperacionValido("000")).toBe(false);
    expect(nroOperacionValido("OP-469")).toBe(true);
    expect(nroOperacionValido("50010001")).toBe(true);
    expect(nroOperacionValido("OP-0001234")).toBe(true);
  });
});

/**
 * Tests: textos y tonos de facturas y recordatorios (FEAT-37 T5-5). El estado y los textos vienen del backend; acá solo se
 * eligen el color, «sin emitir», cuándo se ofrece Anular, el modo de envío y el enlace de WhatsApp.
 */
import {
  enlaceWhatsApp,
  estadoAviso,
  estadoFactura,
  faltaContacto,
  medioFactura,
  modoCorto,
  sePuedeAnular,
  textoErrorAviso,
  textoModo,
  textoSunat,
} from "../cobranza";

it("el estado de la factura usa el texto del backend y le pone color; uno desconocido queda neutro", () => {
  expect(estadoFactura({ state: "OVERDUE", stateText: "Vencida" })).toEqual({ texto: "Vencida", tono: "bad" });
  expect(estadoFactura({ state: "PENDING", stateText: null })).toEqual({ texto: "Pendiente", tono: "warn" });
  expect(estadoFactura({ state: "PAID", stateText: "Pagada" }).tono).toBe("ok");
  expect(estadoFactura({ state: "VOID", stateText: "Anulada" }).tono).toBe("neutro");
  expect(estadoFactura({ state: "RARO", stateText: null })).toEqual({ texto: "RARO", tono: "neutro" });
});

it("SUNAT: vacío y NOT_SENT son «sin emitir»; el resto dice su estado y, si hay, la serie", () => {
  const sin = { sunatSeries: null, sunatNumber: null };
  expect(textoSunat({ sunatStatus: null, ...sin })).toBe("sin emitir");
  expect(textoSunat({ sunatStatus: "", ...sin })).toBe("sin emitir");
  expect(textoSunat({ sunatStatus: " NOT_SENT ", ...sin })).toBe("sin emitir");
  expect(textoSunat({ sunatStatus: "DRY_RUN", ...sin })).toBe("sin emitir (prueba)");
  expect(textoSunat({ sunatStatus: "ACCEPTED", sunatSeries: "F002", sunatNumber: "9" })).toBe("aceptada · F002-9");
  expect(textoSunat({ sunatStatus: "OTRO", ...sin })).toBe("OTRO");
});

it("Anular: solo guardadas PENDING (vencidas incluidas) y no emitidas", () => {
  expect(sePuedeAnular({ status: "PENDING", sunatStatus: null })).toBe(true);
  expect(sePuedeAnular({ status: "PENDING", sunatStatus: "NOT_SENT" })).toBe(true);
  expect(sePuedeAnular({ status: "PENDING", sunatStatus: "ACCEPTED" })).toBe(false);
  expect(sePuedeAnular({ status: "PENDING", sunatStatus: "SENT" })).toBe(false);
  expect(sePuedeAnular({ status: "PAID", sunatStatus: null })).toBe(false);
  expect(sePuedeAnular({ status: "VOID", sunatStatus: null })).toBe(false);
});

it("el medio: el del pago manual o la pasarela", () => {
  expect(medioFactura({ method: "TRANSFERENCIA", gateway: "MANUAL" })).toBe("Transferencia");
  expect(medioFactura({ method: null, gateway: "FLOW" })).toBe("Flow");
  expect(medioFactura({ method: null, gateway: null })).toBe("—");
});

it("el estado del aviso", () => {
  expect(estadoAviso({ status: "FAILED", statusText: "Falló el correo" })).toEqual({ texto: "Falló el correo", tono: "bad" });
  expect(estadoAviso({ status: "MARKED", statusText: null })).toEqual({ texto: "Avisado a mano", tono: "info" });
  expect(textoErrorAviso("BILLING_CONTACT_NOT_CONFIGURED")).toBe("falta el contacto de pago en ms-auth");
  expect(textoErrorAviso("ALGO_NUEVO")).toBe("ALGO_NUEVO");
});

it("el modo: apagado, prueba y prendido (con piloto, para todas o vacío); acepta «dry-run» con guion", () => {
  const sinPiloto = { all: false, companies: 0 };
  expect(textoModo({ mode: "OFF", pilot: sinPiloto })).toEqual({ texto: "Correos apagados: la lista sirve para avisar a mano.", manual: true });
  expect(textoModo({ mode: "dry-run", pilot: sinPiloto }).manual).toBe(true);
  expect(textoModo({ mode: "ON", pilot: { all: false, companies: 1 } })).toEqual({
    texto: "Correos prendidos solo para 1 empresa del piloto: al resto se avisa a mano.",
    manual: false,
  });
  expect(textoModo({ mode: "ON", pilot: sinPiloto }).manual).toBe(true);
  expect(textoModo({ mode: "RARO", pilot: sinPiloto }).texto).toBe("Correos apagados: la lista sirve para avisar a mano.");
  expect(modoCorto("ON")).toBe("correos prendidos");
  expect(modoCorto("OFF")).toBe("correos apagados");
});

it("falta el contacto: por `contactConfigured` false o por un aviso que espera por eso", () => {
  const aviso = (lastError: string | null) => ({ lastError }) as never;
  expect(faltaContacto({ data: [aviso(null)] })).toBe(false);
  expect(faltaContacto({ contactConfigured: true, data: [] })).toBe(false);
  expect(faltaContacto({ contactConfigured: false, data: [] })).toBe(true);
  expect(faltaContacto({ data: [aviso("BILLING_CONTACT_NOT_CONFIGURED")] })).toBe(true);
});

describe("enlace de WhatsApp", () => {
  it("solo con teléfono; el número va solo con dígitos y el texto, escapado", () => {
    expect(enlaceWhatsApp({ phone: "999 888 777", whatsappDigits: "+51 (999) 888-777", whatsappText: "Hola & chau" })).toBe(
      "https://wa.me/51999888777?text=Hola%20%26%20chau",
    );
    expect(enlaceWhatsApp({ phone: null, whatsappDigits: "51999888777", whatsappText: "Hola" })).toBeNull();
    expect(enlaceWhatsApp({ phone: "  ", whatsappDigits: "51999888777", whatsappText: "Hola" })).toBeNull();
  });

  it("si el backend no mandó los dígitos, los saca del teléfono con el mismo criterio (≤ 9 dígitos = Perú)", () => {
    expect(enlaceWhatsApp({ phone: "987654321", whatsappDigits: null, whatsappText: null })).toBe("https://wa.me/51987654321");
    expect(enlaceWhatsApp({ phone: "+56 9 1234 5678", whatsappDigits: null, whatsappText: null })).toBe("https://wa.me/56912345678");
    expect(enlaceWhatsApp({ phone: "sin número", whatsappDigits: null, whatsappText: "Hola" })).toBeNull();
  });
});

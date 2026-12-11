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
  estadoSunat,
  modoCorto,
  modoSunat,
  motivoSunat,
  resultadoEmision,
  sePuedeAnular,
  sePuedeEmitir,
  textoErrorAviso,
  textoModo,
  textoModoSunat,
  textoSunat,
} from "../cobranza";
import type { FacturaSaas } from "../types";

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

it("T5-5b: cada estado SUNAT con su texto, su color y el motivo de MISSING_DATA y REJECTED", () => {
  const sin = { sunatSeries: null, sunatNumber: null, sunatError: null, sunatRetryable: null };
  expect(estadoSunat({ ...sin, sunatStatus: "DRY_RUN" })).toEqual({ texto: "sin emitir (prueba)", tono: "neutro", detalle: null });
  expect(
    estadoSunat({ ...sin, sunatStatus: "MISSING_DATA", sunatError: "FALTA_DIRECCION: La empresa tiene RUC pero no dirección fiscal (billing_address)." }),
  ).toEqual({ texto: "faltan datos", tono: "warn", detalle: "falta la dirección fiscal" });
  expect(estadoSunat({ ...sin, sunatStatus: "SENT", sunatSeries: "F002", sunatNumber: "00000017" })).toEqual({
    texto: "enviada, espera a SUNAT · F002-00000017",
    tono: "info",
    detalle: null,
  });
  expect(estadoSunat({ ...sin, sunatStatus: "ACCEPTED", sunatSeries: "B002", sunatNumber: "00000003" }).tono).toBe("ok");
  // Un rechazo pasajero (ms-sunat caído) se reintenta solo; uno de SUNAT, no.
  expect(estadoSunat({ ...sin, sunatStatus: "REJECTED", sunatRetryable: true, sunatError: "SUNAT_UNAVAILABLE: ms-sunat no respondió." })).toEqual({
    texto: "rechazada",
    tono: "bad",
    detalle: "ms-sunat no respondió · se reintenta sola",
  });
  expect(
    estadoSunat({ ...sin, sunatStatus: "REJECTED", sunatRetryable: false, sunatError: "SUNAT_REJECTED: SUNAT rechazó el comprobante.", sunatSeries: "F002", sunatNumber: "00000018" }),
  ).toEqual({ texto: "rechazada · F002-00000018", tono: "bad", detalle: "SUNAT rechazó el comprobante" });
  expect(estadoSunat({ ...sin, sunatStatus: "REJECTED" })).toEqual({ texto: "rechazada", tono: "bad", detalle: null });
  // En una línea: el texto y el motivo.
  expect(textoSunat({ ...sin, sunatStatus: "MISSING_DATA", sunatError: "SIN_EMPRESA: El dueño no tiene una empresa a la que emitir." })).toBe(
    "faltan datos: el dueño no tiene empresa",
  );
});

it("T5-5b: el motivo de sunatError: el de un código conocido, el texto del backend o lo que vino", () => {
  expect(motivoSunat(null)).toBeNull();
  expect(motivoSunat("  ")).toBeNull();
  expect(motivoSunat("BOLETA_700_SIN_DOCUMENTO: Una boleta de S/ 700 o más necesita el DNI o RUC del cliente.")).toBe(
    "una boleta de S/ 700 o más necesita DNI o RUC",
  );
  expect(motivoSunat("SIN_INTENTOS: SUNAT_UNAVAILABLE: ms-sunat no respondió.")).toBe("se agotaron los intentos");
  expect(motivoSunat("OTRO_CODIGO: Texto del backend.")).toBe("Texto del backend");
  expect(motivoSunat("DOCUMENTO_INVALIDO")).toBe("el RUC o DNI no es válido");
  expect(motivoSunat("algo sin código")).toBe("algo sin código");
});

it("Anular: solo guardadas PENDING (vencidas incluidas) que no fueron a SUNAT (la misma regla del backend)", () => {
  expect(sePuedeAnular({ status: "PENDING", sunatStatus: null })).toBe(true);
  expect(sePuedeAnular({ status: "PENDING", sunatStatus: "NOT_SENT" })).toBe(true);
  expect(sePuedeAnular({ status: "PENDING", sunatStatus: "DRY_RUN" })).toBe(true);
  expect(sePuedeAnular({ status: "PENDING", sunatStatus: "MISSING_DATA" })).toBe(true);
  expect(sePuedeAnular({ status: "PENDING", sunatStatus: "ACCEPTED" })).toBe(false);
  expect(sePuedeAnular({ status: "PENDING", sunatStatus: "SENT" })).toBe(false);
  expect(sePuedeAnular({ status: "PENDING", sunatStatus: "REJECTED" })).toBe(false);
  expect(sePuedeAnular({ status: "PENDING", sunatStatus: "RARO" })).toBe(false);
  expect(sePuedeAnular({ status: "PENDING", sunatStatus: "NOT_SENT", sunatDocumentId: "doc-1" })).toBe(false);
  expect(sePuedeAnular({ status: "PAID", sunatStatus: null })).toBe(false);
  expect(sePuedeAnular({ status: "VOID", sunatStatus: null })).toBe(false);
});

it("T5-5b: el modo SUNAT de las lecturas; sin el campo u otro valor es off", () => {
  expect(modoSunat(undefined)).toBe("off");
  expect(modoSunat(null)).toBe("off");
  expect(modoSunat("off")).toBe("off");
  expect(modoSunat("raro")).toBe("off");
  expect(modoSunat("dry-run")).toBe("dry-run");
  expect(modoSunat("DRY_RUN")).toBe("dry-run");
  expect(modoSunat(" on ")).toBe("on");
  expect(textoModoSunat("off")).toBeNull();
  expect(textoModoSunat("dry-run")).toMatch(/en prueba/);
  expect(textoModoSunat("on")).toBe("Emisión SUNAT prendida.");
});

it("T5-5b: «Emitir en SUNAT» solo con el modo prendido, en pagadas no aceptadas; en prueba no toca lo que ya fue a ms-sunat", () => {
  const pagada = (sunatStatus: string | null) => ({ status: "PAID", sunatStatus });
  for (const estado of [null, "", "NOT_SENT", "DRY_RUN", "MISSING_DATA", "SENT", "REJECTED", "ACCEPTED"]) {
    expect(sePuedeEmitir(pagada(estado), "off")).toBe(false);
  }
  for (const estado of [null, "", "NOT_SENT", "DRY_RUN", "MISSING_DATA"]) {
    expect(sePuedeEmitir(pagada(estado), "dry-run")).toBe(true);
    expect(sePuedeEmitir(pagada(estado), "on")).toBe(true);
  }
  expect(sePuedeEmitir(pagada("SENT"), "dry-run")).toBe(false);
  expect(sePuedeEmitir(pagada("REJECTED"), "dry-run")).toBe(false);
  expect(sePuedeEmitir(pagada("SENT"), "on")).toBe(true);
  expect(sePuedeEmitir(pagada("REJECTED"), "on")).toBe(true);
  expect(sePuedeEmitir(pagada("ACCEPTED"), "on")).toBe(false);
  expect(sePuedeEmitir(pagada("RARO"), "on")).toBe(false);
  expect(sePuedeEmitir({ status: "PENDING", sunatStatus: null }, "on")).toBe(false);
  expect(sePuedeEmitir({ status: "VOID", sunatStatus: null }, "on")).toBe(false);
});

it("T5-5b: cómo quedó la factura después de emitir: aceptada, enviada y prueba son éxito; el resto no se emitió", () => {
  const f = (over: Partial<FacturaSaas>) =>
    ({ number: "PW-000103", sunatStatus: null, sunatSeries: null, sunatNumber: null, sunatError: null, sunatRetryable: null, ...over }) as FacturaSaas;
  expect(resultadoEmision(f({ sunatStatus: "ACCEPTED", sunatSeries: "F002", sunatNumber: "00000017" }))).toEqual({
    ok: true,
    texto: "Factura PW-000103: aceptada · F002-00000017",
  });
  expect(resultadoEmision(f({ sunatStatus: "SENT" }))).toEqual({ ok: true, texto: "Factura PW-000103 enviada: falta la respuesta de SUNAT" });
  expect(resultadoEmision(f({ sunatStatus: "DRY_RUN" })).ok).toBe(true);
  expect(resultadoEmision(f({ sunatStatus: "MISSING_DATA", sunatError: "FALTA_NOMBRE: La empresa no tiene nombre." }))).toEqual({
    ok: false,
    texto: "No se emitió: faltan datos (la empresa no tiene nombre). Corregí los datos del cliente y volvé a emitirla.",
  });
  expect(resultadoEmision(f({ sunatStatus: "REJECTED", sunatRetryable: true, sunatError: "SUNAT_UNAVAILABLE: ms-sunat no respondió." })).texto).toBe(
    "No se emitió: ms-sunat no respondió. Se reintenta sola; también podés volver a emitirla.",
  );
  expect(resultadoEmision(f({ sunatStatus: "REJECTED", sunatRetryable: false, sunatError: "SUNAT_REJECTED: SUNAT rechazó el comprobante." }))).toEqual({
    ok: false,
    texto: "Quedó rechazada: SUNAT rechazó el comprobante. Revisá el motivo antes de volver a emitirla.",
  });
  // El estado no cambió (ms-company no respondió): no se emitió.
  expect(resultadoEmision(f({ sunatStatus: "NOT_SENT", sunatError: "EMPRESA_NO_DISPONIBLE: ms-company no respondió." }))).toEqual({
    ok: false,
    texto: "No se emitió: ms-company no respondió. Probá de nuevo en unos minutos.",
  });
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

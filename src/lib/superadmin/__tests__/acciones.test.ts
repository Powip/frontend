/**
 * Tests: reglas puras de las acciones de cobro del superadmin (FEAT-37 tanda 2).
 */
import { coberturaManual, DURACION_PLAN_DIAS, MEDIOS, mensajeError } from "../acciones";

function errorConRespuesta(status: number, data: unknown) {
  return Object.assign(new Error("Request failed"), { isAxiosError: true, response: { status, data } });
}

describe("coberturaManual", () => {
  it("un pago antes del vencimiento cubre desde el día siguiente al fin", () => {
    expect(coberturaManual("2026-12-12", "2026-12-10", 30)).toEqual({ from: "2026-12-13", until: "2027-01-11" });
  });

  it("un pago el mismo día del vencimiento también es anticipado", () => {
    expect(coberturaManual("2026-12-12", "2026-12-12", 30)).toEqual({ from: "2026-12-13", until: "2027-01-11" });
  });

  it("un pago atrasado cubre desde el día del pago", () => {
    expect(coberturaManual("2026-11-30", "2026-12-10", 30)).toEqual({ from: "2026-12-10", until: "2027-01-09" });
  });

  it("sin fin cubre desde el pago", () => {
    expect(coberturaManual(null, "2026-12-02", 30)).toEqual({ from: "2026-12-02", until: "2027-01-01" });
  });

  it("la E1 opera planes mensuales", () => {
    expect(DURACION_PLAN_DIAS).toBe(30);
  });
});

describe("mensajeError", () => {
  it("FLOW_CHARGING dice cuándo cobra Flow", () => {
    const texto = mensajeError(
      errorConRespuesta(409, { code: "FLOW_CHARGING", details: { nextChargeDate: "2026-12-21" } }),
    );
    expect(texto).toContain("21-12");
    expect(texto).toContain("Flow");
  });

  const conPasarela = (gateway: unknown, fecha: string | null = "2026-12-21") =>
    errorConRespuesta(409, { code: "FLOW_CHARGING", details: { ...(fecha ? { nextChargeDate: fecha } : {}), gateway } });

  it("FLOW_CHARGING con details.gateway SHOPIFY nombra a Shopify", () => {
    expect(mensajeError(conPasarela("SHOPIFY"))).toBe(
      "Este cliente paga con Shopify: Shopify le cobra el 21-12. No se registra a mano.",
    );
  });

  it("FLOW_CHARGING de Shopify sin fecha no inventa un día", () => {
    expect(mensajeError(conPasarela("SHOPIFY", null))).toBe("Este cliente paga con Shopify. No se registra a mano.");
  });

  it("FLOW_CHARGING con details.gateway FLOW, sin él o con un valor raro sigue diciendo Flow", () => {
    const flow = "Este cliente paga con Flow: Flow le cobra el 21-12. No se registra a mano.";
    expect(mensajeError(conPasarela("FLOW"))).toBe(flow);
    expect(mensajeError(conPasarela(undefined))).toBe(flow);
    expect(mensajeError(conPasarela(null))).toBe(flow);
    expect(mensajeError(conPasarela(7))).toBe(flow);
    expect(mensajeError(errorConRespuesta(409, { code: "FLOW_CHARGING", details: { nextChargeDate: "2026-12-21" } }))).toBe(flow);
    expect(mensajeError(errorConRespuesta(409, { code: "FLOW_CHARGING" }))).toBe("Este cliente paga con Flow. No se registra a mano.");
  });

  it("CANCELED_USE_ALTA pide usar Alta", () => {
    expect(mensajeError(errorConRespuesta(409, { code: "CANCELED_USE_ALTA" }))).toContain("dada de baja");
  });

  it("un código desconocido usa el mensaje del backend", () => {
    expect(mensajeError(errorConRespuesta(422, { code: "OTRO", error: "Algo del backend" }))).toBe("Algo del backend");
  });

  it("los errores de Unit Economics tienen su texto", () => {
    const texto = (code: string) => mensajeError(errorConRespuesta(422, { code, error: "Texto del backend" }));
    expect(texto("INVALID_CHANNEL")).toBe("Elegí un canal de la lista");
    expect(texto("PARTNER_CODE_ONLY_REFERRAL")).toBe("El código de partner va solo con Referido / Partner");
    expect(texto("INVALID_AMOUNT")).toBe("Usá un número de 0 o más, con hasta 2 decimales");
    expect(texto("INVALID_PERCENT")).toBe("Usá un porcentaje de 0 a 100");
    expect(texto("MONTH_IN_FUTURE")).toBe("No se pueden cargar supuestos de un mes que no empezó");
    expect(texto("MONTH_NOT_AVAILABLE")).toBe("Ese mes no tiene datos");
  });

  it("sin respuesta es un problema de conexión", () => {
    expect(mensajeError(new Error("Network Error"))).toBe("No se pudo conectar. Probá de nuevo");
  });

  it("un 403 dice que no tiene permiso", () => {
    expect(mensajeError(errorConRespuesta(403, ""))).toContain("permiso");
  });
});

it("los medios de pago son los cinco del backend", () => {
  expect(MEDIOS.map((m) => m.value)).toEqual(["YAPE", "PLIN", "TRANSFERENCIA", "EFECTIVO", "OTRO"]);
  expect(MEDIOS[0].label).toBe("Yape");
});

describe("mensajeError de los add-ons de la pasarela", () => {
  it("FLOW_PAID_ADDON_LATER no nombra a Flow: también vale para Shopify", () => {
    expect(mensajeError(errorConRespuesta(409, { code: "FLOW_PAID_ADDON_LATER" }))).toBe(
      "El add-on pago llega más adelante. Por ahora, solo de cortesía.",
    );
  });

  it("ALREADY_ACTIVE nombra a las dos pasarelas", () => {
    expect(mensajeError(errorConRespuesta(409, { code: "ALREADY_ACTIVE" }))).toBe("Ese add-on ya lo paga con Flow o Shopify.");
  });
});

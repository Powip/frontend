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

  const flowCharging = { code: "FLOW_CHARGING", details: { nextChargeDate: "2026-12-21" } };

  it("FLOW_CHARGING de un cliente de Shopify nombra a Shopify", () => {
    expect(mensajeError(errorConRespuesta(409, flowCharging), "SHOPIFY")).toBe(
      "Este cliente paga con Shopify: Shopify le cobra el 21-12. No se registra a mano.",
    );
  });

  it("FLOW_CHARGING de Shopify sin fecha no inventa un día", () => {
    expect(mensajeError(errorConRespuesta(409, { code: "FLOW_CHARGING" }), "SHOPIFY")).toBe(
      "Este cliente paga con Shopify. No se registra a mano.",
    );
  });

  it("FLOW_CHARGING sigue diciendo Flow con Flow, con otra pasarela o sin saber cuál", () => {
    const flow = "Este cliente paga con Flow: Flow le cobra el 21-12. No se registra a mano.";
    expect(mensajeError(errorConRespuesta(409, flowCharging), "FLOW")).toBe(flow);
    expect(mensajeError(errorConRespuesta(409, flowCharging), "MANUAL")).toBe(flow);
    expect(mensajeError(errorConRespuesta(409, flowCharging), null)).toBe(flow);
    expect(mensajeError(errorConRespuesta(409, flowCharging))).toBe(flow);
    expect(mensajeError(errorConRespuesta(409, { code: "FLOW_CHARGING" }))).toBe("Este cliente paga con Flow. No se registra a mano.");
  });

  it("CANCELED_USE_ALTA pide usar Alta", () => {
    expect(mensajeError(errorConRespuesta(409, { code: "CANCELED_USE_ALTA" }))).toContain("dada de baja");
  });

  it("un código desconocido usa el mensaje del backend", () => {
    expect(mensajeError(errorConRespuesta(422, { code: "OTRO", error: "Algo del backend" }))).toBe("Algo del backend");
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

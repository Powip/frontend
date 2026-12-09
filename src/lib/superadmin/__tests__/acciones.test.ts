/**
 * Tests: reglas puras de las acciones de cobro del superadmin (FEAT-37 tanda 2).
 */
import { coberturaManual, DURACION_PLAN_DIAS, esIncierto, MEDIOS, mensajeError } from "../acciones";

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

// FEAT-37 E2: alta completa. ms-auth contesta {code, message, details?}; ms-subscription {code, error, details?}.
describe("mensajeError del alta completa", () => {
  const auth = (status: number, code: string, details?: Record<string, unknown>) =>
    errorConRespuesta(status, { code, message: "Texto de ms-auth que no se muestra", ...(details ? { details } : {}) });
  const subs = (status: number, code: string, details?: Record<string, unknown>) =>
    errorConRespuesta(status, { code, error: "Texto de ms-subscription que no se muestra", ...(details ? { details } : {}) });

  it("mensajeDeAuthUsaMessage: sin texto propio para el código, se muestra el message de ms-auth", () => {
    expect(mensajeError(errorConRespuesta(500, { code: "OTRO_DE_AUTH", message: "Algo de ms-auth" }))).toBe(
      "Algo de ms-auth",
    );
  });

  it("mensajeDeAuthUsaMessage: el message tiene prioridad sobre error y acepta la lista de Nest", () => {
    expect(mensajeError(errorConRespuesta(400, { message: "Dato inválido", error: "Bad Request" }))).toBe("Dato inválido");
    expect(
      mensajeError(errorConRespuesta(400, { message: ["name should not be empty", "phone must be a string"], error: "Bad Request" })),
    ).toBe("name should not be empty");
  });

  it("mensajeDeAuthUsaMessage: la validación 400 de ms-auth ({campo: mensaje}) muestra el primer mensaje", () => {
    expect(
      mensajeError(errorConRespuesta(400, { email: "Email invalido.", firstName: "Nombre es obligatorio." })),
    ).toBe("Email invalido.");
  });

  it("un 400 con cuerpo vacío o sin textos sigue siendo el error genérico", () => {
    expect(mensajeError(errorConRespuesta(400, {}))).toBe("No se pudo guardar (error 400).");
    expect(mensajeError(errorConRespuesta(400, { campo: 3 }))).toBe("No se pudo guardar (error 400).");
  });

  it("cada código del contrato tiene su texto (no cae al texto del backend)", () => {
    const codigos: [number, string, (s: number, c: string) => unknown][] = [
      [400, "QUERY_TOO_SHORT", auth],
      [404, "USER_NOT_FOUND", auth],
      [409, "HAS_COMPANY", auth],
      [409, "PROTECTED_ROLE", auth],
      [409, "ACCOUNT_DISABLED", auth],
      [400, "EMAIL_DOMAIN_NO_MAIL", auth],
      [409, "DOCUMENT_IN_USE", auth],
      [409, "EMAIL_IN_USE", auth],
      [409, "REQUEST_ID_REUSED", auth],
      [429, "TOO_SOON", auth],
      [502, "EMAIL_SEND_FAILED", auth],
      [409, "ALREADY_HAS_PLAN", subs],
      [422, "ANNUAL_NOT_SUPPORTED", subs],
      [422, "COURTESY_REQUIRED", subs],
      [422, "ACQUISITION_REQUIRED", subs],
      [422, "START_DATE_OUT_OF_RANGE", subs],
      [422, "DUPLICATE_ADDON", subs],
      [422, "PAID_ON_OUT_OF_RANGE", subs],
      [422, "END_DATE_OUT_OF_RANGE", subs],
    ];
    for (const [status, code, hacer] of codigos) {
      const texto = mensajeError(hacer(status, code));
      expect(texto).not.toContain("no se muestra");
      expect(texto.length).toBeGreaterThan(10);
    }
  });

  it("los textos fijos del alta", () => {
    expect(mensajeError(auth(409, "ACCOUNT_DISABLED", { userId: "u-1" }))).toBe(
      "La cuenta está desactivada. Reactivala en Usuarios",
    );
    expect(mensajeError(auth(502, "EMAIL_SEND_FAILED"))).toBe("No se pudo mandar el correo. Probá de nuevo");
    expect(mensajeError(auth(429, "TOO_SOON", { retryAfterSeconds: 42 }))).toBe("Esperá un minuto antes de volver a mandarlo");
    expect(mensajeError(auth(409, "HAS_COMPANY"))).toContain("ya tiene una empresa");
    expect(mensajeError(auth(409, "PROTECTED_ROLE"))).toContain("rol");
    expect(mensajeError(auth(400, "EMAIL_DOMAIN_NO_MAIL"))).toContain("correo");
    expect(mensajeError(subs(422, "ANNUAL_NOT_SUPPORTED"))).toContain("anuales");
    expect(mensajeError(subs(422, "COURTESY_REQUIRED"))).toContain("cortesía");
    expect(mensajeError(subs(422, "ACQUISITION_REQUIRED"))).toContain("por dónde llegó");
  });

  it("un 429 sin código (la respuesta no es la de ms-auth) también pide esperar un minuto", () => {
    const esperar = "Esperá un minuto antes de volver a mandarlo";
    expect(mensajeError(errorConRespuesta(429, {}))).toBe(esperar);
    expect(mensajeError(errorConRespuesta(429, { message: "Too Many Requests" }))).toBe(esperar);
  });

  it("documentoUsadoDiceSiTieneEmpresa: el 409 de documento dice si la otra cuenta tiene empresa", () => {
    const con = mensajeError(auth(409, "DOCUMENT_IN_USE", { userId: "u-1", hasCompany: true }));
    const sin = mensajeError(auth(409, "DOCUMENT_IN_USE", { userId: "u-1", hasCompany: false }));
    expect(con).toContain("documento");
    expect(con).toContain("ya tiene una empresa");
    expect(sin).toContain("documento");
    expect(sin).toContain("sin empresa");
    expect(con).not.toBe(sin);
  });

  it("documentoUsadoDiceSiTieneEmpresa: lo mismo con el correo", () => {
    const con = mensajeError(auth(409, "EMAIL_IN_USE", { userId: "u-1", hasCompany: true }));
    const sin = mensajeError(auth(409, "EMAIL_IN_USE", { userId: "u-1", hasCompany: false }));
    expect(con).toContain("correo");
    expect(con).toContain("ya tiene una empresa");
    expect(sin).toContain("correo");
    expect(sin).toContain("sin empresa");
  });

  it("documentoUsadoDiceSiTieneEmpresa: sin details (choque entre dos altas a la vez) no inventa nada", () => {
    const texto = mensajeError(auth(409, "DOCUMENT_IN_USE"));
    expect(texto).toContain("documento");
    expect(texto).not.toContain("sin empresa");
    expect(texto).not.toContain("ya tiene una empresa");
  });

  it("yaTienePlanDiceCual: dice con qué pasarela ya tiene plan", () => {
    expect(mensajeError(subs(409, "ALREADY_HAS_PLAN", { subscriptionId: "s-1", gateway: "FLOW" }))).toContain("Flow");
    expect(mensajeError(subs(409, "ALREADY_HAS_PLAN", { subscriptionId: "s-1", gateway: "MANUAL" }))).toContain("manual");
    expect(mensajeError(subs(409, "ALREADY_HAS_PLAN", { subscriptionId: "s-1", gateway: "SHOPIFY" }))).toContain("Shopify");
    expect(mensajeError(subs(409, "ALREADY_HAS_PLAN", { subscriptionId: "s-1", gateway: "MERCADOPAGO" }))).toContain(
      "Mercado Pago",
    );
  });

  it("yaTienePlanDiceCual: sin gateway conocido igual avisa que ya tiene plan", () => {
    expect(mensajeError(subs(409, "ALREADY_HAS_PLAN"))).toContain("ya tiene un plan");
    expect(mensajeError(subs(409, "ALREADY_HAS_PLAN", { gateway: "OTRA" }))).toContain("ya tiene un plan");
  });

  it("END_DATE_OUT_OF_RANGE cambia de sentido según el alta: con pago, el plan ya habría vencido; con cortesía, la fecha; en Extender, el nuevo fin", () => {
    const error = subs(422, "END_DATE_OUT_OF_RANGE");
    expect(mensajeError(error)).toContain("nuevo fin");
    expect(mensajeError(error, "alta", "pago")).toBe("El plan ya habría vencido: elegí una fecha de inicio más reciente.");
    expect(mensajeError(error, "alta", "cortesia")).toContain("cortesía");
    // Sin saber cómo entra, el alta mantiene el texto de la cortesía (nunca el de «Extender»).
    expect(mensajeError(error, "alta")).toContain("cortesía");
    expect(mensajeError(subs(422, "PAID_ON_OUT_OF_RANGE"), "alta", "pago")).toContain("pago");
  });

  it("los 401 y 403 del alta siguen siendo sesión y permiso", () => {
    expect(mensajeError(errorConRespuesta(401, { message: "Unauthorized" }))).toBe("La sesión venció. Volvé a entrar.");
    expect(mensajeError(errorConRespuesta(403, { error: "Access Denied", message: "No tienes permisos suficientes" }))).toBe(
      "No tenés permiso para esta acción.",
    );
  });
});

describe("esIncierto", () => {
  it("sin respuesta o con un 5xx el pedido pudo haberse guardado", () => {
    expect(esIncierto(new Error("Network Error"))).toBe(true);
    expect(esIncierto(errorConRespuesta(504, {}))).toBe(true);
  });

  it("un 4xx es una respuesta clara", () => {
    expect(esIncierto(errorConRespuesta(409, { code: "HAS_COMPANY" }))).toBe(false);
  });

  it("EMAIL_SEND_FAILED (502) no es incierto: ms-auth no registró nada y se puede reintentar", () => {
    expect(esIncierto(errorConRespuesta(502, { code: "EMAIL_SEND_FAILED" }))).toBe(false);
  });
});

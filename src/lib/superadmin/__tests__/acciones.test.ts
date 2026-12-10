/**
 * Tests: reglas puras de las acciones de cobro del superadmin (FEAT-37 tanda 2).
 */
import {
  campoDeError,
  type ContextoError,
  codigoDeError,
  coberturaManual,
  DURACION_PLAN_DIAS,
  esIncierto,
  esRevisionDeFlow,
  esRutaInexistente,
  FLOW_NO_DESHACE_BAJA,
  MEDIOS,
  mensajeError,
  nombreCoincide,
  pasosQueFaltan,
  revisionDeFlow,
} from "../acciones";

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
      [422, "EXTRA_CANNOT_RENEW", subs],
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
    // T5-3: el alta acepta anuales; un pago extra no renueva.
    expect(mensajeError(subs(422, "EXTRA_CANNOT_RENEW"))).toContain("Un pago extra no renueva");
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

it("esIncierto: FLOW_ERROR y FLOW_REVIEW_NEEDED nunca se reintentan con un requestId nuevo, así que son inciertos", () => {
  // 502: Flow pudo haber aplicado el cambio. «Reintentar» conserva el requestId y los campos quedan bloqueados.
  expect(esIncierto(errorConRespuesta(502, { code: "FLOW_ERROR", error: "x" }))).toBe(true);
  // 409: no es un 5xx, pero una llamada anterior pudo haber llegado a Flow.
  expect(esIncierto(errorConRespuesta(409, { code: "FLOW_REVIEW_NEEDED", error: "x" }))).toBe(true);
  // Los demás 409 del contrato son una respuesta clara.
  for (const code of ["SUBSCRIPTION_ENDED", "FLOW_CHARGING", "NO_END_DATE", "SAME_PLAN", "PENDING_INVOICE", "FLOW_PLAN_UNKNOWN"]) {
    expect(esIncierto(errorConRespuesta(409, { code }))).toBe(false);
  }
});

it("esIncierto: COMPANY_UNAVAILABLE (503) no tocó nada, se puede volver a intentar", () => {
  expect(esIncierto(errorConRespuesta(503, { code: "COMPANY_UNAVAILABLE" }))).toBe(false);
});

describe("nombreCoincide", () => {
  it("nombreCoincideIgnoraMayusculasYEspacios: mayúsculas, espacios de más y de los bordes", () => {
    expect(nombreCoincide("Tienda Demo", "Tienda Demo")).toBe(true);
    expect(nombreCoincide("tienda demo", "TIENDA DEMO")).toBe(true);
    expect(nombreCoincide("  Tienda   Demo  ", "Tienda Demo")).toBe(true);
    expect(nombreCoincide("Tienda\t\nDemo", "Tienda Demo")).toBe(true);
    expect(nombreCoincide("Ñandú", "ñANDÚ")).toBe(true);
  });

  it("nombreCoincideIgnoraMayusculasYEspacios: todo espacio Unicode, también el NBSP, vale como un espacio", () => {
    expect(nombreCoincide("Tienda\u00a0Demo", "Tienda Demo")).toBe(true);
    expect(nombreCoincide("\u00a0Tienda\u00a0\u00a0Demo\u00a0", "Tienda Demo")).toBe(true);
    expect(nombreCoincide("Tienda\u2003Demo", "Tienda Demo")).toBe(true);
    expect(nombreCoincide("Tienda\u3000Demo", "Tienda Demo")).toBe(true);
    expect(nombreCoincide("Tienda\u202fDemo", "Tienda Demo")).toBe(true);
    expect(nombreCoincide("Tienda\u0085Demo", "Tienda Demo")).toBe(true);
    expect(nombreCoincide("Tienda Demo", "Tienda\u00a0\u00a0Demo")).toBe(true);
  });

  it("nombreCoincideIgnoraMayusculasYEspacios: normaliza a NFC (la tilde suelta es la misma letra)", () => {
    expect(nombreCoincide("Cafe\u0301 Sur", "Caf\u00e9 Sur")).toBe(true);
    expect(nombreCoincide("Caf\u00e9 Sur", "Cafe\u0301 Sur")).toBe(true);
  });

  it("nombreCoincideIgnoraMayusculasYEspacios: igual que el backend, solo cuenta como espacio lo que él cuenta", () => {
    // Java \s con UNICODE_CHARACTER_CLASS no incluye el espacio de ancho cero ni el BOM, aunque el \s de JS sí el BOM.
    expect(nombreCoincide("Tienda\u200bDemo", "Tienda Demo")).toBe(false);
    expect(nombreCoincide("Tienda\ufeffDemo", "Tienda Demo")).toBe(false);
    expect(nombreCoincide("TiendaDemo", "Tienda Demo")).toBe(false);
    // En los bordes: `strip` de Java recorta los separadores 0x1C a 0x1F, pero no el BOM (el `trim` de JS sí lo recorta).
    expect(nombreCoincide("\u001fTienda Demo\u001c", "Tienda Demo")).toBe(true);
    expect(nombreCoincide("\ufeffTienda Demo", "Tienda Demo")).toBe(false);
  });

  it("nombreCoincideIgnoraMayusculasYEspacios: otro nombre, vacío o sin nombre nunca coincide", () => {
    expect(nombreCoincide("Tienda Demo 2", "Tienda Demo")).toBe(false);
    expect(nombreCoincide("Tienda", "Tienda Demo")).toBe(false);
    expect(nombreCoincide("", "Tienda Demo")).toBe(false);
    expect(nombreCoincide("   \u00a0 ", "Tienda Demo")).toBe(false);
    expect(nombreCoincide("", "")).toBe(false);
    expect(nombreCoincide("   ", "  ")).toBe(false);
    expect(nombreCoincide("Tienda Demo", "")).toBe(false);
    expect(nombreCoincide("Tienda Demo", null)).toBe(false);
    expect(nombreCoincide("Tienda Demo", undefined)).toBe(false);
  });
});

// FEAT-37 E3: cambio de plan, bajas y cortar ahora. ms-subscription contesta {timestamp, status, code, error, details?}.
describe("mensajeError de plan y bajas", () => {
  const subs = (status: number, code: string, details?: Record<string, unknown>) =>
    errorConRespuesta(status, { code, error: "Texto del backend que no se muestra", ...(details ? { details } : {}) });
  const texto = (status: number, code: string, details?: Record<string, unknown>, contexto: ContextoError = "plan") =>
    mensajeError(subs(status, code, details), contexto);

  it("cada código de las rutas de E3 tiene su texto en español (no cae al texto del backend)", () => {
    const codigos: [number, string][] = [
      [409, "SUBSCRIPTION_ENDED"],
      [409, "SUBSCRIPTION_CANCELING"],
      [409, "GATEWAY_NOT_SUPPORTED"],
      [409, "NOT_PAYABLE"],
      [409, "NO_FLOW_SUBSCRIPTION"],
      [409, "SAME_PLAN"],
      [409, "PENDING_INVOICE"],
      [409, "REQUEST_ID_REUSED"],
      [409, "SCHEDULED_DUE"],
      [409, "FLOW_PLAN_UNKNOWN"],
      [409, "FLOW_REVIEW_NEEDED"],
      [409, "FLOW_CHARGING"],
      [409, "NO_PENDING_CHANGE"],
      [409, "NO_END_DATE"],
      [409, "FLOW_CANNOT_UNDO"],
      [409, "NO_CANCEL_SCHEDULED"],
      [409, "ADDON_ALREADY_ACTIVE"],
      [422, "PLAN_NOT_AVAILABLE"],
      [422, "PAID_ON_OUT_OF_RANGE"],
      [422, "NOT_FOR_FLOW"],
      [422, "COMPANY_MISMATCH"],
      [422, "CONFIRMATION_MISMATCH"],
      [422, "UNTIL_NOT_FOR_FLOW"],
      [422, "ADDON_NOT_AVAILABLE"],
      [503, "COMPANY_UNAVAILABLE"],
      [502, "FLOW_ERROR"],
      [400, "VALIDATION_ERROR"],
    ];
    for (const contexto of ["plan", "baja"] as const) {
      for (const [status, code] of codigos) {
        const mensaje = texto(status, code, undefined, contexto);
        expect(mensaje).not.toContain("no se muestra");
        expect(mensaje).not.toContain("Esta acción todavía no está disponible");
        expect(mensaje.length).toBeGreaterThan(15);
        // Sin código ni jerga: nada de nombres de código en el texto para la persona.
        expect(mensaje).not.toMatch(/[A-Z]{3,}_[A-Z_]+/);
      }
    }
  });

  it("textos que piden una acción concreta", () => {
    expect(texto(409, "SUBSCRIPTION_ENDED")).toBe("La suscripción ya terminó. Para que vuelva, hacé un alta nueva.");
    expect(texto(409, "SAME_PLAN")).toBe("Ya está en ese plan: elegí otro.");
    expect(texto(422, "CONFIRMATION_MISMATCH")).toContain("no coincide");
    expect(texto(422, "COMPANY_MISMATCH")).toContain("empresa");
    expect(texto(503, "COMPANY_UNAVAILABLE")).toContain("No se tocó nada");
    expect(texto(422, "NOT_FOR_FLOW")).toContain("Flow");
    expect(texto(409, "NO_CANCEL_SCHEDULED")).toContain("baja programada");
  });

  it("FLOW_CANNOT_UNDO usa el texto fijo del diseño, el mismo de la ficha", () => {
    expect(FLOW_NO_DESHACE_BAJA).toBe("Flow no permite deshacer una baja: para volver, el cliente se pasa a Flow de nuevo");
    expect(texto(409, "FLOW_CANNOT_UNDO", undefined, "baja")).toBe(FLOW_NO_DESHACE_BAJA);
    // Y es el mismo sin importar el contexto.
    expect(texto(409, "FLOW_CANNOT_UNDO", undefined, "plan")).toBe(FLOW_NO_DESHACE_BAJA);
    expect(mensajeError(subs(409, "FLOW_CANNOT_UNDO"))).toBe(FLOW_NO_DESHACE_BAJA);
  });

  // Hoy en Lima: 2026-12-10 (15:00 UTC son las 10:00 allá).
  describe("FLOW_CHARGING al cambiar el plan según la fecha del cobro", () => {
    const plan = (details?: Record<string, unknown>) => texto(409, "FLOW_CHARGING", details, "plan");
    beforeEach(() => {
      jest.useFakeTimers({ now: new Date("2026-12-10T15:00:00Z") });
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it("con el cobro por venir dice que hay otra suscripción de Flow y cuándo cobra", () => {
      expect(plan({ subscriptionId: "s-9", nextChargeDate: "2026-12-21" })).toBe(
        "Hay otra suscripción de Flow de este cliente que cobra el 21-12: no se cambia el plan desde acá hasta que ese cobro se resuelva.",
      );
    });

    it("con el cobro hoy dice lo mismo, sin pedir que lo revise en Flow", () => {
      const mensaje = plan({ nextChargeDate: "2026-12-10" });
      expect(mensaje).toBe(
        "Hay otra suscripción de Flow de este cliente que cobra el 10-12: no se cambia el plan desde acá hasta que ese cobro se resuelva.",
      );
      expect(mensaje).not.toContain("revisalo en Flow");
    });

    it("con el cobro ya pasado suma que lo revise en Flow si no entró", () => {
      expect(plan({ nextChargeDate: "2026-12-05" })).toBe(
        "Hay otra suscripción de Flow de este cliente que cobra el 05-12: no se cambia el plan desde acá hasta que ese cobro se resuelva. Si el cobro no entró, revisalo en Flow",
      );
    });

    it("sin fecha no inventa una", () => {
      expect(plan()).toBe(
        "Hay otra suscripción de Flow de este cliente por cobrar: no se cambia el plan desde acá hasta que ese cobro se resuelva.",
      );
    });

    it("no habla de dar de baja ni de esperar el pago de la programada", () => {
      for (const nextChargeDate of ["2026-12-21", "2026-12-10", "2026-12-05"]) {
        const mensaje = plan({ nextChargeDate });
        expect(mensaje).not.toContain("baja");
        expect(mensaje).not.toContain("Esperá");
      }
    });
  });

  describe("FLOW_CHARGING al dar de baja o cortar ahora según la fecha del cobro", () => {
    const baja = (details?: Record<string, unknown>) => texto(409, "FLOW_CHARGING", details, "baja");
    beforeEach(() => {
      jest.useFakeTimers({ now: new Date("2026-12-10T15:00:00Z") });
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it("con la fecha futura es otra Flow que sigue cobrando: no se da de baja hasta resolverla", () => {
      const mensaje = baja({ subscriptionId: "s-9", nextChargeDate: "2026-12-21" });
      expect(mensaje).toBe(
        "Este cliente tiene otra suscripción de Flow que cobra el 21-12: no se da de baja desde acá hasta resolverla",
      );
      // Mañana también es futuro.
      expect(baja({ nextChargeDate: "2026-12-11" })).toContain("cobra el 11-12");
      expect(mensaje).not.toContain("Esperá");
    });

    it("con el cobro hoy dice que Flow está cobrando y que hay que esperar el pago", () => {
      expect(baja({ subscriptionId: "s-9", nextChargeDate: "2026-12-10" })).toBe(
        "Flow está cobrando hoy la suscripción programada. Esperá a que entre el pago y hacelo sobre la suscripción nueva",
      );
    });

    it("con el cobro ya pasado no pide esperar: el cobro no se confirmó y hay que mirar en Flow", () => {
      const mensaje = baja({ subscriptionId: "s-9", nextChargeDate: "2026-12-05" });
      expect(mensaje).toBe(
        "El primer cobro de Flow del 05-12 no se confirmó. Revisalo en Flow antes de dar de baja: si el cobro fue rechazado, hay que cancelar esa suscripción en Flow y avisar para limpiarla",
      );
      expect(mensaje).not.toContain("Esperá");
    });

    it("sin fecha no inventa una ni pide esperar un pago", () => {
      const mensaje = baja();
      expect(mensaje).toBe("Este cliente tiene otra suscripción de Flow por cobrar: no se da de baja desde acá hasta resolverla");
      expect(mensaje).not.toContain("Esperá");
    });

    it("la fecha se compara con el día de Lima, no con el de UTC", () => {
      // 02:00 UTC del 11-12 son las 21:00 del 10-12 en Lima: el 10-12 sigue siendo «hoy».
      jest.setSystemTime(new Date("2026-12-11T02:00:00Z"));
      expect(baja({ nextChargeDate: "2026-12-10" })).toContain("cobrando hoy");
      expect(baja({ nextChargeDate: "2026-12-09" })).toContain("no se confirmó");
    });
  });

  it("SCHEDULED_DUE no afirma que el cobro es hoy: la fecha puede haber pasado", () => {
    const mensaje = texto(409, "SCHEDULED_DUE");
    expect(mensaje).toBe(
      "El primer cobro de la suscripción programada ya llegó (hoy o antes). Si entró, cambiá el plan sobre la suscripción nueva; si no entró, revisalo en Flow.",
    );
    expect(mensaje).not.toContain("es hoy");
  });

  it("PENDING_INVOICE pide cerrar y abrir un diálogo nuevo, no reintentar en el mismo", () => {
    const mensaje = texto(409, "PENDING_INVOICE");
    expect(mensaje).toBe(
      "Flow tiene un cobro pendiente de esta suscripción. Cuando se pague, cerrá esta ventana y volvé a abrirla para intentarlo de nuevo.",
    );
    expect(mensaje).not.toContain("volvé a intentarlo");
  });

  it("FLOW_CHARGING sin contexto (E1) conserva el texto de «Registrar pago»", () => {
    expect(mensajeError(subs(409, "FLOW_CHARGING", { nextChargeDate: "2026-12-21" }))).toBe(
      "Este cliente paga con Flow: Flow le cobra el 21-12. No se registra a mano.",
    );
  });

  it("NO_END_DATE dice que hay que revisarla a mano", () => {
    const mensaje = texto(409, "NO_END_DATE");
    expect(mensaje).toContain("no tiene fecha de fin");
    expect(mensaje).toContain("a mano");
  });

  it("FLOW_REVIEW_NEEDED: Flow pudo haberlo aplicado, hay que mirar en Flow antes de volver a intentar", () => {
    const mensaje = texto(409, "FLOW_REVIEW_NEEDED", { subscriptionId: "s-1", subscriptionFlowId: "sus_demo1" });
    expect(mensaje).toContain("Flow pudo haber aplicado");
    expect(mensaje).toContain("Revisá en Flow");
    expect(mensaje).toContain("antes de volver a intentar");
    // Es el mismo para todas las rutas y no depende del contexto.
    expect(mensajeError(subs(409, "FLOW_REVIEW_NEEDED"))).toBe(mensaje);
  });

  it("FLOW_ERROR: Flow no respondió bien", () => {
    expect(texto(502, "FLOW_ERROR")).toContain("Flow no respondió bien");
  });

  it("un 404 sin código se lee por el estado, con el texto de que no se encontró", () => {
    for (const contexto of ["plan", "baja"] as const) {
      const mensaje = mensajeError(errorConRespuesta(404, { status: 404, error: "Plan no encontrado con id: 123" }), contexto);
      expect(mensaje).toContain("No se encontró");
      expect(mensaje).not.toContain("123");
      expect(mensajeError(errorConRespuesta(404, {}), contexto)).toContain("No se encontró");
    }
    // Sin contexto (E1) queda el texto del backend.
    expect(mensajeError(errorConRespuesta(404, { status: 404, error: "Suscripción no encontrada" }))).toBe("Suscripción no encontrada");
  });

  it("un 500 genérico se muestra como error genérico", () => {
    expect(mensajeError(errorConRespuesta(500, {}), "plan")).toBe("No se pudo guardar (error 500).");
    expect(mensajeError(errorConRespuesta(500, {}), "baja")).toBe("No se pudo guardar (error 500).");
  });
});

describe("revisionDeFlow", () => {
  const revision = (details?: unknown) =>
    errorConRespuesta(409, { code: "FLOW_REVIEW_NEEDED", error: "x", ...(details === undefined ? {} : { details }) });

  it("esRevisionDeFlow solo es cierto con ese código", () => {
    expect(esRevisionDeFlow(revision())).toBe(true);
    expect(esRevisionDeFlow(errorConRespuesta(409, { code: "FLOW_CHARGING" }))).toBe(false);
    expect(esRevisionDeFlow(errorConRespuesta(502, { code: "FLOW_ERROR" }))).toBe(false);
    expect(esRevisionDeFlow(new Error("Network Error"))).toBe(false);
    expect(esRevisionDeFlow(null)).toBe(false);
  });

  it("cambiar plan: el id de Flow y el plan al que iba", () => {
    expect(revisionDeFlow(revision({ subscriptionId: "s-1", subscriptionFlowId: "sus_demo1", toPlan: "Medium" }))).toEqual({
      subscriptionFlowId: "sus_demo1",
      scheduledFlowIds: [],
      extraRucFlowIds: [],
      toPlan: "Medium",
      addOnCode: null,
      ids: ["sus_demo1"],
    });
  });

  it("deshacer el cambio: solo el id de Flow", () => {
    expect(revisionDeFlow(revision({ subscriptionId: "s-1", subscriptionFlowId: "sus_demo1" }))?.ids).toEqual(["sus_demo1"]);
  });

  it("baja y cortar ahora: la suscripción, las Flow programadas y las de los RUC extra", () => {
    const r = revisionDeFlow(
      revision({
        subscriptionId: "s-1",
        subscriptionFlowId: "sus_demo1",
        scheduledFlowIds: ["sus_prog1", "sus_prog2"],
        extraRucs: [
          { id: "r-1", flowSubscriptionId: "sus_ruc1" },
          { id: "r-2", flowSubscriptionId: null },
          { id: "r-3", flowSubscriptionId: "sus_ruc3" },
        ],
      }),
    );
    expect(r?.subscriptionFlowId).toBe("sus_demo1");
    expect(r?.scheduledFlowIds).toEqual(["sus_prog1", "sus_prog2"]);
    expect(r?.extraRucFlowIds).toEqual(["sus_ruc1", "sus_ruc3"]);
    expect(r?.ids).toEqual(["sus_demo1", "sus_prog1", "sus_prog2", "sus_ruc1", "sus_ruc3"]);
  });

  it("add-ons: el código del add-on", () => {
    const r = revisionDeFlow(revision({ subscriptionId: "s-1", addOnId: "a-1", addOnCode: "demo-addon" }));
    expect(r?.addOnCode).toBe("demo-addon");
    expect(r?.ids).toEqual([]);
  });

  it("sin details no se rompe: devuelve la revisión sin ids, para que el diálogo igual avise", () => {
    expect(revisionDeFlow(revision())).toEqual({
      subscriptionFlowId: null,
      scheduledFlowIds: [],
      extraRucFlowIds: [],
      toPlan: null,
      addOnCode: null,
      ids: [],
    });
    expect(revisionDeFlow(revision("raro"))?.ids).toEqual([]);
    expect(revisionDeFlow(revision({ scheduledFlowIds: "no-es-lista", extraRucs: [null, 3, {}] }))?.ids).toEqual([]);
  });

  it("no repite ids y acepta ids numéricos", () => {
    const r = revisionDeFlow(revision({ subscriptionFlowId: 4021, scheduledFlowIds: [4021, "4021", "sus_a", "sus_a"] }));
    expect(r?.ids).toEqual(["4021", "sus_a"]);
  });

  it("con cualquier otro error devuelve null", () => {
    expect(revisionDeFlow(errorConRespuesta(502, { code: "FLOW_ERROR" }))).toBeNull();
    expect(revisionDeFlow(new Error("Network Error"))).toBeNull();
  });
});

describe("codigoDeError", () => {
  it("lee el code del cuerpo del error", () => {
    expect(codigoDeError(errorConRespuesta(409, { code: "PENDING_INVOICE", error: "x" }))).toBe("PENDING_INVOICE");
  });

  it("sin respuesta, sin code o con un cuerpo que no es un objeto da null", () => {
    expect(codigoDeError(new Error("Network Error"))).toBeNull();
    expect(codigoDeError(errorConRespuesta(500, {}))).toBeNull();
    expect(codigoDeError(errorConRespuesta(500, "Internal Server Error"))).toBeNull();
    expect(codigoDeError(errorConRespuesta(409, { code: 7 }))).toBeNull();
    expect(codigoDeError(null)).toBeNull();
  });
});

// FEAT-37 T3-4 (FU1): acciones sobre usuarios. ms-auth contesta {code, message, details?}; el contexto "usuario" ajusta
// los códigos que en el alta significan otra cosa (documento repetido, esperá, correo).
describe("mensajeError de las acciones sobre usuarios", () => {
  const auth = (status: number, code: string, details?: Record<string, unknown>, message = "Texto de ms-auth que no se muestra") =>
    errorConRespuesta(status, { code, message, ...(details ? { details } : {}) });
  const usuario = (status: number, code: string, details?: Record<string, unknown>, message?: string) =>
    mensajeError(auth(status, code, details, message), "usuario");

  it("cada código de las cuatro rutas tiene su texto, con o sin contexto", () => {
    const textos: [number, string, string][] = [
      [409, "PROTECTED", "Es una cuenta protegida: no se cambia desde el panel."],
      [409, "SUPERADMIN", "Es superadmin: no se cambia desde el panel."],
      [409, "SELF", "Es tu propia cuenta: no se cambia desde el panel."],
      [409, "OWNER_USE_SUSPEND", "Es el dueño de la empresa: usá Suspender en la ficha de la empresa."],
      [409, "INACTIVE", "La cuenta está desactivada: reactivala primero."],
      [409, "NO_EMAIL", "La cuenta no tiene un correo válido: no se le puede mandar el link."],
      [409, "INTEGRITY_CONFLICT", "No se pudo guardar el cambio por un conflicto con los datos guardados. Recargá y probá de nuevo."],
      [409, "user_write_conflict", "Otra persona cambió esta cuenta mientras tanto: actualizá la lista y probá de nuevo."],
    ];
    for (const [status, code, texto] of textos) {
      expect(mensajeError(auth(status, code))).toBe(texto);
      expect(usuario(status, code)).toBe(texto);
    }
  });

  it("EMAIL_FAILED y EMAIL_SEND_FAILED dicen lo mismo: no se pudo enviar el correo", () => {
    expect(usuario(502, "EMAIL_FAILED")).toBe("No se pudo enviar el correo");
    expect(usuario(502, "EMAIL_SEND_FAILED")).toBe("No se pudo enviar el correo");
    expect(mensajeError(auth(502, "EMAIL_FAILED"))).toBe("No se pudo enviar el correo");
    // El alta (E2) conserva su texto de siempre.
    expect(mensajeError(auth(502, "EMAIL_SEND_FAILED"))).toBe("No se pudo mandar el correo. Probá de nuevo");
  });

  it("TOO_SOON dice los segundos que faltan; sin ellos, un minuto", () => {
    expect(usuario(429, "TOO_SOON", { retryAfterSeconds: 42 })).toBe("Esperá 42 s");
    expect(usuario(429, "TOO_SOON", { retryAfterSeconds: 41.2 })).toBe("Esperá 42 s");
    expect(usuario(429, "TOO_SOON")).toBe("Esperá un minuto antes de volver a mandarlo");
    expect(usuario(429, "TOO_SOON", { retryAfterSeconds: "pronto" })).toBe("Esperá un minuto antes de volver a mandarlo");
    expect(usuario(429, "TOO_SOON", { retryAfterSeconds: 0 })).toBe("Esperá un minuto antes de volver a mandarlo");
    // Un 429 sin el código de ms-auth (por ejemplo, de la puerta de entrada) se lee igual.
    expect(mensajeError(errorConRespuesta(429, {}), "usuario")).toBe("Esperá un minuto antes de volver a mandarlo");
    // En el alta no cambia.
    expect(mensajeError(auth(429, "TOO_SOON", { retryAfterSeconds: 42 }))).toBe("Esperá un minuto antes de volver a mandarlo");
  });

  it("DOCUMENT_IN_USE al editar no manda a usar la cuenta existente: dice que es de otra cuenta", () => {
    const texto = usuario(409, "DOCUMENT_IN_USE");
    expect(texto).toBe("Ya existe otra cuenta con ese documento de identidad");
    expect(texto).not.toContain("buscala");
    // En el alta sigue diciendo si la otra cuenta ya tiene empresa.
    expect(mensajeError(auth(409, "DOCUMENT_IN_USE", { hasCompany: true }))).toContain("ya tiene una empresa");
  });

  it("INVALID_FIELD muestra el texto de ms-auth (dice qué campo y qué pasa) y, sin él, uno genérico", () => {
    expect(usuario(400, "INVALID_FIELD", { field: "name" }, "El nombre no puede quedar en blanco.")).toBe("El nombre no puede quedar en blanco.");
    expect(mensajeError(errorConRespuesta(400, { code: "INVALID_FIELD", details: { field: "name" } }), "usuario")).toBe("Revisá ese dato");
  });

  it("REQUEST_ID_REUSED habla de la acción y USER_NOT_FOUND de la cuenta, no del cliente", () => {
    expect(usuario(409, "REQUEST_ID_REUSED")).toBe("Este envío ya se usó para otra acción: cerrá el diálogo y abrilo de nuevo");
    expect(usuario(404, "USER_NOT_FOUND")).toBe("No se encontró la cuenta: puede que ya no exista. Actualizá la pantalla.");
  });

  it("un 404 sin código no es «la cuenta no existe»: es una acción que todavía no está disponible", () => {
    expect(mensajeError(errorConRespuesta(404, {}), "usuario")).toBe("Esta acción todavía no está disponible.");
    expect(mensajeError(errorConRespuesta(404, "Not Found"), "usuario")).toBe("Esta acción todavía no está disponible.");
    // Con código sigue diciendo que no se encontró la cuenta.
    expect(mensajeError(errorConRespuesta(404, { code: "USER_NOT_FOUND" }), "usuario")).toMatch(/^No se encontró la cuenta/);
  });

  it("ROLE_NOT_ALLOWED muestra el texto del servidor cuando lo trae, y cae al del front si no", () => {
    const delFront =
      "Ese rol no se puede poner desde el panel: tiene que ser uno de la lista, y una cuenta con un rol propio de la empresa se cambia desde la empresa.";
    expect(usuario(422, "ROLE_NOT_ALLOWED", undefined, "La cuenta tiene un rol propio de su empresa.")).toBe(
      "La cuenta tiene un rol propio de su empresa.",
    );
    expect(mensajeError(errorConRespuesta(422, { code: "ROLE_NOT_ALLOWED" }), "usuario")).toBe(delFront);
    expect(mensajeError(errorConRespuesta(422, { code: "ROLE_NOT_ALLOWED", message: "   " }), "usuario")).toBe(delFront);
    // Fuera del contexto «usuario» no cambia: el texto del front.
    expect(mensajeError(auth(422, "ROLE_NOT_ALLOWED", undefined, "Texto del servidor"))).toBe(delFront);
  });

  it("los 401 y 403 siguen siendo sesión y permiso", () => {
    expect(mensajeError(errorConRespuesta(401, {}), "usuario")).toBe("La sesión venció. Volvé a entrar.");
    expect(mensajeError(errorConRespuesta(403, {}), "usuario")).toBe("No tenés permiso para esta acción.");
  });

  it("sin respuesta es un problema de conexión", () => {
    expect(mensajeError(new Error("Network Error"), "usuario")).toBe("No se pudo conectar. Probá de nuevo");
  });

  it("EMAIL_FAILED no es incierto: ms-auth no dejó nada anotado y se reintenta con el mismo requestId", () => {
    expect(esIncierto(errorConRespuesta(502, { code: "EMAIL_FAILED" }))).toBe(false);
    expect(esIncierto(errorConRespuesta(502, { code: "EMAIL_SEND_FAILED" }))).toBe(false);
    // Un 502 de otra cosa (el intermediario, el proveedor) sí es dudoso.
    expect(esIncierto(errorConRespuesta(502, {}))).toBe(true);
    expect(esIncierto(errorConRespuesta(500, { code: "OTRO" }))).toBe(true);
  });

  it("un choque de datos o de lectura no es incierto: no se escribió nada", () => {
    expect(esIncierto(errorConRespuesta(409, { code: "INTEGRITY_CONFLICT" }))).toBe(false);
    expect(esIncierto(errorConRespuesta(409, { code: "user_write_conflict" }))).toBe(false);
  });
});

// El front salió antes que ms-auth: Spring (6.1+) contesta a la ruta que no existe con un 500 del handler de `Exception`.
describe("ruta que falta (el cuerpo real de ms-auth)", () => {
  const rutaFaltante = () =>
    errorConRespuesta(500, {
      error: "Error interno del servidor",
      detail: "No static resource api/v1/auth/admin/users/2f4c6c0e-0000-4000-8000-000000000001/status.",
    });
  const metodoNoSoportado = () =>
    errorConRespuesta(500, { error: "Error interno del servidor", detail: "Request method 'PUT' is not supported" });

  it("esRutaInexistente: el 500 «No static resource», el 500 «Request method '…'» y el 404 sin código", () => {
    expect(esRutaInexistente(rutaFaltante())).toBe(true);
    expect(esRutaInexistente(metodoNoSoportado())).toBe(true);
    expect(esRutaInexistente(errorConRespuesta(404, {}))).toBe(true);
    expect(esRutaInexistente(errorConRespuesta(404, "Not Found"))).toBe(true);
    expect(esRutaInexistente(errorConRespuesta(404, undefined))).toBe(true);
  });

  it("esRutaInexistente: un 500 de verdad, un 404 con código o sin respuesta no lo son", () => {
    expect(esRutaInexistente(errorConRespuesta(500, { error: "Error interno del servidor" }))).toBe(false);
    expect(esRutaInexistente(errorConRespuesta(500, { error: "x", detail: "Connection refused" }))).toBe(false);
    expect(esRutaInexistente(errorConRespuesta(500, { error: "x", detail: 7 }))).toBe(false);
    expect(esRutaInexistente(errorConRespuesta(500, "No static resource x"))).toBe(false);
    // El mismo texto con otro estado no es una ruta que falta.
    expect(esRutaInexistente(errorConRespuesta(502, { detail: "No static resource x" }))).toBe(false);
    expect(esRutaInexistente(errorConRespuesta(404, { code: "USER_NOT_FOUND" }))).toBe(false);
    expect(esRutaInexistente(errorConRespuesta(500, { code: "OTRO", detail: "No static resource x" }))).toBe(false);
    expect(esRutaInexistente(new Error("Network Error"))).toBe(false);
    expect(esRutaInexistente(null)).toBe(false);
  });

  it("no es incierto: nada llegó a ejecutarse, aunque sea un 500", () => {
    expect(esIncierto(rutaFaltante())).toBe(false);
    expect(esIncierto(metodoNoSoportado())).toBe(false);
    expect(esIncierto(errorConRespuesta(404, {}))).toBe(false);
    // Un 500 cualquiera sigue siendo dudoso.
    expect(esIncierto(errorConRespuesta(500, { error: "Error interno del servidor" }))).toBe(true);
    expect(esIncierto(errorConRespuesta(500, { error: "Error interno del servidor", detail: "otra cosa" }))).toBe(true);
  });

  it("el texto es «todavía no está disponible», no el «Error interno del servidor» del cuerpo", () => {
    expect(mensajeError(rutaFaltante(), "usuario")).toBe("Esta acción todavía no está disponible.");
    expect(mensajeError(metodoNoSoportado(), "usuario")).toBe("Esta acción todavía no está disponible.");
    expect(mensajeError(errorConRespuesta(404, {}), "usuario")).toBe("Esta acción todavía no está disponible.");
    // Un 500 de verdad conserva el texto del servidor.
    expect(mensajeError(errorConRespuesta(500, { error: "Error interno del servidor" }), "usuario")).toBe("Error interno del servidor");
  });
});

describe("campoDeError", () => {
  it("INVALID_FIELD apunta al campo que dice ms-auth", () => {
    expect(campoDeError(errorConRespuesta(400, { code: "INVALID_FIELD", details: { field: "phoneNumber" } }))).toBe("phoneNumber");
  });

  it("DOCUMENT_IN_USE apunta al documento", () => {
    expect(campoDeError(errorConRespuesta(409, { code: "DOCUMENT_IN_USE" }))).toBe("identityDocument");
  });

  it("sin campo, con otro código o sin respuesta da null", () => {
    expect(campoDeError(errorConRespuesta(400, { code: "INVALID_FIELD" }))).toBeNull();
    expect(campoDeError(errorConRespuesta(400, { code: "INVALID_FIELD", details: { field: 3 } }))).toBeNull();
    expect(campoDeError(errorConRespuesta(409, { code: "SELF" }))).toBeNull();
    expect(campoDeError(new Error("Network Error"))).toBeNull();
    expect(campoDeError(null)).toBeNull();
  });
});

describe("mensajeError de la Activación (T5-3)", () => {
  const subs = (status: number, code: string, details?: unknown, error = "texto del backend") =>
    errorConRespuesta(status, { status, code, error, ...(details ? { details } : {}) });

  it("CHECKLIST_INCOMPLETE dice qué pasos faltan, con sus nombres", () => {
    const e = subs(409, "CHECKLIST_INCOMPLETE", { missing: ["PAYMENT", "TRAINING"], steps: {} });
    expect(mensajeError(e, "activacion")).toBe("No se activó: falta Pago y Capacitación. La ficha ya muestra cómo está cada paso.");
    expect(pasosQueFaltan(e)).toEqual(["Pago", "Capacitación"]);
  });

  it("CHECKLIST_INCOMPLETE sin la lista no inventa pasos", () => {
    const e = subs(409, "CHECKLIST_INCOMPLETE");
    expect(mensajeError(e, "activacion")).toBe("No se activó: faltan pasos del checklist. La ficha ya muestra cómo está cada paso.");
    expect(pasosQueFaltan(e)).toEqual([]);
    expect(pasosQueFaltan(subs(409, "DISCARDED"))).toEqual([]);
    expect(pasosQueFaltan(new Error("Network Error"))).toEqual([]);
  });

  it("un paso que el panel no conoce se muestra tal cual", () => {
    expect(pasosQueFaltan(subs(409, "CHECKLIST_INCOMPLETE", { missing: ["ACCOUNT", "OTRO"] }))).toEqual(["Cuenta", "OTRO"]);
  });

  it("ALREADY_ACTIVE en la Activación es la activación, no un add-on", () => {
    expect(mensajeError(subs(409, "ALREADY_ACTIVE"), "activacion")).toBe("Ya está activada: no se puede descartar.");
    expect(mensajeError(subs(409, "ALREADY_ACTIVE"))).toContain("add-on");
  });

  it.each([
    [422, "NOTHING_TO_CHANGE", "nada para cambiar"],
    [422, "RESPONSIBLE_NAME_REQUIRED", "elegilo de la lista"],
    [422, "TRAINING_DATE_OUT_OF_RANGE", "60 días"],
    [422, "REASON_REQUIRED", "motivo"],
    [409, "DISCARDED", "descartada"],
    [404, "NOT_FOUND", "Actualizá la pantalla"],
    [409, "REQUEST_ID_REUSED", "abrilo de nuevo"],
  ])("%s %s tiene su texto en español", (status, code, texto) => {
    const mensaje = mensajeError(subs(status, code), "activacion");
    expect(mensaje).toContain(texto);
    expect(mensaje).not.toContain("texto del backend");
  });

  it("un 409 no es incierto: los campos se pueden corregir", () => {
    expect(esIncierto(subs(409, "CHECKLIST_INCOMPLETE"))).toBe(false);
  });
});

/**
 * Tests: texto de cada acción del historial del superadmin (FEAT-37 tanda 2). Datos inventados.
 */
import { cuentaDeLaAccion, textoAccion, TIPOS_ACCION } from "../historial";
import type { AdminAction } from "../types";

const accion = (action: string, detail: Record<string, unknown> | null = null): AdminAction => ({
  id: "a1",
  createdAt: "2026-12-10T15:00:00Z",
  actorUserId: "admin1",
  action,
  targetUserId: "u1",
  companyId: null,
  subscriptionId: "s1",
  reason: null,
  detail,
  source: "suscripciones",
});

it("texto de cada acción", () => {
  const pago = (renew: boolean) =>
    accion("PAYMENT_REGISTERED", {
      before: { status: "ACTIVE", startDate: "2026-11-13", endDate: "2026-12-12" },
      after: { status: "ACTIVE", startDate: "2026-12-13", endDate: renew ? "2027-01-11" : "2026-12-12" },
      payment: { amount: 129, paidOn: "2026-12-10", method: "YAPE", operation: null, renew },
    });
  expect(textoAccion(pago(true))).toBe("Registró un pago de S/ 129 (Yape) y renovó hasta el 11-01");
  expect(textoAccion(pago(false))).toBe("Registró un pago de S/ 129 (Yape)");
  expect(textoAccion(accion("SUBSCRIPTION_EXTENDED", { before: { endDate: "2026-12-12" }, after: { endDate: "2027-01-15" } }))).toBe(
    "Extendió hasta el 15-01",
  );
  expect(
    textoAccion(accion("ADDON_ADDED", { code: "COURIER", name: "Courier", before: null, after: { amount: 25, courtesy: false, endDate: null } })),
  ).toBe("Agregó Courier (S/ 25)");
  expect(
    textoAccion(accion("ADDON_ADDED", { code: "COURIER", name: "Courier", before: null, after: { amount: 0, courtesy: true, endDate: "2026-12-31" } })),
  ).toBe("Agregó Courier de cortesía hasta el 31-12");
  expect(textoAccion(accion("ADDON_REMOVED", { code: "COURIER", name: "Courier" }))).toBe("Quitó Courier");
  expect(textoAccion(accion("EXEMPTION_SET", { replaced: [], after: { kind: "EXEMPT", until: "2026-12-31" } }))).toBe("Eximió hasta el 31-12");
  expect(textoAccion(accion("EXEMPTION_SET", { replaced: [], after: { kind: "EXEMPT", until: null } }))).toBe("Eximió sin fecha");
  expect(textoAccion(accion("EXEMPTION_LIFTED", { lifted: [] }))).toBe("Quitó la exención");
  expect(textoAccion(accion("SUSPENSION_SET", { after: { kind: "SUSPEND" } }))).toBe("Suspendió");
  expect(textoAccion(accion("SUSPENSION_LIFTED", { lifted: [] }))).toBe("Levantó la suspensión");
});

it("addOnsDeFlowDicenPagoEnFlow: agregar y quitar un add-on pago en Flow lo aclara", () => {
  const flow = { flow: true };
  expect(
    textoAccion(accion("ADDON_ADDED", { code: "COURIER", name: "Courier", before: null, after: { amount: 25, courtesy: false, endDate: null }, ...flow })),
  ).toBe("Agregó Courier (S/ 25) (pago en Flow)");
  expect(textoAccion(accion("ADDON_ADDED", { code: "COURIER", name: "Courier", ...flow }))).toBe("Agregó Courier (pago en Flow)");
  expect(textoAccion(accion("ADDON_REMOVED", { code: "COURIER", name: "Courier", ...flow }))).toBe("Quitó Courier (pago en Flow)");
  expect(textoAccion(accion("ADDON_REMOVED", { code: "COURIER", ...flow }))).toBe("Quitó COURIER (pago en Flow)");
  // Sin la marca (o con otro valor) el texto es el de siempre.
  expect(textoAccion(accion("ADDON_REMOVED", { code: "COURIER", name: "Courier", flow: false }))).toBe("Quitó Courier");
  expect(textoAccion(accion("ADDON_REMOVED", { code: "COURIER", name: "Courier", flow: "true" }))).toBe("Quitó Courier");
});

it("acción desconocida muestra su nombre", () => {
  expect(textoAccion(accion("ACCION_QUE_NO_EXISTE"))).toBe("ACCION_QUE_NO_EXISTE");
});

it("un detalle incompleto no rompe el texto", () => {
  expect(textoAccion(accion("PAYMENT_REGISTERED", null))).toBe("Registró un pago");
  expect(textoAccion(accion("ADDON_ADDED", { code: "COURIER" }))).toBe("Agregó COURIER");
  expect(textoAccion(accion("SUBSCRIPTION_EXTENDED", {}))).toBe("Extendió la suscripción");
});

it("texto del canal de adquisición y de los supuestos de Unit Economics", () => {
  expect(
    textoAccion(accion("SET_ACQUISITION_CHANNEL", { before: null, after: { channel: "META_ADS", partnerCode: null } })),
  ).toBe("Canal de adquisición: Meta Ads");
  expect(
    textoAccion(
      accion("SET_ACQUISITION_CHANNEL", {
        before: { channel: "META_ADS", partnerCode: null },
        after: { channel: "REFERRAL_PARTNER", partnerCode: "PARTNER-1" },
      }),
    ),
  ).toBe("Canal de adquisición: Referido / Partner");
  expect(textoAccion(accion("SET_UNIT_ECONOMICS_INPUTS", { month: "2026-12" }))).toBe("Cambió los supuestos de diciembre 2026");
});

it("el canal del historial usa las mismas etiquetas que el backend", () => {
  const etiqueta = (channel: string) => textoAccion(accion("SET_ACQUISITION_CHANNEL", { after: { channel, partnerCode: null } }));
  expect(etiqueta("META_ADS")).toBe("Canal de adquisición: Meta Ads");
  expect(etiqueta("GOOGLE_LANDING")).toBe("Canal de adquisición: Google / Landing");
  expect(etiqueta("WHATSAPP_DIRECT")).toBe("Canal de adquisición: WhatsApp directo");
  expect(etiqueta("REFERRAL_PARTNER")).toBe("Canal de adquisición: Referido / Partner");
  expect(etiqueta("GOOGLE_FORM")).toBe("Canal de adquisición: Google Form");
  expect(etiqueta("OTHER")).toBe("Canal de adquisición: Otro");
  // Un código nuevo que este front todavía no conoce se muestra tal cual.
  expect(etiqueta("TIKTOK")).toBe("Canal de adquisición: TIKTOK");
});

it("un detalle incompleto de Unit Economics no rompe el texto", () => {
  expect(textoAccion(accion("SET_ACQUISITION_CHANNEL", null))).toBe("Canal de adquisición");
  expect(textoAccion(accion("SET_ACQUISITION_CHANNEL", { before: null, after: { channel: null } }))).toBe("Canal de adquisición");
  expect(textoAccion(accion("SET_UNIT_ECONOMICS_INPUTS", {}))).toBe("Cambió los supuestos");
});

it("el filtro del historial tiene el grupo Unit Economics", () => {
  expect(TIPOS_ACCION.find((t) => t.id === "unit-economics")).toEqual({
    id: "unit-economics",
    label: "Unit Economics",
    acciones: ["SET_UNIT_ECONOMICS_INPUTS", "SET_ACQUISITION_CHANNEL"],
  });
});

it("ofrecer un add-on dice qué se ofreció y por dónde", () => {
  const oferta = (detail: Record<string, unknown> | null) => textoAccion(accion("OFFER_ADDON", detail));
  expect(oferta({ addOnCode: "courier", addOnName: "Courier", channel: "WHATSAPP", discount: "NONE" })).toBe("Ofreció Courier por WhatsApp");
  expect(oferta({ addOnCode: "sunat", addOnName: "Facturación electrónica", channel: "EMAIL" })).toBe("Ofreció Facturación electrónica por Email");
  expect(oferta({ addOnCode: "marketplace", addOnName: "Marketplace", channel: "CALL" })).toBe("Ofreció Marketplace por Llamada");
});

it("ofrecer un add-on sin nombre usa el código; sin canal conocido lo dice tal cual o lo omite", () => {
  const oferta = (detail: Record<string, unknown> | null) => textoAccion(accion("OFFER_ADDON", detail));
  expect(oferta({ addOnCode: "courier", channel: "WHATSAPP" })).toBe("Ofreció courier por WhatsApp");
  expect(oferta({ addOnCode: "courier", addOnName: "  ", channel: "EMAIL" })).toBe("Ofreció courier por Email");
  expect(oferta({ addOnName: "Courier", channel: "SMS" })).toBe("Ofreció Courier por SMS");
  expect(oferta({ addOnName: "Courier" })).toBe("Ofreció Courier");
  expect(oferta(null)).toBe("Ofreció un add-on");
});

it("el filtro del historial tiene el grupo Ofertas", () => {
  expect(TIPOS_ACCION.find((t) => t.id === "ofertas")).toEqual({ id: "ofertas", label: "Ofertas", acciones: ["OFFER_ADDON"] });
});

it("textosDeLasAccionesDelAlta", () => {
  expect(textoAccion(accion("OWNER_CREATED"))).toBe("Dio de alta la cuenta");
  expect(textoAccion(accion("OWNER_PROMOTED"))).toBe("Pasó la cuenta a dueño");
  expect(textoAccion(accion("INVITE_SENT"))).toBe("Mandó el link para crear la contraseña");

  const conPago = { plan: "Basic", startDate: "2026-12-10", endDate: "2027-01-09", addOns: [], payment: { amount: 99, method: "YAPE" } };
  expect(textoAccion(accion("MANUAL_SUBSCRIPTION_CREATED", conPago))).toBe("Creó la suscripción manual de Basic hasta el 09-01");

  const cortesia = { plan: "Basic", startDate: "2026-12-10", endDate: "2026-12-31", addOns: [], courtesy: { until: "2026-12-31" } };
  expect(textoAccion(accion("MANUAL_SUBSCRIPTION_CREATED", cortesia))).toBe("Creó la suscripción manual de cortesía hasta el 31-12");
});

it("un detalle incompleto de la suscripción manual no rompe el texto", () => {
  expect(textoAccion(accion("MANUAL_SUBSCRIPTION_CREATED", null))).toBe("Creó la suscripción manual");
  expect(textoAccion(accion("MANUAL_SUBSCRIPTION_CREATED", { plan: "Basic" }))).toBe("Creó la suscripción manual de Basic");
  expect(textoAccion(accion("MANUAL_SUBSCRIPTION_CREATED", { endDate: "2027-01-09" }))).toBe("Creó la suscripción manual hasta el 09-01");
  expect(textoAccion(accion("MANUAL_SUBSCRIPTION_CREATED", { courtesy: {} }))).toBe("Creó la suscripción manual de cortesía");
});

it("el filtro del historial tiene el grupo Altas", () => {
  expect(TIPOS_ACCION.find((t) => t.id === "altas")).toEqual({
    id: "altas",
    label: "Altas",
    acciones: ["OWNER_CREATED", "OWNER_PROMOTED", "INVITE_SENT", "MANUAL_SUBSCRIPTION_CREATED"],
  });
});

// FEAT-37 E3: cambio de plan y bajas. El detalle lo arma `AdminActionsServiceImpl` de ms-subscription.
it("textosDeCambioDePlanYBajas: cambio de plan según el caso", () => {
  const cambio = (detail: Record<string, unknown> | null) => textoAccion(accion("PLAN_CHANGED", detail));
  expect(cambio({ from: "Basic", to: "Medium", kind: "UP", chargeToday: 90, effectiveOn: "2027-01-05" })).toBe(
    "Cambió el plan de Basic a Medium (Flow cobró S/ 90 hoy)",
  );
  expect(cambio({ from: "Medium", to: "Basic", kind: "DOWN", chargeToday: null, effectiveOn: "2027-01-05" })).toBe(
    "Cambió el plan de Medium a Basic (rige desde el 05-01)",
  );
  expect(cambio({ from: "Basic", to: "Medium", kind: "SCHEDULED", chargeToday: null, effectiveOn: "2026-12-21" })).toBe(
    "Cambió el plan de Basic a Medium (primer cobro el 21-12)",
  );
  expect(cambio({ from: "Basic", to: "Medium", kind: "MANUAL", chargeToday: null, effectiveOn: "2026-12-10" })).toBe(
    "Cambió el plan de Basic a Medium",
  );
  expect(
    cambio({
      from: "Basic",
      to: "Medium",
      kind: "MANUAL",
      effectiveOn: "2026-12-10",
      payment: { amount: 30.5, paidOn: "2026-12-10", method: "YAPE", operation: null },
    }),
  ).toBe("Cambió el plan de Basic a Medium y registró una diferencia de S/ 30.50 (Yape)");
  expect(cambio({ from: "Medium", to: "Basic", kind: "DOWN", effectiveOn: "2027-01-05", alreadyInFlow: true })).toBe(
    "Cambió el plan de Medium a Basic (rige desde el 05-01; ya estaba aplicado en Flow)",
  );
});

it("textosDeCambioDePlanYBajas: deshacer la bajada de plan", () => {
  const deshacer = (detail: Record<string, unknown> | null) => textoAccion(accion("PLAN_CHANGE_UNDONE", detail));
  expect(deshacer({ plan: "Medium", undone: "Basic", pendingPlanDate: "2027-01-05", flow: true })).toBe(
    "Deshizo la bajada de plan a Basic: sigue con Medium",
  );
  expect(deshacer({ undone: "Basic" })).toBe("Deshizo la bajada de plan a Basic");
  expect(deshacer(null)).toBe("Deshizo el cambio de plan programado");
});

it("textosDeCambioDePlanYBajas: baja programada", () => {
  const baja = (detail: Record<string, unknown> | null) => textoAccion(accion("CANCEL_SCHEDULED", detail));
  expect(baja({ kind: "AT_PERIOD_END", gateway: "MANUAL", endDate: "2027-01-11", scheduledCanceled: [], extraRucs: [] })).toBe(
    "Programó la baja: sigue con acceso hasta el 11-01",
  );
  expect(
    baja({
      kind: "AT_PERIOD_END",
      endDate: "2027-01-11",
      scheduledCanceled: ["s-2"],
      extraRucs: [{ id: "r-1" }, { id: "r-2" }],
    }),
  ).toBe("Programó la baja: sigue con acceso hasta el 11-01 (2 RUC extra dejan de renovarse; se canceló la Flow programada)");
  expect(baja({ kind: "AT_PERIOD_END", endDate: "2027-01-11", extraRucs: [{ id: "r-1" }] })).toBe(
    "Programó la baja: sigue con acceso hasta el 11-01 (1 RUC extra deja de renovarse)",
  );
  expect(baja({ kind: "NOW", endDate: "2026-12-05" })).toBe("Dio de baja ya mismo: no le quedaban días pagados");
  expect(baja(null)).toBe("Programó la baja");
});

it("textosDeCambioDePlanYBajas: deshacer la baja avisa lo que no vuelve", () => {
  const deshacer = (detail: Record<string, unknown> | null) => textoAccion(accion("CANCEL_UNDONE", detail));
  expect(deshacer({ rucsNotRestored: 0, scheduledFlowsNotRestored: [] })).toBe("Deshizo la baja");
  expect(deshacer({ rucsNotRestored: 2, scheduledFlowsNotRestored: [{ subscriptionId: "s-2", startDate: "2026-12-21" }] })).toBe(
    "Deshizo la baja (2 RUC extra no vuelven; la Flow programada no vuelve)",
  );
  expect(deshacer({ rucsNotRestored: 1 })).toBe("Deshizo la baja (1 RUC extra no vuelve)");
  expect(deshacer(null)).toBe("Deshizo la baja");
});

it("textosDeCambioDePlanYBajas: cortar ahora dice los días pagados que perdió", () => {
  const cortar = (detail: Record<string, unknown> | null) => textoAccion(accion("CANCELED_NOW", detail));
  expect(cortar({ gateway: "FLOW", previousEndDate: "2026-12-22", lostDays: 12 })).toBe("Cortó el acceso ahora (perdió 12 días pagados)");
  expect(cortar({ lostDays: 1 })).toBe("Cortó el acceso ahora (perdió 1 día pagado)");
  expect(cortar({ lostDays: 0 })).toBe("Cortó el acceso ahora");
  expect(cortar({})).toBe("Cortó el acceso ahora");
  expect(cortar(null)).toBe("Cortó el acceso ahora");
});

it("textosDeCambioDePlanYBajas: el filtro del historial tiene los grupos de planes y bajas", () => {
  expect(TIPOS_ACCION.find((t) => t.id === "planes")).toEqual({
    id: "planes",
    label: "Cambios de plan",
    acciones: ["PLAN_CHANGED", "PLAN_CHANGE_UNDONE"],
  });
  expect(TIPOS_ACCION.find((t) => t.id === "bajas")).toEqual({
    id: "bajas",
    label: "Bajas",
    acciones: ["CANCEL_SCHEDULED", "CANCEL_UNDONE", "CANCELED_NOW"],
  });
});

// FEAT-37 T3-4 (FU1): acciones sobre usuarios. El detalle lo arma `AdminUsersServiceImpl` de ms-auth: solo nombres de
// campos y de roles, y el correo ya enmascarado. Nunca valores de la persona.
const deUsuario = (action: string, detail: Record<string, unknown> | null = null): AdminAction => ({
  ...accion(action, detail),
  subscriptionId: null,
  source: "usuarios",
});

it("textosDelHistorial: las cinco acciones de Usuarios", () => {
  expect(textoAccion(deUsuario("USER_DEACTIVATED", { active: false }))).toBe("Desactivó la cuenta");
  expect(textoAccion(deUsuario("USER_REACTIVATED", { active: true }))).toBe("Reactivó la cuenta");
  expect(textoAccion(deUsuario("USER_ROLE_CHANGED", { from: "VENTAS", to: "OPERACIONES", ownerChanged: false }))).toBe(
    "Cambió el rol de VENTAS a OPERACIONES",
  );
  expect(textoAccion(deUsuario("USER_ROLE_CHANGED", { from: "ADMINISTRADOR", to: "VENTAS", ownerChanged: true }))).toBe(
    "Cambió el rol de ADMINISTRADOR a VENTAS (cambió quién administra la empresa)",
  );
  expect(textoAccion(deUsuario("PASSWORD_LINK_SENT", { sentTo: "j\u2022\u2022\u2022@dominio.test" }))).toBe(
    "Mandó el link para cambiar la contraseña a j\u2022\u2022\u2022@dominio.test",
  );
  expect(textoAccion(deUsuario("USER_PROFILE_UPDATED", { fields: ["name", "district"] }))).toBe("Editó el perfil (nombre, distrito)");
  expect(
    textoAccion(
      deUsuario("USER_PROFILE_UPDATED", { fields: ["surname", "phoneNumber", "identityDocument", "address"] }),
    ),
  ).toBe("Editó el perfil (apellido, teléfono, documento, dirección)");
});

it("textosDelHistorial: un detalle incompleto o con campos de más no rompe ni inventa", () => {
  expect(textoAccion(deUsuario("USER_DEACTIVATED"))).toBe("Desactivó la cuenta");
  expect(textoAccion(deUsuario("USER_ROLE_CHANGED", null))).toBe("Cambió el rol");
  expect(textoAccion(deUsuario("USER_ROLE_CHANGED", { to: "VENTAS" }))).toBe("Cambió el rol a VENTAS");
  expect(textoAccion(deUsuario("USER_ROLE_CHANGED", { from: "VENTAS" }))).toBe("Cambió el rol de VENTAS");
  expect(textoAccion(deUsuario("USER_ROLE_CHANGED", { from: "VENTAS", to: "COURIER", ownerChanged: "true" }))).toBe(
    "Cambió el rol de VENTAS a COURIER",
  );
  expect(textoAccion(deUsuario("PASSWORD_LINK_SENT", null))).toBe("Mandó el link para cambiar la contraseña");
  expect(textoAccion(deUsuario("PASSWORD_LINK_SENT", { sentTo: "  " }))).toBe("Mandó el link para cambiar la contraseña");
  expect(textoAccion(deUsuario("USER_PROFILE_UPDATED", null))).toBe("Editó el perfil");
  expect(textoAccion(deUsuario("USER_PROFILE_UPDATED", { fields: [] }))).toBe("Editó el perfil");
  // Un campo que este front no conoce se muestra tal cual; algo que no es texto se descarta.
  expect(textoAccion(deUsuario("USER_PROFILE_UPDATED", { fields: ["name", "nuevoCampo", 3, null] }))).toBe(
    "Editó el perfil (nombre, nuevoCampo)",
  );
});

it("textosDelHistorial: el filtro del historial tiene el grupo Usuarios", () => {
  expect(TIPOS_ACCION.find((t) => t.id === "usuarios")).toEqual({
    id: "usuarios",
    label: "Usuarios",
    acciones: ["USER_DEACTIVATED", "USER_REACTIVATED", "USER_ROLE_CHANGED", "PASSWORD_LINK_SENT", "USER_PROFILE_UPDATED"],
  });
});

describe("el nombre de la cuenta en el texto", () => {
  it("las cinco acciones de Usuarios dicen de quién son cuando se pasa el nombre", () => {
    expect(textoAccion(deUsuario("USER_DEACTIVATED"), "Ana Pérez")).toBe("Desactivó la cuenta de Ana Pérez");
    expect(textoAccion(deUsuario("USER_REACTIVATED"), "Ana Pérez")).toBe("Reactivó la cuenta de Ana Pérez");
    expect(textoAccion(deUsuario("USER_ROLE_CHANGED", { from: "VENTAS", to: "OPERACIONES", ownerChanged: false }), "Ana Pérez")).toBe(
      "Cambió el rol de Ana Pérez: de VENTAS a OPERACIONES",
    );
    expect(textoAccion(deUsuario("USER_ROLE_CHANGED", { from: "VENTAS", to: "ADMINISTRADOR", ownerChanged: true }), "Ana Pérez")).toBe(
      "Cambió el rol de Ana Pérez: de VENTAS a ADMINISTRADOR (cambió quién administra la empresa)",
    );
    expect(textoAccion(deUsuario("PASSWORD_LINK_SENT", { sentTo: "a\u2022\u2022\u2022@dominio.test" }), "Ana Pérez")).toBe(
      "Mandó el link para cambiar la contraseña de Ana Pérez a a\u2022\u2022\u2022@dominio.test",
    );
    expect(textoAccion(deUsuario("USER_PROFILE_UPDATED", { fields: ["name"] }), "Ana Pérez")).toBe("Editó el perfil de Ana Pérez (nombre)");
  });

  it("un cambio de rol con detalle incompleto y nombre no deja dos puntos sueltos", () => {
    expect(textoAccion(deUsuario("USER_ROLE_CHANGED", null), "Ana Pérez")).toBe("Cambió el rol de Ana Pérez");
    expect(textoAccion(deUsuario("USER_ROLE_CHANGED", { to: "VENTAS" }), "Ana Pérez")).toBe("Cambió el rol de Ana Pérez: a VENTAS");
    expect(textoAccion(deUsuario("USER_ROLE_CHANGED", { from: "VENTAS" }), "Ana Pérez")).toBe("Cambió el rol de Ana Pérez: de VENTAS");
  });

  it("sin nombre (null, undefined o en blanco) no se agrega nada", () => {
    for (const cuenta of [undefined, null, "", "   "]) {
      expect(textoAccion(deUsuario("USER_DEACTIVATED"), cuenta)).toBe("Desactivó la cuenta");
      expect(textoAccion(deUsuario("USER_ROLE_CHANGED", { from: "VENTAS", to: "COURIER" }), cuenta)).toBe("Cambió el rol de VENTAS a COURIER");
      expect(textoAccion(deUsuario("USER_PROFILE_UPDATED", { fields: ["name"] }), cuenta)).toBe("Editó el perfil (nombre)");
    }
  });

  it("el nombre va recortado", () => {
    expect(textoAccion(deUsuario("USER_DEACTIVATED"), "  Ana Pérez ")).toBe("Desactivó la cuenta de Ana Pérez");
  });

  it("las acciones que no son de Usuarios ignoran el nombre", () => {
    expect(textoAccion(accion("SUSPENSION_SET", { suspended: true }), "Ana Pérez")).not.toContain("Ana");
    expect(textoAccion(deUsuario("INVITE_SENT"), "Ana Pérez")).not.toContain("Ana");
    expect(textoAccion(deUsuario("OWNER_CREATED"), "Ana Pérez")).not.toContain("Ana");
  });
});

describe("cuentaDeLaAccion: cuándo se agrega el nombre", () => {
  const nombres: Record<string, string> = { u1: "Carla Dueña", u2: "Pedro Empleado" };
  const nombreDe = (id: string) => nombres[id];
  const fila = (over: Partial<AdminAction>): AdminAction => ({ ...deUsuario("USER_DEACTIVATED"), ...over });

  it("una cuenta que no es la del dueño, con nombre conocido, da el nombre", () => {
    expect(cuentaDeLaAccion(fila({ targetUserId: "u2" }), "u1", nombreDe)).toBe("Pedro Empleado");
  });

  it("la cuenta del dueño no repite su nombre", () => {
    expect(cuentaDeLaAccion(fila({ targetUserId: "u1" }), "u1", nombreDe)).toBeNull();
  });

  it("sin dueño conocido, una cuenta con nombre sí lo lleva", () => {
    expect(cuentaDeLaAccion(fila({ targetUserId: "u2" }), null, nombreDe)).toBe("Pedro Empleado");
    expect(cuentaDeLaAccion(fila({ targetUserId: "u2" }), undefined, nombreDe)).toBe("Pedro Empleado");
  });

  it("sin nombre conocido (o en blanco) no da nada", () => {
    expect(cuentaDeLaAccion(fila({ targetUserId: "u-borrado" }), "u1", nombreDe)).toBeNull();
    expect(cuentaDeLaAccion(fila({ targetUserId: "u2" }), "u1", () => "  ")).toBeNull();
    expect(cuentaDeLaAccion(fila({ targetUserId: "u2" }), "u1", () => null)).toBeNull();
  });

  it("sin cuenta de destino, o en una fila que no es de ms-auth, no da nada", () => {
    expect(cuentaDeLaAccion(fila({ targetUserId: null }), "u1", nombreDe)).toBeNull();
    expect(cuentaDeLaAccion(fila({ targetUserId: "u2", source: "suscripciones" }), "u1", nombreDe)).toBeNull();
  });
});

it("Activación (T5-3): responsable, capacitación, «no necesita», activar y descartar", () => {
  const persona = (userId: string | null, name: string | null) => ({ userId, name });
  expect(textoAccion(accion("ONBOARDING_RESPONSIBLE_SET", { before: persona(null, null), after: persona("s1", "Zoe Torres") }))).toBe(
    "Responsable de la activación: Zoe Torres",
  );
  expect(textoAccion(accion("ONBOARDING_RESPONSIBLE_SET", { before: persona("s1", "Zoe Torres"), after: persona(null, null) }))).toBe(
    "Quitó al responsable de la activación",
  );
  expect(textoAccion(accion("ONBOARDING_RESPONSIBLE_SET", { after: persona("s1", null) }))).toBe("Cambió el responsable de la activación");
  expect(textoAccion(accion("ONBOARDING_TRAINING_DONE", { before: null, after: { date: "2026-12-08", note: "por Meet" } }))).toBe(
    "Marcó la capacitación del 08-12",
  );
  expect(textoAccion(accion("ONBOARDING_TRAINING_DONE", null))).toBe("Marcó la capacitación");
  expect(textoAccion(accion("ONBOARDING_TRAINING_UNDONE", { before: { date: "2026-12-08" } }))).toBe("Desmarcó la capacitación");
  expect(textoAccion(accion("ONBOARDING_INTEGRATION_WAIVED", { before: null }))).toBe("Marcó que no necesita integración");
  expect(textoAccion(accion("ONBOARDING_INTEGRATION_UNWAIVED", { before: "vende por WhatsApp" }))).toBe("Quitó «no necesita integración»");
  expect(textoAccion(accion("ONBOARDING_ACTIVATED", { days: 9, entryDate: "2026-12-01" }))).toBe("Activó al cliente (9 días en activación)");
  expect(textoAccion(accion("ONBOARDING_ACTIVATED", { days: 1 }))).toBe("Activó al cliente (1 día en activación)");
  expect(textoAccion(accion("ONBOARDING_ACTIVATED", null))).toBe("Activó al cliente");
  expect(textoAccion(accion("ONBOARDING_DISCARDED", { state: "PAYMENT" }))).toBe("Descartó la activación");
  expect(TIPOS_ACCION.find((t) => t.id === "activacion")?.acciones).toHaveLength(7);
});

it("un pago extra (T5-3) lo dice y no habla de renovar", () => {
  const extra = accion("PAYMENT_REGISTERED", {
    before: { endDate: "2027-06-30" },
    after: { endDate: "2027-06-30" },
    payment: { amount: 120.5, paidOn: "2026-12-10", method: "TRANSFERENCIA", operation: null, renew: false, kind: "EXTRA" },
  });
  expect(textoAccion(extra)).toBe("Registró un pago extra de S/ 120.50 (Transferencia)");
  expect(textoAccion(accion("PAYMENT_REGISTERED", { payment: { kind: "EXTRA" } }))).toBe("Registró un pago extra");
  const renovacion = accion("PAYMENT_REGISTERED", {
    after: { endDate: "2027-12-10" },
    payment: { amount: 799, method: "YAPE", renew: true, kind: "RENEWAL" },
  });
  expect(textoAccion(renovacion)).toBe("Registró un pago de S/ 799 (Yape) y renovó hasta el 10-12");
});

it("noCobrar: el historial dice qué cobro se saltó, cuánto y de qué plan, y el deshacer", () => {
  expect(
    textoAccion(accion("CHARGE_SKIPPED", { plan: "Basic", flowSubscriptionId: "sus_x", chargeDate: "2027-01-03", amount: 99 })),
  ).toBe("No cobrar el 03-01-2027 (S/ 99) · Basic");
  expect(textoAccion(accion("CHARGE_SKIPPED", null))).toBe("No cobrar el próximo mes");
  expect(textoAccion(accion("CHARGE_SKIP_UNDONE", { chargeDate: "2027-01-03" }))).toBe("Deshizo «no cobrar» del 03-01-2027: Flow cobra normal");
  expect(TIPOS_ACCION.find((t) => t.id === "no-cobrar")).toEqual({
    id: "no-cobrar",
    label: "No cobrar",
    acciones: ["CHARGE_SKIPPED", "CHARGE_SKIP_UNDONE"],
  });
});

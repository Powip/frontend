/**
 * Tests: etiquetas de la Activación (FEAT-37 T5-3). El cálculo está en ms-subscription; acá solo nombres. Datos inventados.
 */
import { altaPendiente, avisoActivacion, enLista, motivoSinActivar, nombreDeFila, nombresDePasos, pasosDe } from "../activacion";
import type { AdminOnboarding, FilaActivacion, PasoActivacion } from "../types";

const paso = (status: PasoActivacion["status"], code: string, text: string): PasoActivacion => ({ status, code, text, date: null });

const fila = (over: Partial<FilaActivacion> = {}): FilaActivacion => ({
  userId: "0a0a0a0a-0000-4000-8000-000000000001",
  name: "Ana Prueba",
  email: "ana@ejemplo.test",
  phoneNumber: null,
  companyId: null,
  companyName: null,
  clientState: "PAYING",
  plan: "Basic",
  gateway: "MANUAL",
  acquisitionChannel: "OTHER",
  entryDate: "2026-12-03",
  days: 7,
  paidOn: "2026-12-03",
  state: "ACCOUNT",
  steps: {
    payment: paso("DONE", "PAID", "pagó el 03-12"),
    account: paso("PENDING", "NO_COMPANY", "sin empresa"),
    integration: paso("PENDING", "NO_COMPANY", "sin empresa"),
    training: paso("PENDING", "PENDING", "sin capacitación"),
  },
  missing: ["ACCOUNT", "INTEGRATION", "TRAINING"],
  alerts: [],
  responsible: null,
  training: null,
  integrationWaiver: null,
  activated: null,
  discarded: null,
  ...over,
});

it("enLista junta con comas y una «y»", () => {
  expect(enLista([])).toBe("");
  expect(enLista(["Pago"])).toBe("Pago");
  expect(enLista(["Pago", "Cuenta"])).toBe("Pago y Cuenta");
  expect(enLista(["Pago", "Cuenta", "Capacitación"])).toBe("Pago, Cuenta y Capacitación");
});

it("nombresDePasos traduce los códigos y deja pasar lo desconocido", () => {
  expect(nombresDePasos(["PAYMENT", "INTEGRATION"])).toEqual(["Pago", "Integración"]);
  expect(nombresDePasos(["RARO", 3])).toEqual(["RARO"]);
  expect(nombresDePasos(null)).toEqual([]);
});

it("pasosDe devuelve los cuatro pasos en orden", () => {
  expect(pasosDe(fila()).map((p) => p.nombre)).toEqual(["Pago", "Cuenta", "Integración", "Capacitación"]);
});

describe("motivoSinActivar", () => {
  it("dice qué falta", () => {
    expect(motivoSinActivar(fila())).toBe("Para activar falta: Cuenta, Integración y Capacitación.");
  });
  it("sin nada que falte no hay motivo", () => {
    expect(motivoSinActivar(fila({ state: "READY", missing: [] }))).toBeNull();
  });
  it("una descartada no se activa", () => {
    expect(motivoSinActivar(fila({ state: "DISCARDED" }))).toBe("Está descartada: no se puede activar.");
  });
});

describe("nombreDeFila", () => {
  it("la empresa del backend primero, después la de insights, el dueño, el correo y el id", () => {
    expect(nombreDeFila(fila({ companyName: "Tienda Uno" }), "Otra")).toBe("Tienda Uno");
    expect(nombreDeFila(fila(), "Tienda de insights")).toBe("Tienda de insights");
    expect(nombreDeFila(fila())).toBe("Ana Prueba");
    expect(nombreDeFila(fila({ name: null }))).toBe("ana@ejemplo.test");
    expect(nombreDeFila(fila({ name: null, email: null }))).toBe("Usuario 0a0a0a0a");
  });
});

describe("altaPendiente", () => {
  it("con plan y sin empresa se retoma desde la empresa", () => {
    expect(altaPendiente(fila())).toBe("empresa");
    expect(altaPendiente(fila({ clientState: "COURTESY" }))).toBe("empresa");
  });
  it("sin plan y sin empresa se da de alta con su cuenta", () => {
    expect(altaPendiente(fila({ clientState: null }))).toBe("cuenta");
    expect(altaPendiente(fila({ clientState: "NEVER_PAID" }))).toBe("cuenta");
  });
  it("con empresa o con la cuenta sin datos no hay alta para retomar", () => {
    expect(altaPendiente(fila({ steps: { ...fila().steps, account: paso("DONE", "SIGNED_IN", "entró el 04-12") } }))).toBeNull();
    expect(altaPendiente(fila({ steps: { ...fila().steps, account: paso("NO_DATA", "NO_DATA", "sin datos de Auth") } }))).toBeNull();
    expect(altaPendiente(fila({ clientState: "LOST" }))).toBeNull();
  });
});

describe("avisoActivacion (Resumen)", () => {
  const cola = (outOfTime: number) => ({ outOfTime }) as AdminOnboarding;
  it("usa el número del backend, en singular o plural, con enlace a Altas filtrada", () => {
    expect(avisoActivacion(cola(4))).toEqual({
      id: "altas-fuera-de-plazo",
      tone: "warn",
      text: "4 altas fuera de plazo",
      href: "/superadmin/altas?filtro=fuera-de-plazo",
      count: 4,
      amount: null,
    });
    expect(avisoActivacion(cola(1))?.text).toBe("1 alta fuera de plazo");
  });

  it("sin cola o con 0 no hay aviso", () => {
    expect(avisoActivacion(undefined)).toBeNull();
    expect(avisoActivacion(cola(0))).toBeNull();
  });
});

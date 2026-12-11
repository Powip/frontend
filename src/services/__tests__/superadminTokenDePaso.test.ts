/**
 * Tests: FEAT-37 T5-8 — las llamadas a las rutas que ms-subscription cubre con la 2FA (`StepUpFilter.MONEY_ROUTES`)
 * suman `X-Step-Up` solo si hay un token de paso vigente; las demás nunca lo mandan. Tokens y ids inventados.
 */
import axios from "axios";
import axiosAuth from "@/lib/axiosAuth";
import { tokenDePaso } from "@/lib/superadmin/tokenDePaso";
import {
  agregarAddOn,
  cambiarPlan,
  cortarAhora,
  deshacerBaja,
  deshacerCambioDePlan,
  eximir,
  extender,
  getAdminActions,
  getOfertas,
  levantarSuspension,
  ofrecerAddOn,
  previsualizarAddOn,
  previsualizarBaja,
  previsualizarPago,
  previsualizarPlan,
  previsualizarQuitarAddOn,
  programarBaja,
  quitarAddOn,
  quitarExencion,
  registrarPago,
  suspender,
} from "../superadminActions";
import { activar, cambiarActivacion, descartar } from "../superadminActivacion";
import { asegurarDueño, crearEmpresaAlta, crearSuscripcionManual, invitar, previsualizarAlta } from "../superadminAlta";
import { anularFactura, emitirFactura, marcarAvisado } from "../superadminCobranza";
import { cancelSubscription, createSubscription, deleteSubscription } from "../subscriptionService";
import { cambiarCanal, guardarSupuestos } from "../superadminUnitEconomics";

jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn(), patch: jest.fn() },
}));
jest.mock("axios");

const auth = axiosAuth as unknown as Record<"get" | "post" | "put" | "delete" | "patch", jest.Mock>;
const plano = axios as unknown as Record<"post" | "put" | "delete", jest.Mock>;
const PASO = { "X-Step-Up": "tok-de-prueba" };
const cuerpo = { requestId: "r-1", reason: "motivo de prueba" };

type Llamada = { nombre: string; correr: () => Promise<unknown>; metodo: "post" | "delete" };

/** Las del panel que mueven dinero (AdminActionsController), el paso del plan del alta y anular y emitir una factura. */
const CUBIERTAS: Llamada[] = [
  { nombre: "registrarPago", metodo: "post", correr: () => registrarPago("s-1", { requestId: "r", amount: 1, paidOn: "2026-12-10", method: "YAPE", operation: null, renew: true }) },
  { nombre: "extender", metodo: "post", correr: () => extender("s-1", { requestId: "r", newEndDate: "2026-12-30", reason: "x" }) },
  { nombre: "agregarAddOn", metodo: "post", correr: () => agregarAddOn("s-1", { requestId: "r", code: "C", amount: 1, courtesy: false, until: null, reason: "x" }) },
  { nombre: "quitarAddOn", metodo: "delete", correr: () => quitarAddOn("s-1", "C", cuerpo) },
  { nombre: "eximir", metodo: "post", correr: () => eximir("c-1", { requestId: "r", until: null, reason: "x" }) },
  { nombre: "quitarExencion", metodo: "delete", correr: () => quitarExencion("c-1", cuerpo) },
  { nombre: "suspender", metodo: "post", correr: () => suspender("c-1", cuerpo) },
  { nombre: "levantarSuspension", metodo: "delete", correr: () => levantarSuspension("c-1", cuerpo) },
  { nombre: "cambiarPlan", metodo: "post", correr: () => cambiarPlan("s-1", { requestId: "r", planId: "p", reason: "x" }) },
  { nombre: "deshacerCambioDePlan", metodo: "delete", correr: () => deshacerCambioDePlan("s-1", cuerpo) },
  { nombre: "programarBaja", metodo: "post", correr: () => programarBaja("s-1", cuerpo) },
  { nombre: "deshacerBaja", metodo: "delete", correr: () => deshacerBaja("s-1", cuerpo) },
  { nombre: "cortarAhora", metodo: "post", correr: () => cortarAhora("s-1", { ...cuerpo, companyId: "c-1", confirmation: "Empresa" }) },
  {
    nombre: "crearSuscripcionManual",
    metodo: "post",
    correr: () =>
      crearSuscripcionManual("u-1", {
        requestId: "r",
        planId: "p",
        startDate: "2026-12-10",
        addOns: [],
        payment: null,
        courtesyUntil: "2026-12-20",
        reason: "x",
        acquisition: { channel: "OTHER", partnerCode: null },
      }),
  },
  // Facturas SaaS (AdminInvoicesController): anular (T5-5a) y emitir en SUNAT (T5-5b).
  { nombre: "anularFactura", metodo: "post", correr: () => anularFactura("f-1", cuerpo) },
  { nombre: "emitirFactura", metodo: "post", correr: () => emitirFactura("f-1", { requestId: "r" }) },
];

/** La cabecera que viajó en la llamada (post: 3er argumento; delete: la config del 2do). */
function cabeceraEnviada(metodo: "post" | "delete"): unknown {
  const llamada = auth[metodo].mock.calls[0];
  const config = metodo === "post" ? llamada[2] : llamada[1];
  return config?.headers?.["X-Step-Up"];
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_SUBS = "https://subs.test/api/v1";
  process.env.NEXT_PUBLIC_API_USERS = "https://auth.test/api/v1";
  process.env.NEXT_PUBLIC_API_COMPANY = "https://company.test";
  for (const m of [auth.get, auth.post, auth.put, auth.delete, auth.patch, plano.post, plano.put, plano.delete]) {
    m.mockReset().mockResolvedValue({ data: {} });
  }
  tokenDePaso.limpiar();
});

afterAll(() => tokenDePaso.limpiar());

describe("rutas con dinero del panel", () => {
  it.each(CUBIERTAS)("$nombre suma X-Step-Up con un token vigente", async ({ correr, metodo }) => {
    tokenDePaso.guardar("tok-de-prueba", new Date(Date.now() + 10 * 60_000).toISOString());
    await correr();
    expect(cabeceraEnviada(metodo)).toBe("tok-de-prueba");
  });

  it.each(CUBIERTAS)("$nombre sin token no manda la cabecera (ni config de más)", async ({ correr, metodo }) => {
    await correr();
    expect(cabeceraEnviada(metodo)).toBeUndefined();
    if (metodo === "post") expect(auth.post.mock.calls[0]).toHaveLength(2);
    else expect(Object.keys(auth.delete.mock.calls[0][1])).toEqual(["data"]);
  });

  it.each(CUBIERTAS)("$nombre con el token vencido no lo manda", async ({ correr, metodo }) => {
    tokenDePaso.guardar("tok-de-prueba", new Date(Date.now() + 5_000).toISOString(), Date.now() - 60 * 60_000);
    await correr();
    expect(cabeceraEnviada(metodo)).toBeUndefined();
  });
});

describe("rutas heredadas de ms-subscription (subscriptionService, axios con el Bearer explícito)", () => {
  beforeEach(() => tokenDePaso.guardar("tok-de-prueba", new Date(Date.now() + 10 * 60_000).toISOString()));

  it("PUT /{id}/cancel", async () => {
    await cancelSubscription("jwt", "s1");
    expect(plano.put.mock.calls[0][2]).toEqual({ headers: { Authorization: "Bearer jwt", ...PASO } });
  });

  it("DELETE /{id}", async () => {
    await deleteSubscription("jwt", "s1");
    expect(plano.delete.mock.calls[0][1]).toEqual({ headers: { Authorization: "Bearer jwt", ...PASO } });
  });

  it("POST /subscriptions", async () => {
    await createSubscription("jwt", { userId: "u", planId: "p", payerEmail: "x@ejemplo.test", status: "ACTIVE" });
    expect(plano.post.mock.calls[0][2]).toEqual({ headers: { Authorization: "Bearer jwt", ...PASO } });
  });

  it("sin token, solo el Bearer", async () => {
    tokenDePaso.limpiar();
    await createSubscription("jwt", { userId: "u", planId: "p", payerEmail: "x@ejemplo.test" });
    expect(plano.post.mock.calls[0][2]).toEqual({ headers: { Authorization: "Bearer jwt" } });
  });
});

describe("las que no mueven dinero nunca lo mandan, aunque haya token", () => {
  beforeEach(() => tokenDePaso.guardar("tok-de-prueba", new Date(Date.now() + 10 * 60_000).toISOString()));

  const todasLasConfigs = () =>
    Object.values(auth)
      .flatMap((m) => m.mock.calls)
      .flatMap((args) => args.slice(1))
      .filter((a): a is { headers?: Record<string, string> } => typeof a === "object" && a !== null);

  it("ofertas, historial, preview, supuestos, canal y los pasos de cuenta, empresa y link del alta", async () => {
    await ofrecerAddOn("u-1", {
      requestId: "r",
      companyId: null,
      addOnCode: "C",
      channel: "WHATSAPP",
      responsible: null,
      message: "x",
      discount: "NONE",
    } as Parameters<typeof ofrecerAddOn>[1]);
    await getOfertas();
    auth.get.mockResolvedValueOnce({ data: [] });
    await getAdminActions();
    await previsualizarPlan("s-1", "p");
    await guardarSupuestos("2026-11", {} as Parameters<typeof guardarSupuestos>[1]);
    await cambiarCanal("u-1", {} as Parameters<typeof cambiarCanal>[1]);
    await asegurarDueño({ requestId: "r", existingUserId: "u-1" });
    await crearEmpresaAlta({ userId: "u-1", name: "E", ruc: null, billingAddress: "D", phone: "9", billingEmail: "f@ejemplo.test" });
    await invitar("u-1", { requestId: "r" });
    expect(todasLasConfigs().some((c) => c.headers && "X-Step-Up" in c.headers)).toBe(false);
  });

  it("las vistas previas (D5-6), la Activación (T5-3) y «Marcar avisado» (T5-5)", async () => {
    await previsualizarPago("s-1", { amount: null, paidOn: "2026-12-10", kind: "RENEWAL", renew: true } as Parameters<typeof previsualizarPago>[1]);
    await previsualizarAddOn("s-1", { code: "C", courtesy: false, amount: null });
    await previsualizarQuitarAddOn("s-1", "C");
    await previsualizarBaja("s-1");
    await previsualizarAlta("u-1", {} as Parameters<typeof previsualizarAlta>[1]);
    await cambiarActivacion("u-1", {} as Parameters<typeof cambiarActivacion>[1]);
    await activar("u-1", { requestId: "r" });
    await descartar("u-1", { requestId: "r", reason: "x" });
    await marcarAvisado("a-1", { requestId: "r", channel: "PHONE", note: null });
    expect(auth.post.mock.calls.length + auth.patch.mock.calls.length).toBe(9);
    expect(todasLasConfigs().some((c) => c.headers && "X-Step-Up" in c.headers)).toBe(false);
  });
});

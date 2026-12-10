/**
 * Tests: cambio de plan, bajas y cortar ahora del superadmin (FEAT-37 E3, `superadminActions`). Datos inventados.
 */
import axiosAuth from "@/lib/axiosAuth";
import {
  cambiarPlan,
  cortarAhora,
  deshacerBaja,
  deshacerCambioDePlan,
  previsualizarAddOn,
  previsualizarBaja,
  previsualizarPago,
  previsualizarPlan,
  previsualizarQuitarAddOn,
  programarBaja,
} from "../superadminActions";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), delete: jest.fn() } }));

const get = axiosAuth.get as jest.Mock;
const post = axiosAuth.post as jest.Mock;
const del = axiosAuth.delete as jest.Mock;
const BASE = "https://subs.test/api/v1/subscriptions/admin";
const SUB = "s 1";
const RESULTADO = { subscription: { id: "s 1" }, payment: null };

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_SUBS = "https://subs.test/api/v1";
  get.mockReset();
  post.mockReset();
  del.mockReset();
});

it("previsualizarPlan pide plan-preview con el planId y devuelve lo que calcula el backend", async () => {
  const preview = { kind: "UP", chargeToday: 90, currency: "PEN", effectiveOn: "2027-01-05", nextTotal: 189 };
  get.mockResolvedValue({ data: preview });
  await expect(previsualizarPlan(SUB, "p-2")).resolves.toBe(preview);
  expect(get).toHaveBeenCalledWith(`${BASE}/subscriptions/s%201/plan-preview`, { params: { planId: "p-2" }, timeout: 20_000 });
});

it("previsualizarSinCuelgue: el preview tiene su propio tope de 20 s (axiosAuth no trae uno)", async () => {
  get.mockResolvedValue({ data: { kind: "DOWN", chargeToday: null, currency: "PEN", effectiveOn: "2027-01-05", nextTotal: 99 } });
  await previsualizarPlan(SUB, "p-2");
  expect(get.mock.calls[0][1]).toMatchObject({ timeout: 20_000 });
  // Las otras llamadas del archivo no lo llevan: es solo del preview.
  post.mockResolvedValue({ data: RESULTADO });
  await cambiarPlan(SUB, { requestId: "r-1", planId: "p-2", reason: "x" });
  expect(post.mock.calls[0][2]).toBeUndefined();
});

it("cambiarPlan hace POST a /plan con el cuerpo tal cual, con o sin la diferencia", async () => {
  post.mockResolvedValue({ data: RESULTADO });
  const sinDiferencia = { requestId: "r-1", planId: "p-2", reason: "Pidió subir" };
  await expect(cambiarPlan(SUB, sinDiferencia)).resolves.toBe(RESULTADO);
  expect(post).toHaveBeenCalledWith(`${BASE}/subscriptions/s%201/plan`, sinDiferencia);

  const conDiferencia = {
    requestId: "r-2",
    planId: "p-2",
    difference: { amount: 30, paidOn: "2026-12-10", method: "YAPE" as const, operation: "OP-1" },
    reason: "Pidió subir",
  };
  await cambiarPlan(SUB, conDiferencia);
  expect(post).toHaveBeenLastCalledWith(`${BASE}/subscriptions/s%201/plan`, conDiferencia);
});

it("deshacerCambioDePlan hace DELETE a /plan-change con el cuerpo en data", async () => {
  del.mockResolvedValue({ data: RESULTADO });
  const body = { requestId: "r-3", reason: "Se arrepintió" };
  await expect(deshacerCambioDePlan(SUB, body)).resolves.toBe(RESULTADO);
  expect(del).toHaveBeenCalledWith(`${BASE}/subscriptions/s%201/plan-change`, { data: body });
});

it("programarBaja hace POST a /cancel", async () => {
  post.mockResolvedValue({ data: RESULTADO });
  const body = { requestId: "r-4", reason: "Cierra el negocio" };
  await expect(programarBaja(SUB, body)).resolves.toBe(RESULTADO);
  expect(post).toHaveBeenCalledWith(`${BASE}/subscriptions/s%201/cancel`, body);
});

it("deshacerBaja hace DELETE a /cancel y devuelve lo que no vuelve", async () => {
  const deshecha = {
    subscription: { id: "s 1" },
    rucsNotRestored: 2,
    scheduledFlowsNotRestored: [{ subscriptionId: "s-2", startDate: "2026-12-21" }],
  };
  del.mockResolvedValue({ data: deshecha });
  const body = { requestId: "r-5", reason: "Volvió" };
  await expect(deshacerBaja(SUB, body)).resolves.toBe(deshecha);
  expect(del).toHaveBeenCalledWith(`${BASE}/subscriptions/s%201/cancel`, { data: body });
});

it("cortarAhora hace POST a /cancel-now con la empresa y el nombre escrito", async () => {
  post.mockResolvedValue({ data: RESULTADO });
  const body = { requestId: "r-6", reason: "Fraude", companyId: "c-1", confirmation: "Tienda Demo" };
  await expect(cortarAhora(SUB, body)).resolves.toBe(RESULTADO);
  expect(post).toHaveBeenCalledWith(`${BASE}/subscriptions/s%201/cancel-now`, body);
});

it("un error del backend sube tal cual, para que mensajeError lo lea", async () => {
  const error = Object.assign(new Error("Request failed"), { response: { status: 409, data: { code: "SAME_PLAN" } } });
  post.mockRejectedValue(error);
  await expect(cambiarPlan(SUB, { requestId: "r-1", planId: "p-1", reason: "x" })).rejects.toBe(error);
});

describe("vistas previas de los diálogos (D5-6)", () => {
  const signal = new AbortController().signal;

  it("previsualizarPago hace POST a payments/preview con el cuerpo, tope de 10 s y la señal para cancelar", async () => {
    const previa = { currency: "PEN", kind: "RENEWAL", suggestedAmount: 99, coverage: null, durationDays: 30, warnings: [] };
    post.mockResolvedValue({ data: previa });
    const body = { amount: null, paidOn: "2026-12-10", kind: "RENEWAL" as const, renew: false };
    await expect(previsualizarPago(SUB, body, signal)).resolves.toBe(previa);
    expect(post).toHaveBeenCalledWith(`${BASE}/subscriptions/s%201/payments/preview`, body, { timeout: 10_000, signal });
  });

  it("previsualizarAddOn hace POST a add-ons/preview", async () => {
    post.mockResolvedValue({ data: { code: "ia" } });
    const body = { code: "ia", courtesy: false, amount: null };
    await previsualizarAddOn(SUB, body, signal);
    expect(post).toHaveBeenCalledWith(`${BASE}/subscriptions/s%201/add-ons/preview`, body, { timeout: 10_000, signal });
  });

  it("previsualizarQuitarAddOn y previsualizarBaja hacen POST sin cuerpo", async () => {
    post.mockResolvedValue({ data: {} });
    await previsualizarQuitarAddOn(SUB, "ia b", signal);
    expect(post).toHaveBeenCalledWith(`${BASE}/subscriptions/s%201/add-ons/ia%20b/remove-preview`, undefined, { timeout: 10_000, signal });
    await previsualizarBaja(SUB, signal);
    expect(post).toHaveBeenLastCalledWith(`${BASE}/subscriptions/s%201/cancel-preview`, undefined, { timeout: 10_000, signal });
  });
});

/**
 * Tests: superadminActivacion — URL exacta de cada ruta de la Activación (FEAT-37 T5-3) y que devuelve el cuerpo.
 */
import axiosAuth from "@/lib/axiosAuth";
import { activar, cambiarActivacion, descartar, getActivacion, getActivacionDe, getPlatformAdmins } from "../superadminActivacion";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), patch: jest.fn(), post: jest.fn() } }));

const get = axiosAuth.get as jest.Mock;
const patch = axiosAuth.patch as jest.Mock;
const post = axiosAuth.post as jest.Mock;
const BASE = "https://subs.test/api/v1/subscriptions/admin/onboarding";
const USER = "0a0a0a0a-0000-4000-8000-000000000001";

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_SUBS = "https://subs.test/api/v1";
  process.env.NEXT_PUBLIC_API_USERS = "https://auth.test/api/v1";
  [get, patch, post].forEach((m) => m.mockReset().mockResolvedValue({ data: { ok: true } }));
});

it("la cola sin estados pide la de siempre", async () => {
  await expect(getActivacion()).resolves.toEqual({ ok: true });
  expect(get).toHaveBeenCalledWith(BASE, { params: undefined });
});

it("con estados los manda separados por coma", async () => {
  await getActivacion(["ACTIVE", "DISCARDED"]);
  expect(get).toHaveBeenCalledWith(BASE, { params: { estado: "ACTIVE,DISCARDED" } });
});

it("la ficha de un dueño", async () => {
  await getActivacionDe(USER);
  expect(get).toHaveBeenCalledWith(`${BASE}/${USER}`);
});

it("PATCH con el cuerpo tal cual", async () => {
  const body = { requestId: "r-1", training: { done: true, date: "2026-12-08", note: "por Meet" } };
  await expect(cambiarActivacion(USER, body)).resolves.toEqual({ ok: true });
  expect(patch).toHaveBeenCalledWith(`${BASE}/${USER}`, body);
});

it("activar y descartar", async () => {
  await activar(USER, { requestId: "r-2" });
  expect(post).toHaveBeenCalledWith(`${BASE}/${USER}/activate`, { requestId: "r-2" });
  await descartar(USER, { requestId: "r-3", reason: "no contesta" });
  expect(post).toHaveBeenCalledWith(`${BASE}/${USER}/discard`, { requestId: "r-3", reason: "no contesta" });
});

it("los superadmins salen de ms-auth", async () => {
  await getPlatformAdmins();
  expect(get).toHaveBeenCalledWith("https://auth.test/api/v1/auth/admin/platform-admins");
});

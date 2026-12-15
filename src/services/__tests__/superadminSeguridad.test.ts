/**
 * Tests: servicio de la 2FA del superadmin (FEAT-37 T5-8): rutas de ms-auth y cuerpos. Códigos inventados.
 */
import axiosAuth from "@/lib/axiosAuth";
import {
  activarDosPasos,
  desactivarDosPasos,
  getEstadoDosPasos,
  iniciarDosPasos,
  pedirTokenDePaso,
  regenerarCodigos,
  resetearDosPasosDe,
} from "../superadminSeguridad";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));

const get = axiosAuth.get as jest.Mock;
const post = axiosAuth.post as jest.Mock;
const BASE = "https://auth.test/api/v1/auth/admin/2fa";

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_USERS = "https://auth.test/api/v1";
  get.mockReset().mockResolvedValue({ data: { enabled: false, pending: false, backupCodesLeft: 0, lockedUntil: null } });
  post.mockReset().mockResolvedValue({ data: {} });
});

it("estado: GET /2fa", async () => {
  await expect(getEstadoDosPasos()).resolves.toMatchObject({ enabled: false });
  expect(get).toHaveBeenCalledWith(BASE);
});

it("activar: setup con la contraseña y activate con el código", async () => {
  post.mockResolvedValueOnce({ data: { otpauthUri: "otpauth://totp/x", secret: "ABCD" } });
  await expect(iniciarDosPasos("clave-de-prueba")).resolves.toEqual({ otpauthUri: "otpauth://totp/x", secret: "ABCD" });
  expect(post).toHaveBeenCalledWith(`${BASE}/setup`, { password: "clave-de-prueba" });
  await activarDosPasos("123456");
  expect(post).toHaveBeenLastCalledWith(`${BASE}/activate`, { code: "123456" });
});

it("step-up manda la credencial tal cual (sin audience = ms-subscription); disable y backup-codes suman la contraseña", async () => {
  await pedirTokenDePaso({ code: "123456" });
  expect(post).toHaveBeenLastCalledWith(`${BASE}/step-up`, { code: "123456" });
  await pedirTokenDePaso({ code: "123456" }, "ms-subscription");
  expect(post).toHaveBeenLastCalledWith(`${BASE}/step-up`, { code: "123456" });
  await pedirTokenDePaso({ backupCode: "abcde-fgh23" }, "ms-auth");
  expect(post).toHaveBeenLastCalledWith(`${BASE}/step-up`, { backupCode: "abcde-fgh23", audience: "ms-auth" });
  await desactivarDosPasos({ backupCode: "abcde-fgh23" }, "clave-de-prueba");
  expect(post).toHaveBeenLastCalledWith(`${BASE}/disable`, { backupCode: "abcde-fgh23", password: "clave-de-prueba" });
  await regenerarCodigos({ code: "654321" }, "clave-de-prueba");
  expect(post).toHaveBeenLastCalledWith(`${BASE}/backup-codes`, { code: "654321", password: "clave-de-prueba" });
});

it("reset de otro superadmin: pide un token con audience ms-auth y lo usa solo en el reset", async () => {
  post
    .mockResolvedValueOnce({ data: { stepUpToken: "tok-reset", expiresAt: "2026-12-10T15:10:00Z" } })
    .mockResolvedValueOnce({ data: { userId: "u-2", reset: true } });
  const cuerpo = { requestId: "11111111-1111-4111-8111-111111111111", reason: "Perdió el teléfono" };
  await expect(resetearDosPasosDe("u-2", cuerpo, { code: "123456" })).resolves.toEqual({ userId: "u-2", reset: true });
  expect(post).toHaveBeenNthCalledWith(1, `${BASE}/step-up`, { code: "123456", audience: "ms-auth" });
  expect(post).toHaveBeenNthCalledWith(2, "https://auth.test/api/v1/auth/admin/users/u-2/2fa/reset", cuerpo, {
    headers: { "X-Step-Up": "tok-reset" },
  });
});

it("si el código para el reset no vale, no se llama al reset", async () => {
  post.mockRejectedValueOnce(Object.assign(new Error("422"), { response: { status: 422, data: { code: "INVALID_CODE" } } }));
  await expect(resetearDosPasosDe("u-2", { requestId: "r", reason: "x" }, { code: "111111" })).rejects.toThrow("422");
  expect(post).toHaveBeenCalledTimes(1);
});

it("sin la variable usa localhost", async () => {
  delete process.env.NEXT_PUBLIC_API_USERS;
  await getEstadoDosPasos();
  expect(get).toHaveBeenCalledWith("http://localhost:8080/api/v1/auth/admin/2fa");
});

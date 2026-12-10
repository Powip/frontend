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

it("activar: setup sin cuerpo y activate con el código", async () => {
  post.mockResolvedValueOnce({ data: { otpauthUri: "otpauth://totp/x", secret: "ABCD" } });
  await expect(iniciarDosPasos()).resolves.toEqual({ otpauthUri: "otpauth://totp/x", secret: "ABCD" });
  expect(post).toHaveBeenCalledWith(`${BASE}/setup`);
  await activarDosPasos("123456");
  expect(post).toHaveBeenLastCalledWith(`${BASE}/activate`, { code: "123456" });
});

it("step-up, disable y backup-codes mandan la credencial tal cual (código o respaldo)", async () => {
  await pedirTokenDePaso({ code: "123456" });
  expect(post).toHaveBeenLastCalledWith(`${BASE}/step-up`, { code: "123456" });
  await desactivarDosPasos({ backupCode: "abcde-fgh23" });
  expect(post).toHaveBeenLastCalledWith(`${BASE}/disable`, { backupCode: "abcde-fgh23" });
  await regenerarCodigos({ code: "654321" });
  expect(post).toHaveBeenLastCalledWith(`${BASE}/backup-codes`, { code: "654321" });
});

it("sin la variable usa localhost", async () => {
  delete process.env.NEXT_PUBLIC_API_USERS;
  await getEstadoDosPasos();
  expect(get).toHaveBeenCalledWith("http://localhost:8080/api/v1/auth/admin/2fa");
});

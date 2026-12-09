/**
 * Tests: servicio de las acciones sobre usuarios del superadmin (FEAT-37 T3-4, FU1). Cada llamada va con axiosAuth a la
 * ruta real de ms-auth (`/api/v1/auth/admin/users/{id}/...`) con el cuerpo que espera, y devuelve lo que contesta.
 */
import axiosAuth from "@/lib/axiosAuth";
import { cambiarEstado, cambiarRol, editarPerfil, getPerfilUsuario, mandarLinkContrasena } from "../superadminUsuarios";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), put: jest.fn() } }));

const get = axiosAuth.get as jest.Mock;
const post = axiosAuth.post as jest.Mock;
const put = axiosAuth.put as jest.Mock;
const AUTH = "https://auth.test/api/v1/auth/admin/users";

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_USERS = "https://auth.test/api/v1";
  get.mockReset();
  post.mockReset();
  put.mockReset();
});

it("cambiarEstado: POST /users/{id}/status con requestId, active y motivo", async () => {
  post.mockResolvedValue({ data: { userId: "u-1", active: false } });
  const body = { requestId: "r-1", active: false, reason: "Dejó el equipo" };
  await expect(cambiarEstado("u-1", body)).resolves.toEqual({ userId: "u-1", active: false });
  expect(post).toHaveBeenCalledWith(`${AUTH}/u-1/status`, body);
});

it("cambiarRol: PUT /users/{id}/role con requestId, roleName y motivo", async () => {
  put.mockResolvedValue({ data: { userId: "u-1", role: "VENTAS", ownerChanged: true } });
  const body = { requestId: "r-2", roleName: "VENTAS", reason: "Pidió el cambio" };
  await expect(cambiarRol("u-1", body)).resolves.toEqual({ userId: "u-1", role: "VENTAS", ownerChanged: true });
  expect(put).toHaveBeenCalledWith(`${AUTH}/u-1/role`, body);
});

it("mandarLinkContrasena: POST /users/{id}/password-link solo con requestId; devuelve solo el correo enmascarado", async () => {
  post.mockResolvedValue({ data: { sentTo: "j•••@dominio.test" } });
  await expect(mandarLinkContrasena("u-1", { requestId: "r-3" })).resolves.toEqual({ sentTo: "j•••@dominio.test" });
  expect(post).toHaveBeenCalledWith(`${AUTH}/u-1/password-link`, { requestId: "r-3" });
});

it("editarPerfil: PUT /users/{id}/profile con lo que cambió, sin campos de más", async () => {
  const resumen = { id: "u-1", name: "Ana", status: true };
  put.mockResolvedValue({ data: resumen });
  const body = { requestId: "r-4", reason: "Corrección pedida", phoneNumber: "988777666", district: "Distrito de prueba" };
  await expect(editarPerfil("u-1", body)).resolves.toBe(resumen);
  expect(put).toHaveBeenCalledWith(`${AUTH}/u-1/profile`, body);
  expect(Object.keys(put.mock.calls[0][1]).sort()).toEqual(["district", "phoneNumber", "reason", "requestId"]);
});

it("getPerfilUsuario: GET /users/{id}/profile (la lectura del superadmin) y devuelve los datos tal cual, con sus null", async () => {
  const perfil = { id: "u-1", name: "Ana", surname: null, phoneNumber: null, identityDocument: "00000001", address: null, district: null };
  get.mockResolvedValue({ data: perfil });
  await expect(getPerfilUsuario("u-1")).resolves.toBe(perfil);
  expect(get).toHaveBeenCalledWith(`${AUTH}/u-1/profile`);
});

it("el id de la cuenta va codificado en la ruta", async () => {
  post.mockResolvedValue({ data: {} });
  await mandarLinkContrasena("a/b?c", { requestId: "r" });
  expect(post).toHaveBeenCalledWith(`${AUTH}/a%2Fb%3Fc/password-link`, { requestId: "r" });
});

it("sin la variable usa ms-auth local", async () => {
  delete process.env.NEXT_PUBLIC_API_USERS;
  post.mockResolvedValue({ data: {} });
  await cambiarEstado("u-1", { requestId: "r", active: true, reason: "x" });
  expect(post).toHaveBeenCalledWith("http://localhost:8080/api/v1/auth/admin/users/u-1/status", expect.anything());
});

it("un error del backend sube tal cual, para que el diálogo lea su código", async () => {
  const error = Object.assign(new Error("Request failed"), { response: { status: 409, data: { code: "SELF" } } });
  post.mockRejectedValue(error);
  await expect(cambiarEstado("u-1", { requestId: "r", active: false, reason: "x" })).rejects.toBe(error);
});

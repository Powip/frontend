/**
 * Tests: superadminPlataforma — las partes que pide el navegador van a la ruta de servidor (`/api/superadmin/plataforma`),
 * con la sesión; nunca a la ruta interna del servicio (esa pide el token interno, que no sale del servidor).
 */
import axiosAuth from "@/lib/axiosAuth";
import { getComprobantesEmpresa } from "../superadminPlataforma";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn() } }));

const get = axiosAuth.get as jest.Mock;

beforeEach(() => {
  get.mockReset();
  get.mockResolvedValue({ data: { ok: false } });
});

it("los comprobantes de una empresa (T5-4) se piden al BFF con parte y companyId como parámetros", async () => {
  await expect(getComprobantesEmpresa("0a0a0a0a-1111-4222-8333-444444444444")).resolves.toEqual({ ok: false });
  expect(get).toHaveBeenCalledWith("/api/superadmin/plataforma", {
    params: { parte: "comprobantes", companyId: "0a0a0a0a-1111-4222-8333-444444444444" },
  });
});

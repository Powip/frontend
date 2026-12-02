/**
 * Tests: superadminService — URL exacta de cada lectura del superadmin y que devuelve el cuerpo.
 */
import axiosAuth from "@/lib/axiosAuth";
import {
  getAdminClients,
  getAdminOverview,
  getClientPayments,
  getPlatformUsage,
  getUsersSummary,
} from "../superadminService";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn() } }));

const get = axiosAuth.get as jest.Mock;

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_SUBS = "https://subs.test/api/v1";
  process.env.NEXT_PUBLIC_API_USERS = "https://auth.test/api/v1";
  process.env.NEXT_PUBLIC_API_VENTAS = "https://ventas.test";
  get.mockReset();
  get.mockResolvedValue({ data: { ok: true } });
});

it("overview pide 12 meses a ms-subscription", async () => {
  await expect(getAdminOverview()).resolves.toEqual({ ok: true });
  expect(get).toHaveBeenCalledWith("https://subs.test/api/v1/subscriptions/admin/overview", {
    params: { months: 12 },
  });
});

it("clients lee el listado de ms-subscription", async () => {
  await getAdminClients();
  expect(get).toHaveBeenCalledWith("https://subs.test/api/v1/subscriptions/admin/clients");
});

it("los pagos de un cliente van con el id codificado", async () => {
  await getClientPayments("u 1/x");
  expect(get).toHaveBeenCalledWith("https://subs.test/api/v1/subscriptions/admin/clients/u%201%2Fx/payments");
});

it("el listado liviano de usuarios sale de ms-auth", async () => {
  await getUsersSummary();
  expect(get).toHaveBeenCalledWith("https://auth.test/api/v1/auth/users/summary");
});

it("el uso por empresa sale de ms-ventas", async () => {
  await getPlatformUsage();
  expect(get).toHaveBeenCalledWith("https://ventas.test/order-header/summary/platform");
});

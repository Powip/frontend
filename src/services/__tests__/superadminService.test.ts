/**
 * Tests: superadminService — URL exacta de cada lectura del superadmin y que devuelve el cuerpo.
 */
import axiosAuth from "@/lib/axiosAuth";
import {
  getAdminClients,
  getAdminCohorts,
  getAdminInsights,
  getAdminOverview,
  getClientPayments,
  getCompanyProfile,
  getPlatformCod,
  getPlatformFraud,
  getPlatformUsage,
  getSuperadminCompanies,
  getUsersSummary,
} from "../superadminService";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn() } }));

const get = axiosAuth.get as jest.Mock;

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_SUBS = "https://subs.test/api/v1";
  process.env.NEXT_PUBLIC_API_USERS = "https://auth.test/api/v1";
  process.env.NEXT_PUBLIC_API_VENTAS = "https://ventas.test";
  process.env.NEXT_PUBLIC_API_COMPANY = "https://company.test";
  get.mockReset();
  get.mockResolvedValue({ data: { ok: true } });
});

it("overview pide 12 meses a ms-subscription", async () => {
  await expect(getAdminOverview()).resolves.toEqual({ ok: true });
  expect(get).toHaveBeenCalledWith("https://subs.test/api/v1/subscriptions/admin/overview", {
    params: { months: 12 },
  });
});

it("cohortes pide 12 meses a ms-subscription (T5-2)", async () => {
  await expect(getAdminCohorts()).resolves.toEqual({ ok: true });
  expect(get).toHaveBeenCalledWith("https://subs.test/api/v1/subscriptions/admin/cohorts", { params: { months: 12 } });
});

it("clients lee el listado de ms-subscription", async () => {
  await getAdminClients();
  expect(get).toHaveBeenCalledWith("https://subs.test/api/v1/subscriptions/admin/clients");
});

it("insights lee lo ya calculado de ms-subscription", async () => {
  await expect(getAdminInsights()).resolves.toEqual({ ok: true });
  expect(get).toHaveBeenCalledWith("https://subs.test/api/v1/subscriptions/admin/insights");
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

it("el perfil de una empresa (T5-4) sale de ms-ventas con la sesión, por 30 días y con el id codificado", async () => {
  await expect(getCompanyProfile("0a0a0a0a-1111-4222-8333-444444444444")).resolves.toEqual({ ok: true });
  expect(get).toHaveBeenCalledWith(
    "https://ventas.test/order-header/summary/company/0a0a0a0a-1111-4222-8333-444444444444/profile",
    { params: { days: 30 } },
  );
  await getCompanyProfile("x/../y");
  expect(get).toHaveBeenLastCalledWith("https://ventas.test/order-header/summary/company/x%2F..%2Fy/profile", { params: { days: 30 } });
});

it("el COD y las señales de riesgo de la red (T5-6) salen de ms-ventas con la sesión", async () => {
  await getPlatformCod();
  expect(get).toHaveBeenLastCalledWith("https://ventas.test/order-header/summary/platform/cod");
  await getPlatformFraud();
  expect(get).toHaveBeenLastCalledWith("https://ventas.test/order-header/summary/platform/fraud");
});

it("empresas se leen con axiosAuth (renueva la sesión vencida) y con el mismo formato de siempre", async () => {
  get.mockResolvedValue({ data: [{ id: "c1", name: "Empresa 1", user_id: "u1", stores: null, created_at: "2026-10-01T00:00:00Z" }] });
  const empresas = await getSuperadminCompanies();
  expect(get).toHaveBeenCalledWith("https://company.test/company?includeStores=true");
  expect(empresas[0]).toEqual(expect.objectContaining({ id: "c1", name: "Empresa 1", userId: "u1", stores: [], createdAt: "2026-10-01T00:00:00Z" }));
});

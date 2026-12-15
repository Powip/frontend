/**
 * Tests: hooks de la tanda 5 del superadmin (T5-2, T5-4, T5-6) — cada uno guarda bajo `["superadmin", …]` (así «Actualizar»
 * y las acciones los vuelven a pedir), solo pide con sesión de superadmin, y los de la ficha solo con una empresa.
 */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";

import { useAdminCohorts, useCompanyProfile, useComprobantesEmpresa, usePlatformCod, usePlatformFraud } from "../useSuperadminData";

const mockAuth: { current: unknown } = { current: null };
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: mockAuth.current }) }));
jest.mock("@/config/permissions.config", () => ({ isSuperadmin: (u?: { platformAdmin?: boolean }) => !!u?.platformAdmin }));
jest.mock("@/services/superadminActions", () => ({}));
jest.mock("@/services/superadminAlta", () => ({}));
jest.mock("@/services/superadminUnitEconomics", () => ({}));
jest.mock("@/services/onboardingService", () => ({}));
jest.mock("@/services/superadminPlataforma", () => ({ getComprobantesEmpresa: jest.fn() }));
jest.mock("@/services/superadminService", () => ({
  getAdminCohorts: jest.fn(),
  getCompanyProfile: jest.fn(),
  getPlatformCod: jest.fn(),
  getPlatformFraud: jest.fn(),
}));

import { getComprobantesEmpresa } from "@/services/superadminPlataforma";
import { getAdminCohorts, getCompanyProfile, getPlatformCod, getPlatformFraud } from "@/services/superadminService";

const SUPERADMIN = { accessToken: "t", user: { platformAdmin: true } };
const EMPRESA = "0a0a0a0a-1111-4222-8333-444444444444";

function envoltorio() {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.current = SUPERADMIN;
  for (const f of [getAdminCohorts, getCompanyProfile, getPlatformCod, getPlatformFraud, getComprobantesEmpresa]) {
    (f as jest.Mock).mockResolvedValue({ ok: true });
  }
});

it.each([
  ["cohortes", () => useAdminCohorts(), ["superadmin", "cohorts"], getAdminCohorts],
  ["COD de la red", () => usePlatformCod(), ["superadmin", "platform-cod"], getPlatformCod],
  ["señales de riesgo", () => usePlatformFraud(), ["superadmin", "platform-fraud"], getPlatformFraud],
  ["perfil de la empresa", () => useCompanyProfile(EMPRESA), ["superadmin", "company-profile", EMPRESA], getCompanyProfile],
  ["comprobantes de la empresa", () => useComprobantesEmpresa(EMPRESA), ["superadmin", "company-documents", EMPRESA], getComprobantesEmpresa],
] as const)("%s: guarda la respuesta bajo su clave de superadmin", async (_nombre, hook, clave, servicio) => {
  const { client, wrapper } = envoltorio();
  const { result } = renderHook(hook, { wrapper });
  await waitFor(() => expect(result.current.data).toEqual({ ok: true }));
  expect(client.getQueryData([...clave])).toEqual({ ok: true });
  expect(servicio).toHaveBeenCalledTimes(1);
});

it("cohortes pide 12 meses; el perfil y los comprobantes, la empresa de la ficha", async () => {
  const { wrapper } = envoltorio();
  renderHook(() => [useAdminCohorts(), useCompanyProfile(EMPRESA), useComprobantesEmpresa(EMPRESA)], { wrapper });
  await waitFor(() => expect(getComprobantesEmpresa).toHaveBeenCalled());
  expect(getAdminCohorts).toHaveBeenCalledWith(12);
  expect(getCompanyProfile).toHaveBeenCalledWith(EMPRESA);
  expect(getComprobantesEmpresa).toHaveBeenCalledWith(EMPRESA);
});

it("la ficha sin empresa no pide perfil ni comprobantes", () => {
  const { wrapper } = envoltorio();
  renderHook(() => [useCompanyProfile(null), useComprobantesEmpresa(null)], { wrapper });
  expect(getCompanyProfile).not.toHaveBeenCalled();
  expect(getComprobantesEmpresa).not.toHaveBeenCalled();
});

it("sin sesión de superadmin no pide nada", () => {
  mockAuth.current = { accessToken: "t", user: { platformAdmin: false } };
  const { wrapper } = envoltorio();
  renderHook(() => [useAdminCohorts(), usePlatformCod(), usePlatformFraud(), useCompanyProfile(EMPRESA), useComprobantesEmpresa(EMPRESA)], { wrapper });
  for (const f of [getAdminCohorts, getCompanyProfile, getPlatformCod, getPlatformFraud, getComprobantesEmpresa]) expect(f).not.toHaveBeenCalled();
});

it("ante un 403 no reintenta (permiso)", async () => {
  (getPlatformFraud as jest.Mock).mockRejectedValue({ response: { status: 403 } });
  const { wrapper } = envoltorio();
  const { result } = renderHook(() => usePlatformFraud(), { wrapper });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(getPlatformFraud).toHaveBeenCalledTimes(1);
});

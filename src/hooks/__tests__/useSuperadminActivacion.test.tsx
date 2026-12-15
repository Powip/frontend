/**
 * Tests: hooks de la Activación (FEAT-37 T5-3) — guardan bajo `["superadmin", …]` (las acciones los vuelven a pedir), la
 * cola de siempre se comparte entre Altas y el Resumen, y nada se pide sin sesión de superadmin o sin lo que hace falta.
 */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";

import { useActivacion, useActivacionDe, useAdminInsights, usePlatformAdmins } from "../useSuperadminData";

const mockAuth: { current: unknown } = { current: null };
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: mockAuth.current }) }));
jest.mock("@/config/permissions.config", () => ({ isSuperadmin: (u?: { platformAdmin?: boolean }) => !!u?.platformAdmin }));
jest.mock("@/services/superadminActions", () => ({}));
jest.mock("@/services/superadminAlta", () => ({}));
jest.mock("@/services/superadminUnitEconomics", () => ({}));
jest.mock("@/services/onboardingService", () => ({}));
jest.mock("@/services/superadminPlataforma", () => ({}));
jest.mock("@/services/superadminService", () => ({ getAdminInsights: jest.fn() }));
jest.mock("@/services/superadminActivacion", () => ({
  getActivacion: jest.fn(),
  getActivacionDe: jest.fn(),
  getPlatformAdmins: jest.fn(),
}));

import { getActivacion, getActivacionDe, getPlatformAdmins } from "@/services/superadminActivacion";
import { getAdminInsights } from "@/services/superadminService";

const SUPERADMIN = { accessToken: "t", user: { platformAdmin: true } };
const USER = "0a0a0a0a-0000-4000-8000-000000000001";

function envoltorio() {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.current = SUPERADMIN;
  for (const f of [getActivacion, getActivacionDe, getPlatformAdmins, getAdminInsights]) (f as jest.Mock).mockResolvedValue({ ok: true });
});

it("la cola de siempre va bajo «cola» y se pide una sola vez aunque la usen dos pantallas", async () => {
  const { client, wrapper } = envoltorio();
  const { result } = renderHook(() => [useActivacion(), useActivacion(null)], { wrapper });
  await waitFor(() => expect(result.current[0].data).toEqual({ ok: true }));
  expect(client.getQueryData(["superadmin", "onboarding", "cola"])).toEqual({ ok: true });
  expect(getActivacion).toHaveBeenCalledTimes(1);
  expect(getActivacion).toHaveBeenCalledWith(null);
});

it("con estados pide solo esos, bajo su propia clave", async () => {
  const { client, wrapper } = envoltorio();
  const { result } = renderHook(() => useActivacion(["LEGACY"]), { wrapper });
  await waitFor(() => expect(result.current.data).toEqual({ ok: true }));
  expect(getActivacion).toHaveBeenCalledWith(["LEGACY"]);
  expect(client.getQueryData(["superadmin", "onboarding", "LEGACY"])).toEqual({ ok: true });
});

it("apagada no pide", () => {
  const { wrapper } = envoltorio();
  renderHook(() => [useActivacion(["ACTIVE"], false), usePlatformAdmins(false), useAdminInsights(false), useActivacionDe(null)], { wrapper });
  expect(getActivacion).not.toHaveBeenCalled();
  expect(getPlatformAdmins).not.toHaveBeenCalled();
  expect(getAdminInsights).not.toHaveBeenCalled();
  expect(getActivacionDe).not.toHaveBeenCalled();
});

it("la ficha y los superadmins guardan bajo su clave", async () => {
  const { client, wrapper } = envoltorio();
  const { result } = renderHook(() => [useActivacionDe(USER), usePlatformAdmins(true)], { wrapper });
  await waitFor(() => expect(result.current[1].data).toEqual({ ok: true }));
  await waitFor(() => expect(result.current[0].data).toEqual({ ok: true }));
  expect(getActivacionDe).toHaveBeenCalledWith(USER);
  expect(client.getQueryData(["superadmin", "onboarding-detail", USER])).toEqual({ ok: true });
  expect(client.getQueryData(["superadmin", "platform-admins"])).toEqual({ ok: true });
});

it("sin sesión de superadmin no pide nada", () => {
  mockAuth.current = { accessToken: "t", user: { platformAdmin: false } };
  const { wrapper } = envoltorio();
  renderHook(() => [useActivacion(), useActivacionDe(USER), usePlatformAdmins(true)], { wrapper });
  for (const f of [getActivacion, getActivacionDe, getPlatformAdmins]) expect(f).not.toHaveBeenCalled();
});

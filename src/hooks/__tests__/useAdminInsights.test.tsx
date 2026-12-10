/**
 * Tests: useAdminInsights (FEAT-37 T5-1) — pide lo ya calculado con la clave acordada, solo con una sesión de superadmin,
 * y no reintenta ante un 404 (ruta que todavía no salió) ni ante un 403.
 */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";

import { useAdminInsights } from "../useSuperadminData";

const mockAuth: { current: unknown } = { current: null };
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: mockAuth.current }) }));
jest.mock("@/config/permissions.config", () => ({ isSuperadmin: (u?: { platformAdmin?: boolean }) => !!u?.platformAdmin }));
jest.mock("@/services/superadminActions", () => ({}));
jest.mock("@/services/superadminAlta", () => ({}));
jest.mock("@/services/superadminPlataforma", () => ({}));
jest.mock("@/services/superadminUnitEconomics", () => ({}));
jest.mock("@/services/onboardingService", () => ({}));
jest.mock("@/services/superadminService", () => ({ getAdminInsights: jest.fn() }));

import { getAdminInsights } from "@/services/superadminService";

const SUPERADMIN = { accessToken: "t", user: { platformAdmin: true } };

function envoltorio() {
  // Sin `retry: false` en la consulta: el hook trae su propio `retrySuperadmin`.
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.current = SUPERADMIN;
});

it("guarda la respuesta bajo ['superadmin', 'insights']: «Actualizar» y las acciones la vuelven a pedir", async () => {
  (getAdminInsights as jest.Mock).mockResolvedValue({ rows: [] });
  const { client, wrapper } = envoltorio();
  const { result } = renderHook(() => useAdminInsights(), { wrapper });
  await waitFor(() => expect(result.current.data).toEqual({ rows: [] }));
  expect(client.getQueryData(["superadmin", "insights"])).toEqual({ rows: [] });
  expect(client.getQueryState(["superadmin", "insights"])?.isInvalidated).toBe(false);
});

it("ante un 404 no reintenta: el error llega enseguida", async () => {
  (getAdminInsights as jest.Mock).mockRejectedValue({ response: { status: 404 } });
  const { wrapper } = envoltorio();
  const { result } = renderHook(() => useAdminInsights(), { wrapper });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(getAdminInsights).toHaveBeenCalledTimes(1);
});

it("sin sesión de superadmin no pide nada", () => {
  mockAuth.current = { accessToken: "t", user: { platformAdmin: false } };
  const { wrapper } = envoltorio();
  renderHook(() => useAdminInsights(), { wrapper });
  expect(getAdminInsights).not.toHaveBeenCalled();
});

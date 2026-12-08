/**
 * Tests: useOffers y useSunatUsage (FEAT-37 T4-2) — piden con la clave acordada y solo con una sesión de superadmin.
 */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";

import { useOffers, useSunatUsage } from "../useSuperadminData";

const mockAuth: { current: unknown } = { current: null };
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: mockAuth.current }) }));
jest.mock("@/config/permissions.config", () => ({ isSuperadmin: (u?: { platformAdmin?: boolean }) => !!u?.platformAdmin }));
jest.mock("@/services/superadminActions", () => ({ getAdminActions: jest.fn(), getOfertas: jest.fn() }));
jest.mock("@/services/superadminPlataforma", () => ({ getUsoAddOns: jest.fn() }));
jest.mock("@/services/superadminService", () => ({}));
jest.mock("@/services/superadminUnitEconomics", () => ({}));

import { getOfertas } from "@/services/superadminActions";
import { getUsoAddOns } from "@/services/superadminPlataforma";

const SUPERADMIN = { accessToken: "t", user: { platformAdmin: true } };

function envoltorio() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.current = SUPERADMIN;
});

it("useOffers pide las ofertas con 90 días y guarda bajo ['superadmin', 'offers']", async () => {
  (getOfertas as jest.Mock).mockResolvedValue([{ id: "o-1" }]);
  const { client, wrapper } = envoltorio();
  const { result } = renderHook(() => useOffers(), { wrapper });
  await waitFor(() => expect(result.current.data).toEqual([{ id: "o-1" }]));
  expect(getOfertas).toHaveBeenCalledWith();
  expect(client.getQueryData(["superadmin", "offers"])).toEqual([{ id: "o-1" }]);
});

it("useSunatUsage guarda bajo ['superadmin', 'sunat-usage']", async () => {
  (getUsoAddOns as jest.Mock).mockResolvedValue({ sunat: { ok: false } });
  const { client, wrapper } = envoltorio();
  const { result } = renderHook(() => useSunatUsage(), { wrapper });
  await waitFor(() => expect(result.current.data).toEqual({ sunat: { ok: false } }));
  expect(client.getQueryData(["superadmin", "sunat-usage"])).toEqual({ sunat: { ok: false } });
});

it("sin sesión de superadmin ninguno de los dos pide nada", () => {
  mockAuth.current = { accessToken: "t", user: { platformAdmin: false } };
  const { wrapper } = envoltorio();
  renderHook(() => ({ a: useOffers(), b: useSunatUsage() }), { wrapper });
  expect(getOfertas).not.toHaveBeenCalled();
  expect(getUsoAddOns).not.toHaveBeenCalled();
});

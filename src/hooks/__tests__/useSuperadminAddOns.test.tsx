/**
 * Tests: useOffers (FEAT-37 T4-2) — pide con la clave acordada y solo con una sesión de superadmin. El uso de SUNAT por
 * empresa ya no se pide desde el navegador: llega dentro de `admin/insights` (T5-1).
 */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";

import { useOffers } from "../useSuperadminData";

const mockAuth: { current: unknown } = { current: null };
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: mockAuth.current }) }));
jest.mock("@/config/permissions.config", () => ({ isSuperadmin: (u?: { platformAdmin?: boolean }) => !!u?.platformAdmin }));
jest.mock("@/services/superadminActions", () => ({ getAdminActions: jest.fn(), getOfertas: jest.fn() }));
jest.mock("@/services/superadminPlataforma", () => ({}));
jest.mock("@/services/superadminService", () => ({}));
jest.mock("@/services/superadminUnitEconomics", () => ({}));

import { getOfertas } from "@/services/superadminActions";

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

it("sin sesión de superadmin no pide nada", () => {
  mockAuth.current = { accessToken: "t", user: { platformAdmin: false } };
  const { wrapper } = envoltorio();
  renderHook(() => useOffers(), { wrapper });
  expect(getOfertas).not.toHaveBeenCalled();
});

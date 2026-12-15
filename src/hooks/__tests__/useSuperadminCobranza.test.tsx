/**
 * Tests: hooks de facturas y cobranza del superadmin (FEAT-37 T5-5) — cada uno guarda bajo `["superadmin", …]` (así las
 * acciones los vuelven a pedir al anular o marcar), solo pide con sesión de superadmin, y los de la ficha solo con dueño.
 */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";

import { useAvisosCliente, useAvisosDeHoy, useFacturas, useFacturasCliente } from "../useSuperadminData";

const mockAuth: { current: unknown } = { current: null };
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: mockAuth.current }) }));
jest.mock("@/config/permissions.config", () => ({ isSuperadmin: (u?: { platformAdmin?: boolean }) => !!u?.platformAdmin }));
jest.mock("@/services/superadminActions", () => ({}));
jest.mock("@/services/superadminAlta", () => ({}));
jest.mock("@/services/superadminUnitEconomics", () => ({}));
jest.mock("@/services/onboardingService", () => ({}));
jest.mock("@/services/superadminPlataforma", () => ({}));
jest.mock("@/services/superadminService", () => ({}));
jest.mock("@/services/superadminCobranza", () => ({
  getFacturas: jest.fn(),
  getFacturasCliente: jest.fn(),
  getAvisosDeHoy: jest.fn(),
  getAvisosCliente: jest.fn(),
}));

import { getAvisosCliente, getAvisosDeHoy, getFacturas, getFacturasCliente } from "@/services/superadminCobranza";

const SUPERADMIN = { accessToken: "t", user: { platformAdmin: true } };
const DUENO = "0a0a0a0a-1111-4222-8333-444444444444";
const VENCIDAS = { status: "OVERDUE", page: 2, pageSize: 10 } as const;

function envoltorio() {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.current = SUPERADMIN;
  for (const f of [getFacturas, getFacturasCliente, getAvisosDeHoy, getAvisosCliente]) (f as jest.Mock).mockResolvedValue({ ok: true });
});

it.each([
  ["facturas de la red", () => useFacturas(VENCIDAS), ["superadmin", "invoices", VENCIDAS], getFacturas],
  ["facturas del cliente", () => useFacturasCliente(DUENO), ["superadmin", "client-invoices", DUENO], getFacturasCliente],
  ["cobranza de hoy", () => useAvisosDeHoy(), ["superadmin", "billing-reminders-today"], getAvisosDeHoy],
  ["avisos del cliente", () => useAvisosCliente(DUENO), ["superadmin", "client-billing-reminders", DUENO], getAvisosCliente],
] as const)("%s: guarda la respuesta bajo su clave de superadmin", async (_nombre, hook, clave, servicio) => {
  const { client, wrapper } = envoltorio();
  const { result } = renderHook(hook, { wrapper });
  await waitFor(() => expect(result.current.data).toEqual({ ok: true }));
  expect(client.getQueryData([...clave])).toEqual({ ok: true });
  expect(servicio).toHaveBeenCalledTimes(1);
});

it("las facturas de la red piden con el filtro; las de la ficha, con el dueño", async () => {
  const { wrapper } = envoltorio();
  renderHook(() => useFacturas(VENCIDAS), { wrapper });
  renderHook(() => useFacturasCliente(DUENO), { wrapper });
  renderHook(() => useAvisosCliente(DUENO), { wrapper });
  await waitFor(() => expect(getFacturas).toHaveBeenCalledWith(VENCIDAS));
  await waitFor(() => expect(getFacturasCliente).toHaveBeenCalledWith(DUENO));
  await waitFor(() => expect(getAvisosCliente).toHaveBeenCalledWith(DUENO));
});

it("sin dueño, la ficha no pide facturas ni avisos", async () => {
  const { wrapper } = envoltorio();
  const facturas = renderHook(() => useFacturasCliente(null), { wrapper });
  const avisos = renderHook(() => useAvisosCliente(null), { wrapper });
  await new Promise((r) => setTimeout(r, 20));
  expect(facturas.result.current.fetchStatus).toBe("idle");
  expect(avisos.result.current.fetchStatus).toBe("idle");
  expect(getFacturasCliente).not.toHaveBeenCalled();
  expect(getAvisosCliente).not.toHaveBeenCalled();
});

it("sin sesión de superadmin no pide nada", async () => {
  mockAuth.current = { accessToken: "t", user: { platformAdmin: false } };
  const { wrapper } = envoltorio();
  renderHook(() => useFacturas(VENCIDAS), { wrapper });
  renderHook(() => useAvisosDeHoy(), { wrapper });
  renderHook(() => useFacturasCliente(DUENO), { wrapper });
  renderHook(() => useAvisosCliente(DUENO), { wrapper });
  await new Promise((r) => setTimeout(r, 20));
  for (const f of [getFacturas, getFacturasCliente, getAvisosDeHoy, getAvisosCliente]) expect(f).not.toHaveBeenCalled();
});

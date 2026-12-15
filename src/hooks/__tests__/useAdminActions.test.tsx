/**
 * Tests: useAdminActions (FEAT-37 E2) — junta el historial de ms-subscription y el de ms-auth en una sola lista,
 * lo más nuevo primero. Datos inventados.
 */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { AdminAction } from "@/lib/superadmin/types";

import { useAdminActions } from "../useSuperadminData";

const mockAuth: { current: unknown } = { current: null };
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: mockAuth.current }) }));
jest.mock("@/config/permissions.config", () => ({ isSuperadmin: (u?: { platformAdmin?: boolean }) => !!u?.platformAdmin }));
jest.mock("@/services/superadminActions", () => ({ getAdminActions: jest.fn(), getOfertas: jest.fn() }));
jest.mock("@/services/superadminAlta", () => ({ getAuthActions: jest.fn() }));
jest.mock("@/services/superadminPlataforma", () => ({}));
jest.mock("@/services/superadminService", () => ({}));
jest.mock("@/services/superadminUnitEconomics", () => ({}));

import { getAdminActions } from "@/services/superadminActions";
import { getAuthActions } from "@/services/superadminAlta";

const SUPERADMIN = { accessToken: "t", user: { platformAdmin: true } };
const mockSubs = getAdminActions as jest.Mock;
const mockUsuarios = getAuthActions as jest.Mock;

const accion = (id: string, createdAt: string, source: AdminAction["source"]): AdminAction => ({
  id,
  createdAt,
  actorUserId: "admin-1",
  action: source === "usuarios" ? "INVITE_SENT" : "SUSPENSION_SET",
  targetUserId: "u-1",
  companyId: null,
  subscriptionId: null,
  reason: null,
  detail: null,
  source,
});

const SUSCRIPCIONES = [accion("s-1", "2026-12-01T10:00:00Z", "suscripciones"), accion("s-2", "2026-12-05T10:00:00Z", "suscripciones")];
const USUARIOS = [accion("a-1", "2026-12-03T10:00:00Z", "usuarios"), accion("a-2", "2026-12-07T10:00:00Z", "usuarios")];

/** Un 404 no se reintenta (`retrySuperadmin`): la prueba no espera el segundo intento. */
const rutaCaida = () => Object.assign(new Error("Request failed"), { response: { status: 404 } });

function envoltorio() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.current = SUPERADMIN;
  mockSubs.mockResolvedValue(SUSCRIPCIONES);
  mockUsuarios.mockResolvedValue(USUARIOS);
});

it("historialUneLasDosFuentesOrdenado", async () => {
  const { wrapper } = envoltorio();
  const { result } = renderHook(() => useAdminActions({ limit: 500 }), { wrapper });
  await waitFor(() => expect(result.current.data).toBeDefined());
  expect(result.current.data?.map((a) => a.id)).toEqual(["a-2", "s-2", "a-1", "s-1"]);
  expect(result.current.aviso).toBeNull();
  expect(result.current.isError).toBe(false);
  expect(mockSubs).toHaveBeenCalledWith({ limit: 500 });
  expect(mockUsuarios).toHaveBeenCalledWith({ limit: 500 });
});

it("la ficha pide al dueño y a la empresa en las dos fuentes (ms-auth trae también las cuentas de la empresa), y corta en el límite", async () => {
  const { wrapper } = envoltorio();
  const { result } = renderHook(() => useAdminActions({ userId: "u-1", companyId: "c-1", limit: 3 }), { wrapper });
  await waitFor(() => expect(result.current.data).toBeDefined());
  expect(mockSubs).toHaveBeenCalledWith({ userId: "u-1", companyId: "c-1", limit: 3 });
  expect(mockUsuarios).toHaveBeenCalledWith({ userId: "u-1", companyId: "c-1", limit: 3 });
  expect(result.current.data?.map((a) => a.id)).toEqual(["a-2", "s-2", "a-1"]);
});

it("una acción sobre otra cuenta de la empresa (que ms-auth devuelve por la empresa) entra en la lista de la ficha", async () => {
  mockUsuarios.mockResolvedValue([{ ...accion("a-3", "2026-12-08T10:00:00Z", "usuarios"), action: "USER_DEACTIVATED", targetUserId: "u-empleado", companyId: "c-1" }, ...USUARIOS]);
  const { wrapper } = envoltorio();
  const { result } = renderHook(() => useAdminActions({ userId: "u-1", companyId: "c-1", limit: 10 }), { wrapper });
  await waitFor(() => expect(result.current.data).toBeDefined());
  expect(result.current.data?.[0]).toMatchObject({ id: "a-3", targetUserId: "u-empleado" });
});

it("la consulta a ms-auth se distingue por empresa: el mismo dueño con otra empresa pide de nuevo", async () => {
  const { wrapper } = envoltorio();
  const { result, rerender } = renderHook(({ companyId }) => useAdminActions({ userId: "u-1", companyId, limit: 10 }), {
    wrapper,
    initialProps: { companyId: "c-1" },
  });
  await waitFor(() => expect(result.current.data).toBeDefined());
  rerender({ companyId: "c-2" });
  await waitFor(() => expect(mockUsuarios).toHaveBeenCalledWith({ userId: "u-1", companyId: "c-2", limit: 10 }));
  expect(mockUsuarios).toHaveBeenCalledTimes(2);
});

it("sin la empresa (el dueño solo) ms-auth se pide como antes, sin companyId", async () => {
  const { wrapper } = envoltorio();
  const { result } = renderHook(() => useAdminActions({ userId: "u-1", limit: 10 }), { wrapper });
  await waitFor(() => expect(result.current.data).toBeDefined());
  expect(mockUsuarios).toHaveBeenCalledWith({ userId: "u-1", limit: 10 });
  expect(mockUsuarios.mock.calls[0][0]).not.toHaveProperty("companyId");
});

it("una ficha sin dueño (solo la empresa) pide a ms-auth solo con companyId y suma sus acciones", async () => {
  const { wrapper } = envoltorio();
  const { result } = renderHook(() => useAdminActions({ companyId: "c-1", limit: 10 }), { wrapper });
  await waitFor(() => expect(result.current.data).toBeDefined());
  expect(mockSubs).toHaveBeenCalledWith({ companyId: "c-1", limit: 10 });
  expect(mockUsuarios).toHaveBeenCalledTimes(1);
  expect(mockUsuarios).toHaveBeenCalledWith({ companyId: "c-1", limit: 10 });
  expect(mockUsuarios.mock.calls[0][0]).not.toHaveProperty("userId");
  expect(result.current.data?.map((a) => a.id)).toEqual(["a-2", "s-2", "a-1", "s-1"]);
  expect(result.current.aviso).toBeNull();
});

it("la consulta a ms-auth solo por empresa también se distingue por companyId en la clave", async () => {
  const { wrapper } = envoltorio();
  const { result, rerender } = renderHook(({ companyId }) => useAdminActions({ companyId, limit: 10 }), {
    wrapper,
    initialProps: { companyId: "c-1" },
  });
  await waitFor(() => expect(result.current.data).toBeDefined());
  rerender({ companyId: "c-2" });
  await waitFor(() => expect(mockUsuarios).toHaveBeenCalledWith({ companyId: "c-2", limit: 10 }));
  expect(mockUsuarios).toHaveBeenCalledTimes(2);
});

describe("unaFuenteCaidaMuestraLaOtraConAviso", () => {
  it("sin el historial de usuarios (ms-auth todavía sin la ruta) muestra el de suscripciones", async () => {
    mockUsuarios.mockRejectedValue(rutaCaida());
    const { wrapper } = envoltorio();
    const { result } = renderHook(() => useAdminActions({ limit: 500 }), { wrapper });
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.map((a) => a.id)).toEqual(["s-2", "s-1"]);
    expect(result.current.aviso).toBe("Falta el historial de usuarios");
    expect(result.current.isError).toBe(false);
  });

  it("sin el historial de suscripciones muestra el de usuarios", async () => {
    mockSubs.mockRejectedValue(rutaCaida());
    const { wrapper } = envoltorio();
    const { result } = renderHook(() => useAdminActions({ limit: 500 }), { wrapper });
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.map((a) => a.id)).toEqual(["a-2", "a-1"]);
    expect(result.current.aviso).toBe("Falta el historial de suscripciones");
    expect(result.current.isError).toBe(false);
  });

  it("si las dos fallan, es un error", async () => {
    mockSubs.mockRejectedValue(rutaCaida());
    mockUsuarios.mockRejectedValue(rutaCaida());
    const { wrapper } = envoltorio();
    const { result } = renderHook(() => useAdminActions({ limit: 500 }), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
    expect(result.current.aviso).toBeNull();
  });
});

it("no mezcla hasta que las dos respondieron: mientras una carga no hay datos a medias", async () => {
  let responder: (a: AdminAction[]) => void = () => undefined;
  mockUsuarios.mockReturnValue(new Promise<AdminAction[]>((resolve) => (responder = resolve)));
  const { wrapper } = envoltorio();
  const { result } = renderHook(() => useAdminActions({ limit: 500 }), { wrapper });
  await waitFor(() => expect(mockSubs).toHaveBeenCalled());
  expect(result.current.data).toBeUndefined();
  expect(result.current.isPending).toBe(true);
  responder(USUARIOS);
  await waitFor(() => expect(result.current.data).toHaveLength(4));
});

it("sin filtro o sin sesión de superadmin no pide nada", () => {
  const { wrapper } = envoltorio();
  renderHook(() => useAdminActions(null), { wrapper });
  mockAuth.current = { accessToken: "t", user: { platformAdmin: false } };
  renderHook(() => useAdminActions({ limit: 10 }), { wrapper });
  expect(mockSubs).not.toHaveBeenCalled();
  expect(mockUsuarios).not.toHaveBeenCalled();
});

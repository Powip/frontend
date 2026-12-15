/**
 * Tests: hooks de los listados paginados por el servidor (FEAT-37 T5-7) — claves (cuelgan de las de siempre para que las
 * acciones las refresquen), la página anterior mientras llega la nueva, la ficha que arranca con la fila conocida, y el
 * historial con un cursor por fuente: «Cargar más» pide solo a la fuente que frena, sin perder ni repetir filas, también
 * con fechas iguales. Datos inventados.
 */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { AdminAction, FiltroHistorial, ParamsClientes, ParamsUsuarios } from "@/lib/superadmin/types";

import { LIMITE_HISTORIAL, useClienteFicha, useClientesPagina, useHistorial, useUsuariosPagina } from "../useSuperadminListas";
import { useClientPayments } from "../useSuperadminData";

const mockAuth: { current: unknown } = { current: null };
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: mockAuth.current }) }));
jest.mock("@/config/permissions.config", () => ({ isSuperadmin: (u?: { platformAdmin?: boolean }) => !!u?.platformAdmin }));
jest.mock("@/services/superadminActions", () => ({}));
jest.mock("@/services/superadminAlta", () => ({}));
jest.mock("@/services/superadminPlataforma", () => ({}));
jest.mock("@/services/superadminUnitEconomics", () => ({}));
jest.mock("@/services/superadminService", () => ({}));
jest.mock("@/services/superadminListas", () => ({
  getClientesPagina: jest.fn(),
  getClienteFicha: jest.fn(),
  getUsuariosPagina: jest.fn(),
  getPagosPagina: jest.fn(),
  getHistorialSuscripciones: jest.fn(),
  getHistorialUsuarios: jest.fn(),
}));

import {
  getClienteFicha,
  getClientesPagina,
  getHistorialSuscripciones,
  getHistorialUsuarios,
  getPagosPagina,
  getUsuariosPagina,
} from "@/services/superadminListas";

const SUPERADMIN = { accessToken: "t", user: { platformAdmin: true } };
const BASE: ParamsClientes = { page: 1, pageSize: 25, filtro: null, uso: null, exentas: false, q: "", sort: null, dir: "desc" };
const SIN_FILTRO: FiltroHistorial = { acciones: [], actorId: null, userId: null, companyId: null, q: "" };

function envoltorio() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper };
}

/** Una promesa que se resuelve a mano: para ver qué muestra el hook mientras espera. */
function pendiente<T>() {
  let resolver!: (valor: T) => void;
  const promesa = new Promise<T>((r) => (resolver = r));
  return { promesa, resolver };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.current = SUPERADMIN;
});

describe("useClientesPagina", () => {
  it("pide con los parámetros y guarda bajo ['superadmin', 'insights', 'pagina', …]: «Actualizar» y las acciones la refrescan", async () => {
    (getClientesPagina as jest.Mock).mockResolvedValue({ rows: [], meta: { page: 1, page_size: 25, total: 0 } });
    const { client, wrapper } = envoltorio();
    const params = { ...BASE, filtro: "mora" as const, q: "ana" };
    const { result } = renderHook(() => useClientesPagina(params), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(getClientesPagina).toHaveBeenCalledWith(params);
    expect(client.getQueryData(["superadmin", "insights", "pagina", params])).toEqual(result.current.data);
    await act(() => client.invalidateQueries({ queryKey: ["superadmin"] }));
    expect(getClientesPagina).toHaveBeenCalledTimes(2);
  });

  it("al pasar de página se sigue viendo la anterior (marcada) hasta que llega la nueva", async () => {
    const segunda = pendiente<unknown>();
    (getClientesPagina as jest.Mock).mockImplementation((p: ParamsClientes) =>
      p.page === 1 ? Promise.resolve({ rows: ["pagina 1"] }) : segunda.promesa,
    );
    const { wrapper } = envoltorio();
    const { result, rerender } = renderHook(({ page }) => useClientesPagina({ ...BASE, page }), { wrapper, initialProps: { page: 1 } });
    await waitFor(() => expect(result.current.data).toEqual({ rows: ["pagina 1"] }));
    rerender({ page: 2 });
    expect(result.current.data).toEqual({ rows: ["pagina 1"] });
    expect(result.current.isPlaceholderData).toBe(true);
    await act(async () => segunda.resolver({ rows: ["pagina 2"] }));
    await waitFor(() => expect(result.current.data).toEqual({ rows: ["pagina 2"] }));
    expect(result.current.isPlaceholderData).toBe(false);
  });

  it("sin sesión de superadmin no pide nada", () => {
    mockAuth.current = { accessToken: "t", user: { platformAdmin: false } };
    const { wrapper } = envoltorio();
    renderHook(() => useClientesPagina(BASE), { wrapper });
    expect(getClientesPagina).not.toHaveBeenCalled();
  });
});

describe("useClienteFicha", () => {
  it("arranca con la fila conocida (de la página) y la cambia por la del servidor", async () => {
    const delServidor = pendiente<unknown>();
    (getClienteFicha as jest.Mock).mockReturnValue(delServidor.promesa);
    const { client, wrapper } = envoltorio();
    const conocida = { row: { key: "c1", name: "de la página" }, ownerCompanies: [] } as never;
    const { result } = renderHook(() => useClienteFicha("c1", conocida), { wrapper });
    expect(result.current.data).toBe(conocida);
    expect(getClienteFicha).toHaveBeenCalledWith("c1");
    await act(async () => delServidor.resolver({ row: { key: "c1", name: "del servidor" }, ownerCompanies: [] }));
    await waitFor(() => expect(result.current.data).toEqual({ row: { key: "c1", name: "del servidor" }, ownerCompanies: [] }));
    expect(client.getQueryData(["superadmin", "insights", "ficha", "c1"])).toEqual(result.current.data);
  });

  it("un 404 no se reintenta y llega como error", async () => {
    (getClienteFicha as jest.Mock).mockRejectedValue({ response: { status: 404, data: { code: "CLIENT_NOT_FOUND" } } });
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useClienteFicha("nada"), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(getClienteFicha).toHaveBeenCalledTimes(1);
  });

  it("sin ficha abierta no pide nada", () => {
    const { wrapper } = envoltorio();
    renderHook(() => useClienteFicha(null), { wrapper });
    expect(getClienteFicha).not.toHaveBeenCalled();
  });
});

describe("useUsuariosPagina y los pagos de la ficha", () => {
  it("Usuarios cuelga de ['superadmin', 'users']: el alta de un usuario (que invalida esa clave) la refresca", async () => {
    (getUsuariosPagina as jest.Mock).mockResolvedValue({ data: [], meta: { page: 1, page_size: 25, total: 0 } });
    const { client, wrapper } = envoltorio();
    const params: ParamsUsuarios = { page: 2, pageSize: 25, rol: "propio", estado: null, companyId: "none", q: "" };
    renderHook(() => useUsuariosPagina(params), { wrapper });
    await waitFor(() => expect(getUsuariosPagina).toHaveBeenCalledWith(params));
    await act(() => client.invalidateQueries({ queryKey: ["superadmin", "users"] }));
    expect(getUsuariosPagina).toHaveBeenCalledTimes(2);
  });

  it("los pagos piden la página de 10 y devuelven los pagos de la página y el total aparte", async () => {
    (getPagosPagina as jest.Mock).mockResolvedValue({ data: [{ date: "x" }], meta: { page: 2, page_size: 10, total: 11 } });
    const { wrapper } = envoltorio();
    const { result } = renderHook(() => useClientPayments("u1", 2), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual([{ date: "x" }]));
    expect(result.current.meta).toEqual({ page: 2, page_size: 10, total: 11 });
    expect(getPagosPagina).toHaveBeenCalledWith("u1", 2, 10);
  });
});

describe("useHistorial (dos fuentes, un cursor cada una)", () => {
  const accion = (id: string, createdAt: string, source: AdminAction["source"]): AdminAction => ({
    id,
    createdAt,
    actorUserId: null,
    action: "X",
    targetUserId: null,
    companyId: null,
    subscriptionId: null,
    reason: null,
    detail: null,
    source,
  });

  /** Un servidor de mentira con su cursor `createdAt,id` (las filas ya vienen en el orden del servidor). */
  function servidor(filas: AdminAction[], limite: number) {
    return jest.fn(async (_filtro: FiltroHistorial, before: string) => {
      const desde = before ? filas.findIndex((a) => `${a.createdAt},${a.id}` === before) + 1 : 0;
      const pagina = filas.slice(desde, desde + limite);
      const hayMas = desde + limite < filas.length;
      return { data: pagina, nextCursor: hayMas ? `${pagina.at(-1)!.createdAt},${pagina.at(-1)!.id}` : null };
    });
  }

  it("empieza con `before=` vacío y 50 en las dos fuentes, con el mismo filtro", async () => {
    (getHistorialSuscripciones as jest.Mock).mockResolvedValue({ data: [], nextCursor: null });
    (getHistorialUsuarios as jest.Mock).mockResolvedValue({ data: [], nextCursor: null });
    const filtro = { ...SIN_FILTRO, acciones: ["EXEMPTION_SET"], q: "socio" };
    const { wrapper } = envoltorio();
    const { result } = renderHook(() => useHistorial(filtro), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual([]));
    expect(LIMITE_HISTORIAL).toBe(50);
    expect(getHistorialSuscripciones).toHaveBeenCalledWith(filtro, "", 50);
    expect(getHistorialUsuarios).toHaveBeenCalledWith(filtro, "", 50);
    expect(result.current.hayMas).toBe(false);
  });

  it("con fechas iguales, «Cargar más» pide solo a la fuente que frena y llega al final sin huecos ni repetidos", async () => {
    // Mismo instante para casi todo; el orden lo decide el id (desc), entreverado entre las dos fuentes.
    const T = "2026-12-10T15:00:00Z";
    const subs = [accion("f1", T, "suscripciones"), accion("d1", T, "suscripciones"), accion("b1", T, "suscripciones")];
    const auth = [
      accion("e2", T, "usuarios"),
      accion("c2", T, "usuarios"),
      accion("a2", T, "usuarios"),
      accion("92", "2026-12-09T10:00:00.5Z", "usuarios"),
    ];
    const pedirSubs = servidor(subs, 2);
    const pedirAuth = servidor(auth, 2);
    (getHistorialSuscripciones as jest.Mock).mockImplementation(pedirSubs);
    (getHistorialUsuarios as jest.Mock).mockImplementation(pedirAuth);
    const { wrapper } = envoltorio();
    const { result } = renderHook(() => useHistorial(SIN_FILTRO), { wrapper });
    const ids = () => result.current.data?.map((a) => a.id);

    // Primera tanda: f1 d1 | e2 c2. La frontera es d1 (ms-subscription tiene más): c2 espera.
    await waitFor(() => expect(ids()).toEqual(["f1", "e2", "d1"]));
    expect(result.current.hayMas).toBe(true);

    await act(() => result.current.cargarMas());
    // Pidió solo a ms-subscription (b1, y no tiene más): ahora frena ms-auth en c2.
    await waitFor(() => expect(ids()).toEqual(["f1", "e2", "d1", "c2"]));
    expect(pedirSubs).toHaveBeenCalledTimes(2);
    expect(pedirSubs).toHaveBeenLastCalledWith(SIN_FILTRO, `${T},d1`, 50);
    expect(pedirAuth).toHaveBeenCalledTimes(1);

    await act(() => result.current.cargarMas());
    await waitFor(() => expect(ids()).toEqual(["f1", "e2", "d1", "c2", "b1", "a2", "92"]));
    expect(pedirAuth).toHaveBeenCalledTimes(2);
    expect(pedirAuth).toHaveBeenLastCalledWith(SIN_FILTRO, `${T},c2`, 50);
    expect(result.current.hayMas).toBe(false);
    expect(new Set(ids()).size).toBe(7);
  });

  // Las caídas se simulan con un 404: `retrySuperadmin` no lo reintenta y la prueba no espera el segundo intento.
  const caida = { response: { status: 404 } };

  it("si una fuente no responde se ve la otra con un aviso; si no responde ninguna, es un error", async () => {
    (getHistorialSuscripciones as jest.Mock).mockResolvedValue({ data: [accion("s1", "2026-12-01T10:00:00Z", "suscripciones")], nextCursor: null });
    (getHistorialUsuarios as jest.Mock).mockRejectedValue(caida);
    const { wrapper } = envoltorio();
    const { result } = renderHook(() => useHistorial(SIN_FILTRO), { wrapper });
    await waitFor(() => expect(result.current.data?.map((a) => a.id)).toEqual(["s1"]));
    expect(result.current.aviso).toBe("Falta el historial de usuarios");
    expect(result.current.isError).toBe(false);

    (getHistorialSuscripciones as jest.Mock).mockRejectedValue(caida);
    const otro = envoltorio();
    const { result: ambas } = renderHook(() => useHistorial({ ...SIN_FILTRO, q: "x" }), { wrapper: otro.wrapper });
    await waitFor(() => expect(ambas.current.isError).toBe(true));
    expect(ambas.current.data).toBeUndefined();
  });

  it("si falla la página siguiente de una fuente se conserva lo traído y se avisa", async () => {
    const pedirSubs = jest
      .fn()
      .mockResolvedValueOnce({ data: [accion("s1", "2026-12-05T10:00:00Z", "suscripciones")], nextCursor: "c" })
      .mockRejectedValueOnce(caida);
    (getHistorialSuscripciones as jest.Mock).mockImplementation(pedirSubs);
    (getHistorialUsuarios as jest.Mock).mockResolvedValue({ data: [accion("u1", "2026-12-01T10:00:00Z", "usuarios")], nextCursor: null });
    const { wrapper } = envoltorio();
    const { result } = renderHook(() => useHistorial(SIN_FILTRO), { wrapper });
    await waitFor(() => expect(result.current.data?.map((a) => a.id)).toEqual(["s1"]));
    await act(() => result.current.cargarMas());
    await waitFor(() => expect(result.current.aviso).toBe("No se pudo traer más del historial de suscripciones"));
    expect(result.current.data?.map((a) => a.id)).toEqual(["s1"]);
    expect(result.current.hayMas).toBe(true);
  });

  it("otro filtro es otra lista: la anterior se ve marcada hasta que llega la nueva", async () => {
    const nueva = pendiente<unknown>();
    (getHistorialSuscripciones as jest.Mock).mockImplementation((f: FiltroHistorial) =>
      f.q ? nueva.promesa : Promise.resolve({ data: [accion("s1", "2026-12-05T10:00:00Z", "suscripciones")], nextCursor: null }),
    );
    (getHistorialUsuarios as jest.Mock).mockResolvedValue({ data: [], nextCursor: null });
    const { wrapper } = envoltorio();
    const { result, rerender } = renderHook(({ q }) => useHistorial({ ...SIN_FILTRO, q }), { wrapper, initialProps: { q: "" } });
    await waitFor(() => expect(result.current.data?.map((a) => a.id)).toEqual(["s1"]));
    rerender({ q: "socio" });
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(true));
    expect(result.current.data?.map((a) => a.id)).toEqual(["s1"]);
    await act(async () => nueva.resolver({ data: [], nextCursor: null }));
    await waitFor(() => expect(result.current.data).toEqual([]));
  });
});

/**
 * Tests: superadminListas (FEAT-37 T5-7) — la URL y los parámetros exactos de cada listado paginado por el servidor:
 * Clientes (y `page_size=all`), la ficha por clave, los pagos, el historial con cursor (dos fuentes) y Usuarios.
 */
import axiosAuth from "@/lib/axiosAuth";
import type { FiltroHistorial, ParamsClientes } from "@/lib/superadmin/types";
import {
  getClienteFicha,
  getClientesPagina,
  getHistorialSuscripciones,
  getHistorialUsuarios,
  getPagosPagina,
  getTodosLosUsuarios,
  getUsuariosPagina,
} from "../superadminListas";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn() } }));

const get = axiosAuth.get as jest.Mock;

const BASE: ParamsClientes = { page: 1, pageSize: 25, filtro: null, uso: null, exentas: false, q: "", sort: null, dir: "desc" };
const SIN_FILTRO: FiltroHistorial = { acciones: [], actorId: null, userId: null, companyId: null, q: "" };

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_SUBS = "https://subs.test/api/v1";
  process.env.NEXT_PUBLIC_API_USERS = "https://auth.test/api/v1";
  get.mockReset();
  get.mockResolvedValue({ data: { ok: true } });
});

describe("Clientes", () => {
  const params = () => get.mock.calls.at(-1)[1].params;

  it("sin filtros manda solo la página y su tamaño", async () => {
    await expect(getClientesPagina(BASE)).resolves.toEqual({ ok: true });
    expect(get).toHaveBeenCalledWith("https://subs.test/api/v1/subscriptions/admin/insights", { params: { page: 1, page_size: 25 } });
  });

  it("cada filtro, la búsqueda (recortada) y el orden con su dirección", async () => {
    await getClientesPagina({ ...BASE, page: 3, filtro: "mora", uso: "recibe-sin-uso", exentas: true, q: "  ana  ", sort: "mrr", dir: "asc" });
    expect(params()).toEqual({ page: 3, page_size: 25, filtro: "mora", uso: "recibe-sin-uso", exentas: 1, q: "ana", sort: "mrr", dir: "asc" });
  });

  it("«Todos», una búsqueda en blanco y sin orden no se mandan (tampoco `dir`)", async () => {
    await getClientesPagina({ ...BASE, filtro: "todos", q: "   ", dir: "asc" });
    expect(params()).toEqual({ page: 1, page_size: 25 });
  });

  it("el Excel pide `page_size=all`", async () => {
    await getClientesPagina({ ...BASE, pageSize: "all", filtro: "pagan" });
    expect(params()).toEqual({ page: 1, page_size: "all", filtro: "pagan" });
  });

  it("la ficha va por su clave codificada (`user:<id>` también)", async () => {
    await getClienteFicha("user:u 1");
    expect(get).toHaveBeenCalledWith("https://subs.test/api/v1/subscriptions/admin/insights/user%3Au%201");
  });

  it("los pagos de la ficha piden página y tamaño (10), con el id codificado", async () => {
    await getPagosPagina("u 1/x", 2);
    expect(get).toHaveBeenCalledWith("https://subs.test/api/v1/subscriptions/admin/clients/u%201%2Fx/payments", {
      params: { page: 2, page_size: 10 },
    });
  });
});

describe("historial con cursor", () => {
  const fila = { id: "a", createdAt: "2026-12-10T15:00:00Z", actorUserId: null, action: "X", targetUserId: null, companyId: null, reason: null, detail: null };

  it("la primera página va con `before=` vacío y 50; marca la fuente", async () => {
    get.mockResolvedValue({ data: { data: [{ ...fila, subscriptionId: "s1" }], nextCursor: "2026-12-10T15:00:00Z,a" } });
    await expect(getHistorialSuscripciones(SIN_FILTRO, "")).resolves.toEqual({
      data: [{ ...fila, subscriptionId: "s1", source: "suscripciones" }],
      nextCursor: "2026-12-10T15:00:00Z,a",
    });
    expect(get).toHaveBeenCalledWith("https://subs.test/api/v1/subscriptions/admin/actions", { params: { before: "", limit: 50 } });
  });

  it("ms-auth: misma forma, sin suscripción, y `nextCursor` ausente = null", async () => {
    get.mockResolvedValue({ data: { data: [fila] } });
    await expect(getHistorialUsuarios(SIN_FILTRO, "c1")).resolves.toEqual({
      data: [{ ...fila, subscriptionId: null, source: "usuarios" }],
      nextCursor: null,
    });
    expect(get).toHaveBeenCalledWith("https://auth.test/api/v1/auth/admin/actions", { params: { before: "c1", limit: 50 } });
  });

  it("los filtros del servidor: acciones separadas por coma, autor, cliente (dueño y empresa) y el motivo", async () => {
    get.mockResolvedValue({ data: { data: [], nextCursor: null } });
    const filtro: FiltroHistorial = { acciones: ["EXEMPTION_SET", "EXEMPTION_LIFTED"], actorId: "adm", userId: "u1", companyId: "c1", q: " socio " };
    await getHistorialUsuarios(filtro, "cur", 20);
    expect(get.mock.calls.at(-1)[1].params).toEqual({
      before: "cur",
      limit: 20,
      action: "EXEMPTION_SET,EXEMPTION_LIFTED",
      actorId: "adm",
      userId: "u1",
      companyId: "c1",
      q: "socio",
    });
  });
});

describe("Usuarios", () => {
  it("página, tamaño y filtros (rol, estado, empresa, búsqueda); lo vacío no se manda", async () => {
    await getUsuariosPagina({ page: 2, pageSize: 25, rol: "propio", estado: "inactivo", companyId: "none", q: " ana " });
    expect(get).toHaveBeenCalledWith("https://auth.test/api/v1/auth/admin/users", {
      params: { page: 2, page_size: 25, rol: "propio", estado: "inactivo", companyId: "none", q: "ana" },
    });
    await getUsuariosPagina({ page: 1, pageSize: 25, rol: null, estado: null, companyId: null, q: "" });
    expect(get.mock.calls.at(-1)[1].params).toEqual({ page: 1, page_size: 25 });
  });

  it("el Excel junta todas las páginas de a 100", async () => {
    const usuarios = (desde: number, n: number) => Array.from({ length: n }, (_, i) => ({ id: `u${desde + i}` }));
    get
      .mockResolvedValueOnce({ data: { data: usuarios(0, 100), meta: { page: 1, page_size: 100, total: 230 } } })
      .mockResolvedValueOnce({ data: { data: usuarios(100, 100), meta: { page: 2, page_size: 100, total: 230 } } })
      .mockResolvedValueOnce({ data: { data: usuarios(200, 30), meta: { page: 3, page_size: 100, total: 230 } } });
    const todos = await getTodosLosUsuarios({ rol: "VENTAS", estado: null, companyId: null, q: "" });
    expect(todos).toHaveLength(230);
    expect(new Set(todos.map((u) => u.id)).size).toBe(230);
    expect(get.mock.calls.map((c) => c[1].params.page)).toEqual([1, 2, 3]);
    expect(get.mock.calls.every((c) => c[1].params.page_size === 100 && c[1].params.rol === "VENTAS")).toBe(true);
  });
});

import axiosAuth from "@/lib/axiosAuth";
import type {
  AdminAction,
  AdminInsightsFicha,
  AdminInsightsPagina,
  AdminPayment,
  FiltroHistorial,
  PaginaConMeta,
  PaginaCursor,
  ParamsClientes,
  ParamsUsuarios,
  UserSummary,
} from "@/lib/superadmin/types";

// FEAT-37 T5-7 — los listados del superadmin que pagina el servidor: Clientes y su ficha, el historial con cursor (dos
// fuentes), Usuarios y los pagos de la ficha. Todo con axiosAuth (solo superadmin). Un parámetro vacío no se manda: el
// servidor usa su valor por defecto.

const subs = () => `${process.env.NEXT_PUBLIC_API_SUBS || "http://localhost:8081/api/v1"}/subscriptions/admin`;
const authAdmin = () =>
  `${process.env.NEXT_PUBLIC_API_USERS?.replace("/api/v1", "") || "http://localhost:8080"}/api/v1/auth/admin`;
const id = (valor: string) => encodeURIComponent(valor);

type Params = Record<string, string | number>;

/** Lo que el servidor de Clientes entiende: `page`, `page_size` (25 por defecto, 1–100 o "all"), filtros y orden. */
export function paramsClientes(p: ParamsClientes): Params {
  const params: Params = { page: p.page, page_size: p.pageSize };
  if (p.filtro && p.filtro !== "todos") params.filtro = p.filtro;
  if (p.uso) params.uso = p.uso;
  if (p.exentas) params.exentas = 1;
  const q = p.q.trim();
  if (q) params.q = q;
  if (p.sort) {
    params.sort = p.sort;
    params.dir = p.dir;
  }
  return params;
}

/** Una página de Clientes, con las cuentas de los chips sobre el total filtrado. `pageSize: "all"` = todo (el Excel). */
export async function getClientesPagina(p: ParamsClientes): Promise<AdminInsightsPagina> {
  const { data } = await axiosAuth.get(`${subs()}/insights`, { params: paramsClientes(p) });
  return data;
}

/** La ficha de un cliente por su clave (`<companyId>` o `user:<userId>`), sin pedir la lista. */
export async function getClienteFicha(key: string): Promise<AdminInsightsFicha> {
  const { data } = await axiosAuth.get(`${subs()}/insights/${id(key)}`);
  return data;
}

/** Una página de los pagos de un cliente (10 por defecto). */
export async function getPagosPagina(userId: string, page: number, pageSize = 10): Promise<PaginaConMeta<AdminPayment>> {
  const { data } = await axiosAuth.get(`${subs()}/clients/${id(userId)}/payments`, { params: { page, page_size: pageSize } });
  return data;
}

/** `before` vacío = la primera página (así el servidor sabe que se pide con cursor). */
function paramsHistorial(filtro: FiltroHistorial, before: string, limit: number): Params {
  const params: Params = { before, limit };
  if (filtro.acciones.length > 0) params.action = filtro.acciones.join(",");
  if (filtro.actorId) params.actorId = filtro.actorId;
  if (filtro.userId) params.userId = filtro.userId;
  if (filtro.companyId) params.companyId = filtro.companyId;
  const q = filtro.q.trim();
  if (q) params.q = q;
  return params;
}

/** Una página del historial de ms-subscription (pagos, planes, add-ons, exenciones…), lo más nuevo primero. */
export async function getHistorialSuscripciones(
  filtro: FiltroHistorial,
  before: string,
  limit = 50,
): Promise<PaginaCursor<AdminAction>> {
  const { data } = await axiosAuth.get(`${subs()}/actions`, { params: paramsHistorial(filtro, before, limit) });
  const pagina = data as PaginaCursor<Omit<AdminAction, "source">>;
  return { data: pagina.data.map((a) => ({ ...a, source: "suscripciones" as const })), nextCursor: pagina.nextCursor ?? null };
}

/** Una página del historial de ms-auth (altas, links, acciones de Usuarios). ms-auth no conoce la suscripción. */
export async function getHistorialUsuarios(
  filtro: FiltroHistorial,
  before: string,
  limit = 50,
): Promise<PaginaCursor<AdminAction>> {
  const { data } = await axiosAuth.get(`${authAdmin()}/actions`, { params: paramsHistorial(filtro, before, limit) });
  const pagina = data as PaginaCursor<Omit<AdminAction, "source" | "subscriptionId">>;
  return {
    data: pagina.data.map((a) => ({ ...a, subscriptionId: null, source: "usuarios" as const })),
    nextCursor: pagina.nextCursor ?? null,
  };
}

function paramsUsuarios(p: ParamsUsuarios): Params {
  const params: Params = { page: p.page, page_size: p.pageSize };
  if (p.rol) params.rol = p.rol;
  if (p.estado) params.estado = p.estado;
  if (p.companyId) params.companyId = p.companyId;
  const q = p.q.trim();
  if (q) params.q = q;
  return params;
}

/** Una página de Usuarios (ms-auth, orden fijo por alta). Los mismos 10 campos de `users/summary`. */
export async function getUsuariosPagina(p: ParamsUsuarios): Promise<PaginaConMeta<UserSummary>> {
  const { data } = await axiosAuth.get(`${authAdmin()}/users`, { params: paramsUsuarios(p) });
  return data;
}

/** El tope de `page_size` de Usuarios: el Excel pide de a 100 hasta juntar todo lo filtrado. */
export const USUARIOS_POR_PEDIDO_EXCEL = 100;

/** Todos los usuarios con estos filtros, página por página (ms-auth no tiene `page_size=all`). */
export async function getTodosLosUsuarios(p: Omit<ParamsUsuarios, "page" | "pageSize">): Promise<UserSummary[]> {
  const pedir = (page: number) => getUsuariosPagina({ ...p, page, pageSize: USUARIOS_POR_PEDIDO_EXCEL });
  const primera = await pedir(1);
  const filas = [...primera.data];
  const paginas = Math.ceil(primera.meta.total / USUARIOS_POR_PEDIDO_EXCEL);
  for (let page = 2; page <= paginas; page++) {
    const siguiente = await pedir(page);
    if (siguiente.data.length === 0) break;
    filas.push(...siguiente.data);
  }
  return filas;
}

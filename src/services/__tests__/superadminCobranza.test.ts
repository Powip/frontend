/**
 * Tests: superadminCobranza (FEAT-37 T5-5) — URL exacta y cuerpo de cada lectura y escritura de facturas y recordatorios,
 * y que el Excel lee todas las páginas de a 100 (sin quedar pidiendo sin fin).
 */
import axiosAuth from "@/lib/axiosAuth";
import {
  anularFactura,
  emitirFactura,
  getAvisosCliente,
  getAvisosDeHoy,
  getFacturas,
  getFacturasCliente,
  getTodasLasFacturas,
  marcarAvisado,
} from "../superadminCobranza";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));

const get = axiosAuth.get as jest.Mock;
const post = axiosAuth.post as jest.Mock;
const BASE = "https://subs.test/api/v1/subscriptions/admin";

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_SUBS = "https://subs.test/api/v1";
  get.mockReset();
  post.mockReset();
  get.mockResolvedValue({ data: { ok: true } });
  post.mockResolvedValue({ data: { ok: true } });
});

it("facturas de la red: estado, página y tamaño como los pide el backend (page_size)", async () => {
  await expect(getFacturas({ status: "OVERDUE", page: 2, pageSize: 10 })).resolves.toEqual({ ok: true });
  expect(get).toHaveBeenCalledWith(`${BASE}/invoices`, { params: { status: "OVERDUE", page: 2, page_size: 10 } });
  await getFacturas();
  expect(get).toHaveBeenLastCalledWith(`${BASE}/invoices`, { params: {} });
});

it("facturas y avisos de un cliente: el id va escapado", async () => {
  await getFacturasCliente("u/1");
  expect(get).toHaveBeenCalledWith(`${BASE}/clients/u%2F1/invoices`);
  await getAvisosCliente("u/1");
  expect(get).toHaveBeenLastCalledWith(`${BASE}/clients/u%2F1/billing-reminders`);
});

it("cobranza de hoy", async () => {
  await expect(getAvisosDeHoy()).resolves.toEqual({ ok: true });
  expect(get).toHaveBeenCalledWith(`${BASE}/billing-reminders/today`);
});

it("anular manda requestId y motivo", async () => {
  await anularFactura("f-1", { requestId: "r-1", reason: "Duplicada" });
  expect(post).toHaveBeenCalledWith(`${BASE}/invoices/f-1/void`, { requestId: "r-1", reason: "Duplicada" });
});

it("T5-5b: emitir en SUNAT manda solo el requestId, con el id escapado, y devuelve la factura como quedó", async () => {
  post.mockResolvedValueOnce({ data: { id: "f/2", sunatStatus: "DRY_RUN" } });
  await expect(emitirFactura("f/2", { requestId: "r-3" })).resolves.toEqual({ id: "f/2", sunatStatus: "DRY_RUN" });
  expect(post).toHaveBeenCalledWith(`${BASE}/invoices/f%2F2/emit`, { requestId: "r-3" });
});

it("marcar avisado manda requestId, canal y nota", async () => {
  await marcarAvisado("a-1", { requestId: "r-2", channel: "PHONE", note: null });
  expect(post).toHaveBeenCalledWith(`${BASE}/billing-reminders/a-1/mark`, { requestId: "r-2", channel: "PHONE", note: null });
});

it("todas las facturas: lee de a 100 hasta completar el total", async () => {
  const pagina = (n: number, desde: number) => Array.from({ length: n }, (_, i) => ({ id: `f-${desde + i}` }));
  get
    .mockResolvedValueOnce({ data: { data: pagina(100, 0), meta: { page: 1, page_size: 100, total: 150 } } })
    .mockResolvedValueOnce({ data: { data: pagina(50, 100), meta: { page: 2, page_size: 100, total: 150 } } });
  const todas = await getTodasLasFacturas("OVERDUE");
  expect(todas).toHaveLength(150);
  expect(get).toHaveBeenCalledTimes(2);
  expect(get).toHaveBeenNthCalledWith(1, `${BASE}/invoices`, { params: { status: "OVERDUE", page: 1, page_size: 100 } });
  expect(get).toHaveBeenNthCalledWith(2, `${BASE}/invoices`, { params: { status: "OVERDUE", page: 2, page_size: 100 } });
});

it("todas las facturas: corta en el tope de páginas aunque el backend siga diciendo que hay más", async () => {
  get.mockResolvedValue({ data: { data: Array.from({ length: 100 }, (_, i) => ({ id: `f-${i}` })), meta: { page: 1, page_size: 100, total: 99999 } } });
  const todas = await getTodasLasFacturas("OVERDUE", 3);
  expect(get).toHaveBeenCalledTimes(3);
  expect(todas).toHaveLength(300);
});

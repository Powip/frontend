import { act, renderHook } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import type { PosVentaInput } from "@/services/posService";
import { esRechazoDefinitivo, useColaOffline } from "../vender/carrito";

const crearVenta = jest.fn();
const toastError = jest.fn();
jest.mock("@/services/posService", () => ({ posApi: { crearVenta: (...a: unknown[]) => crearVenta(...a) } }));
jest.mock("@/services/businessInventoryItemsService", () => ({ fetchBusinessInventoryItems: jest.fn() }));
jest.mock("@/services/saleContextService", () => ({ fetchSaleContext: jest.fn() }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({}) }));
jest.mock("../PosUi", () => ({ POS_KEYS: {} }));
jest.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => toastError(...a) } }));

const venta = (n: number): PosVentaInput => ({
  clientUuid: `00000000-0000-4000-8000-00000000000${n}`,
  cajaId: "caja",
  comprobante: "TICKET" as PosVentaInput["comprobante"],
  items: [{ sku: `S${n}`, nombre: `Producto ${n}`, cantidad: 1, precio: 10 }],
  pagos: [{ metodo: "EFECTIVO" as PosVentaInput["pagos"][number]["metodo"], monto: 10 }],
});
const http = (status: number, message?: string) =>
  new AxiosError("x", String(status), undefined, undefined, {
    status,
    statusText: "",
    data: message ? { message } : {},
    headers: {},
    config: { headers: new AxiosHeaders() },
  });
const sinRed = () => new AxiosError("Network Error", "ERR_NETWORK");

const COLA = "powip-pos-cola-offline";
const RECHAZADAS = "powip-pos-cola-rechazadas";
const leer = (k: string) => JSON.parse(localStorage.getItem(k) ?? "[]");

beforeEach(() => {
  localStorage.clear();
  crearVenta.mockReset();
  toastError.mockReset();
});

it("clasifica qué errores sacan la venta de la cola", () => {
  expect(esRechazoDefinitivo(sinRed())).toBe(false);
  for (const s of [401, 403, 408, 429, 500, 502, 503]) expect(esRechazoDefinitivo(http(s))).toBe(false);
  for (const s of [400, 404, 409, 422]) expect(esRechazoDefinitivo(http(s))).toBe(true);
});

it("una venta rechazada no se borra: queda aparte con el motivo y avisa", async () => {
  localStorage.setItem(COLA, JSON.stringify([venta(1), venta(2)]));
  crearVenta.mockRejectedValueOnce(http(409, "Sin stock suficiente de S1")).mockResolvedValueOnce({});
  const { result } = renderHook(() => useColaOffline(() => {}));
  await act(() => result.current.sincronizar());
  expect(leer(COLA)).toEqual([]);
  expect(leer(RECHAZADAS)).toHaveLength(1);
  expect(leer(RECHAZADAS)[0].venta.clientUuid).toBe(venta(1).clientUuid);
  expect(leer(RECHAZADAS)[0].motivo).toBe("Sin stock suficiente de S1");
  expect(result.current.rechazadas).toHaveLength(1);
  expect(result.current.pendientes).toBe(0);
  expect(toastError).toHaveBeenCalledWith(expect.stringContaining("Sin stock suficiente de S1"), expect.anything());
});

it("sin red, sesión vencida o falla del servidor: la venta sigue en la cola", async () => {
  for (const error of [sinRed(), http(401), http(503)]) {
    localStorage.setItem(COLA, JSON.stringify([venta(1)]));
    crearVenta.mockReset().mockRejectedValueOnce(error);
    const { result } = renderHook(() => useColaOffline(() => {}));
    await act(() => result.current.sincronizar());
    expect(leer(COLA)).toHaveLength(1);
    expect(leer(RECHAZADAS)).toEqual([]);
    expect(result.current.pendientes).toBe(1);
  }
  expect(toastError).not.toHaveBeenCalled();
});

it("reintentar la vuelve a enviar y, si pasa, sale de las rechazadas", async () => {
  localStorage.setItem(RECHAZADAS, JSON.stringify([{ venta: venta(1), motivo: "Caja cerrada", rechazadaEn: "" }]));
  crearVenta.mockResolvedValueOnce({});
  const { result } = renderHook(() => useColaOffline(() => {}));
  await act(async () => {
    result.current.reintentar(venta(1).clientUuid);
    await Promise.resolve();
  });
  await act(() => result.current.sincronizar());
  expect(crearVenta).toHaveBeenCalledWith(expect.objectContaining({ clientUuid: venta(1).clientUuid }));
  expect(leer(RECHAZADAS)).toEqual([]);
  expect(leer(COLA)).toEqual([]);
  expect(result.current.rechazadas).toHaveLength(0);
});

it("descartar solo quita la elegida", async () => {
  localStorage.setItem(
    RECHAZADAS,
    JSON.stringify([
      { venta: venta(1), motivo: "a", rechazadaEn: "" },
      { venta: venta(2), motivo: "b", rechazadaEn: "" },
    ]),
  );
  const { result } = renderHook(() => useColaOffline(() => {}));
  act(() => result.current.descartar(venta(1).clientUuid));
  expect(leer(RECHAZADAS).map((r: { motivo: string }) => r.motivo)).toEqual(["b"]);
  expect(result.current.rechazadas).toHaveLength(1);
  expect(crearVenta).not.toHaveBeenCalled();
});

it("no envía la misma venta dos veces si se sincroniza mientras ya se envía", async () => {
  localStorage.setItem(COLA, JSON.stringify([venta(1)]));
  let soltar: (v: unknown) => void = () => {};
  crearVenta.mockImplementationOnce(() => new Promise((r) => (soltar = r)));
  const { result } = renderHook(() => useColaOffline(() => {}));
  await act(async () => {
    const a = result.current.sincronizar();
    const b = result.current.sincronizar();
    soltar({});
    await Promise.all([a, b]);
  });
  expect(crearVenta).toHaveBeenCalledTimes(1);
  expect(leer(COLA)).toEqual([]);
});

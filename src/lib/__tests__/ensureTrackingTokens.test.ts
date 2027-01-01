import { ensureTrackingTokens } from "../ensureTrackingTokens";
import { rememberTrackingToken, resetTrackingTokens } from "../trackingToken";

const get = jest.fn();
const page = jest.fn();
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: (...a: unknown[]) => get(...a) } }));
jest.mock("@/services/operationsPedidosService", () => ({
  OPERATIONS_MAX_PAGE_SIZE: 100,
  getOperationsPedidosPage: (...a: unknown[]) => page(...a),
}));
const pedidos = (n: number) => Array.from({ length: n }, (_, i) => ({ orderId: `o${i}`, orderNumber: `ORD-${i}` }));
const responde = (hasta: number) => (_s: unknown, q: { ids: string[] }) => {
  const data = q.ids.filter((id) => Number(id.slice(1)) < hasta).map((id) => ({ orderNumber: `ORD-${id.slice(1)}`, status: "EN_ENVIO", trackingToken: `t-${id}` }));
  return Promise.resolve({ data });
};
beforeEach(() => { jest.clearAllMocks(); resetTrackingTokens(); });

it("si ya se conocen los tokens no pide nada", async () => {
  rememberTrackingToken("ORD-0", "x");
  expect(await ensureTrackingTokens(pedidos(1), ["s1"])).toEqual([]);
  expect(get).not.toHaveBeenCalled();
  expect(page).not.toHaveBeenCalled();
});

it("uno solo: pide ese pedido", async () => {
  get.mockResolvedValue({ data: { orderNumber: "ORD-0", trackingToken: "x" } });
  expect(await ensureTrackingTokens(pedidos(1), ["s1"])).toEqual([]);
  expect(get).toHaveBeenCalledTimes(1);
  expect(String(get.mock.calls[0][0])).toMatch(/\/order-header\/o0$/);
});

it("varios: en lotes, y solo sigue con los que faltan; devuelve los que quedaron sin token", async () => {
  page.mockImplementation(responde(149));
  expect(await ensureTrackingTokens(pedidos(150), ["s1"])).toEqual(["ORD-149"]);
  expect(get).not.toHaveBeenCalled();
  // en-camino: 2 lotes; despachados y atención: solo el que falta.
  expect(page.mock.calls.map(([, q]) => [q.tab, q.ids.length])).toEqual([["en-camino", 100], ["en-camino", 50], ["despachados", 1], ["atencion", 1]]);
});

it("si falla la consulta no inventa tokens", async () => {
  get.mockRejectedValue(new Error("500"));
  page.mockRejectedValue(new Error("500"));
  expect(await ensureTrackingTokens(pedidos(1), ["s1"])).toEqual(["ORD-0"]);
  expect(await ensureTrackingTokens(pedidos(2), ["s1"])).toEqual(["ORD-0", "ORD-1"]);
});

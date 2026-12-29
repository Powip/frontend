/**
 * FEAT-40 F5 — `useBuiltLabels`: carga plantillas frescas y pedidos una vez por apertura (y otra por «Reintentar») y
 * arma los lotes de cada pestaña la primera vez que se piden (contratos §8, plan-F5 Tarea 1, rulings P5 y P6).
 */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { orderLabelsKeys } from "@/hooks/useOrderLabels";
import { ORD_155373, ORD_158663, ORD_158962, defaultTemplate, shalomVariant, templatesResponse } from "@/lib/order-labels/__tests__/fixtures";
import { buildLabelGroups, type BuiltLabelGroup } from "@/lib/order-labels/build";
import type { LabelOrder, LabelTipo } from "@/lib/order-labels/types";
import { tokenStore } from "@/lib/tokenStore";
import { LabelPayloadError, fetchLabelPayload, fetchLabelTemplates } from "@/services/orderLabelsService";
import type { OrderLabelRef } from "../types";
import { useBuiltLabels, type BuiltLabelsState } from "../useBuiltLabels";

const mockDispose = jest.fn();
const mockOverflows = jest.fn(() => false);
const mockCreateMeasurer = jest.fn(() => ({ overflows: mockOverflows, dispose: mockDispose }));

jest.mock("@/services/orderLabelsService", () => ({
  LabelPayloadError: jest.requireActual<typeof import("@/services/orderLabelsService")>("@/services/orderLabelsService").LabelPayloadError,
  fetchLabelTemplates: jest.fn(),
  fetchLabelPayload: jest.fn(),
}));
jest.mock("@/lib/order-labels/measure", () => ({
  createIframeMeasurer: () => mockCreateMeasurer(),
}));
// El armado real, espiado: así se ve si se llama (o no) y se puede frenar una corrida.
jest.mock("@/lib/order-labels/build", () => {
  const actual = jest.requireActual<typeof import("@/lib/order-labels/build")>("@/lib/order-labels/build");
  return { ...actual, buildLabelGroups: jest.fn(actual.buildLabelGroups) };
});
// La empresa de la sesión = COMPANY de los fixtures de F2, con id "co-1" (el mismo objeto en cada render).
jest.mock("@/contexts/AuthContext", () => {
  const { COMPANY } = jest.requireActual<typeof import("@/lib/order-labels/__tests__/fixtures")>("@/lib/order-labels/__tests__/fixtures");
  const auth = { company: { ...COMPANY, id: "co-1" } };
  return { useAuth: () => ({ auth }) };
});

const BUILD_ERROR = "No se pudieron armar las etiquetas. Reintenta; si sigue, avisa a soporte.";
const TEMPLATES = templatesResponse({ despacho: { general: defaultTemplate("despacho"), variants: [shalomVariant()] } });
const orders: OrderLabelRef[] = [
  { id: "o-158663", orderNumber: "ORD-158663" },
  { id: "o-155373", orderNumber: "ORD-155373" },
  { id: "o-158962", orderNumber: "ORD-158962" },
];
const groups = (r: { current: { state: BuiltLabelsState } }) => (r.current.state as { groups: BuiltLabelGroup[] }).groups;

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

beforeEach(() => {
  jest.clearAllMocks();
  // La sesión en la empresa de AuthContext: `labelTemplatesQuery` no pide nada si la sesión es de otra.
  tokenStore.set("tok", JSON.stringify(["u-1", "co-1"]));
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  jest.mocked(fetchLabelTemplates).mockResolvedValue(TEMPLATES);
  jest.mocked(fetchLabelPayload).mockResolvedValue([ORD_158663, ORD_155373, ORD_158962]);
});
afterEach(() => {
  jest.restoreAllMocks();
  client.clear();
  tokenStore.set(null);
});

it("pide plantillas frescas y los pedidos una sola vez, y arma la pestaña pedida", async () => {
  // Plantillas viejas en la caché (picking en 10 × 10): si las usara en vez de pedir las frescas, el grupo no sería 10x15.
  client.setQueryData(orderLabelsKeys.templates("co-1"), templatesResponse({ picking: defaultTemplate("picking", { size: "10x10" }) }));
  const { result, rerender } = renderHook(({ tipo }) => useBuiltLabels(orders, tipo), { wrapper, initialProps: { tipo: "picking" as LabelTipo } });
  await waitFor(() => expect(result.current.state.status).toBe("ready"));
  expect(fetchLabelTemplates).toHaveBeenCalledTimes(1);            // staleTime 0: no usa la caché
  expect(fetchLabelPayload).toHaveBeenCalledWith(["o-158663", "o-155373", "o-158962"]);
  expect(groups(result).map((g) => g.key)).toEqual(["10x15"]);
  rerender({ tipo: "despacho" });
  await waitFor(() => expect(groups(result).map((g) => g.key)).toEqual(["10x10", "10x15"]));
  expect(fetchLabelPayload).toHaveBeenCalledTimes(1);
});

it("cada pestaña se arma una sola vez: volver a una ya armada no la rearma", async () => {
  const { result, rerender } = renderHook(({ tipo }) => useBuiltLabels(orders, tipo), { wrapper, initialProps: { tipo: "picking" as LabelTipo } });
  await waitFor(() => expect(result.current.state.status).toBe("ready"));
  const picking = groups(result);
  rerender({ tipo: "despacho" });
  await waitFor(() => expect(groups(result).map((g) => g.key)).toEqual(["10x10", "10x15"]));
  rerender({ tipo: "picking" });
  expect(groups(result)).toBe(picking);
  expect(buildLabelGroups).toHaveBeenCalledTimes(2);
  expect(fetchLabelTemplates).toHaveBeenCalledTimes(1);
});

it("arranca cargando con 0 de N pedidos", () => {
  jest.mocked(fetchLabelPayload).mockReturnValueOnce(new Promise(() => {}));
  const { result } = renderHook(() => useBuiltLabels(orders, "picking"), { wrapper });
  expect(result.current.state).toEqual({ status: "loading", done: 0, total: 3 });
});

it("404: dice qué pedidos faltan y Reintentar vuelve a pedir", async () => {
  jest.mocked(fetchLabelPayload).mockRejectedValueOnce(new LabelPayloadError("No encontrados", ["o-155373"]));
  const { result } = renderHook(() => useBuiltLabels(orders, "picking"), { wrapper });
  await waitFor(() => expect(result.current.state).toEqual({ status: "error",
    message: "No se encontraron estos pedidos: ORD-155373. Puede que se hayan anulado o que sean de otra empresa." }));
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.state.status).toBe("ready"));
});

it("404: los ids que faltan se comparan sin distinguir mayúsculas", async () => {
  const refs: OrderLabelRef[] = [{ id: "AB-1", orderNumber: "ORD-1" }, { id: "AB-2", orderNumber: "ORD-2" }, { id: "AB-3", orderNumber: "ORD-3" }];
  jest.mocked(fetchLabelPayload).mockRejectedValueOnce(new LabelPayloadError("No encontrados", ["ab-1", "ab-3"]));
  const { result } = renderHook(() => useBuiltLabels(refs, "picking"), { wrapper });
  await waitFor(() => expect(result.current.state).toEqual({ status: "error",
    message: "No se encontraron estos pedidos: ORD-1, ORD-3. Puede que se hayan anulado o que sean de otra empresa." }));
});

it("otro error: mensaje genérico y queda en la consola con el motivo", async () => {
  const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  const failure = new Error("caído");
  jest.mocked(fetchLabelTemplates).mockRejectedValueOnce(failure);
  const { result } = renderHook(() => useBuiltLabels(orders, "picking"), { wrapper });
  await waitFor(() => expect(result.current.state).toEqual({ status: "error", message: "No se pudieron cargar las etiquetas. Revisa tu conexión y reintenta." }));
  expect(consoleError).toHaveBeenCalledTimes(1);
  expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("cargar"), failure);
});

it("404 con pedidos que faltan: tiene su propio aviso y no se registra en la consola", async () => {
  const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  jest.mocked(fetchLabelPayload).mockRejectedValueOnce(new LabelPayloadError("No encontrados", ["o-155373"]));
  const { result } = renderHook(() => useBuiltLabels(orders, "picking"), { wrapper });
  await waitFor(() => expect(result.current.state.status).toBe("error"));
  expect(consoleError).not.toHaveBeenCalled();
});

it("un armado que rechaza (renderer o paginador) dice que no se pudieron armar, no «revisa tu conexión», y queda en la consola", async () => {
  const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  const failure = new Error("pedido raro");
  jest.mocked(buildLabelGroups).mockRejectedValueOnce(failure);
  const { result } = renderHook(() => useBuiltLabels(orders, "picking"), { wrapper });
  await waitFor(() => expect(result.current.state).toEqual({ status: "error", message: BUILD_ERROR }));
  expect(consoleError).toHaveBeenCalledTimes(1);
  expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("armar"), failure);
  // «Reintentar» vuelve a cargar y a armar la pestaña.
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.state.status).toBe("ready"));
});

it("el error de armado de la pestaña de despacho también lo dice con su tipo", async () => {
  const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  jest.mocked(buildLabelGroups).mockRejectedValueOnce(new Error("x"));
  const { result } = renderHook(() => useBuiltLabels(orders, "despacho"), { wrapper });
  await waitFor(() => expect(result.current.state).toEqual({ status: "error", message: BUILD_ERROR }));
  expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("despacho"), expect.any(Error));
});

it("no se pudo crear el medidor: es un error de armado y queda en la consola", async () => {
  const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  const failure = new Error("sin iframe");
  mockCreateMeasurer.mockImplementationOnce(() => { throw failure; });
  const { result } = renderHook(() => useBuiltLabels(orders, "picking"), { wrapper });
  await waitFor(() => expect(result.current.state).toEqual({ status: "error", message: BUILD_ERROR }));
  expect(consoleError).toHaveBeenCalledTimes(1);
  expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("medidor"), failure);
  expect(fetchLabelPayload).not.toHaveBeenCalled();
});

it("una carga descartada (cerrar o Reintentar) que rechaza tarde no se registra en la consola", async () => {
  const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  let rejectFirst!: (e: Error) => void;
  jest.mocked(fetchLabelPayload).mockReturnValueOnce(new Promise((_, r) => { rejectFirst = r; }));
  const { result, unmount } = renderHook(() => useBuiltLabels(orders, "picking"), { wrapper });
  act(() => result.current.retry());                       // la carga vieja queda descartada por el turno nuevo
  await waitFor(() => expect(result.current.state.status).toBe("ready"));
  await act(async () => rejectFirst(new Error("tarde")));
  expect(result.current.state.status).toBe("ready");
  unmount();
  expect(consoleError).not.toHaveBeenCalled();

  let rejectSecond!: (e: Error) => void;
  jest.mocked(fetchLabelPayload).mockReturnValueOnce(new Promise((_, r) => { rejectSecond = r; }));
  const closed = renderHook(() => useBuiltLabels(orders, "picking"), { wrapper });
  closed.unmount();                                        // cerrar mientras carga
  await act(async () => rejectSecond(new Error("tarde")));
  expect(consoleError).not.toHaveBeenCalled();
});

it("un armado descartado (cerrar o Reintentar) que rechaza tarde no se registra en la consola", async () => {
  const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  let rejectFirst!: (e: Error) => void;
  jest.mocked(buildLabelGroups).mockImplementationOnce(() => new Promise((_, r) => { rejectFirst = r; }));
  const { result } = renderHook(() => useBuiltLabels(orders, "picking"), { wrapper });
  await waitFor(() => expect(buildLabelGroups).toHaveBeenCalledTimes(1));
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.state.status).toBe("ready"));
  await act(async () => rejectFirst(new Error("El medidor de etiquetas ya se cerró")));
  expect(consoleError).not.toHaveBeenCalled();

  let rejectSecond!: (e: Error) => void;
  jest.mocked(buildLabelGroups).mockImplementationOnce(() => new Promise((_, r) => { rejectSecond = r; }));
  const closed = renderHook(() => useBuiltLabels(orders, "picking"), { wrapper });
  await waitFor(() => expect(buildLabelGroups).toHaveBeenCalledTimes(3));
  closed.unmount();
  await act(async () => rejectSecond(new Error("El medidor de etiquetas ya se cerró")));
  expect(consoleError).not.toHaveBeenCalled();
});

it("cerrar mientras carga: libera el medidor y no actualiza nada después", async () => {
  let resolve!: (v: LabelOrder[]) => void;
  jest.mocked(fetchLabelPayload).mockReturnValueOnce(new Promise((r) => { resolve = r; }));
  const { unmount } = renderHook(() => useBuiltLabels(orders, "picking"), { wrapper });
  unmount();
  await act(async () => resolve([ORD_158663, ORD_155373, ORD_158962]));
  expect(mockDispose).toHaveBeenCalledTimes(1);
  expect(buildLabelGroups).not.toHaveBeenCalled();
  expect(mockOverflows).not.toHaveBeenCalled();
});

it("cerrar mientras arma: libera el medidor y el rechazo del armado no rompe nada", async () => {
  let reject!: (e: Error) => void;
  jest.mocked(buildLabelGroups).mockImplementationOnce(() => new Promise((_, r) => { reject = r; }));
  const { unmount } = renderHook(() => useBuiltLabels(orders, "picking"), { wrapper });
  await waitFor(() => expect(buildLabelGroups).toHaveBeenCalledTimes(1));
  unmount();
  expect(mockDispose).toHaveBeenCalledTimes(1);
  await act(async () => reject(new Error("El medidor de etiquetas ya se cerró")));
});

it("Reintentar mientras arma: vuelve a cargar y el armado viejo (que rechaza por el medidor liberado) se descarta", async () => {
  let reject!: (e: Error) => void;
  jest.mocked(buildLabelGroups).mockImplementationOnce(() => new Promise((_, r) => { reject = r; }));
  const { result } = renderHook(() => useBuiltLabels(orders, "picking"), { wrapper });
  await waitFor(() => expect(buildLabelGroups).toHaveBeenCalledTimes(1));
  act(() => result.current.retry());
  expect(mockDispose).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(result.current.state.status).toBe("ready"));
  await act(async () => reject(new Error("El medidor de etiquetas ya se cerró")));
  expect(result.current.state.status).toBe("ready");
  expect(groups(result).map((g) => g.key)).toEqual(["10x15"]);
  expect(fetchLabelTemplates).toHaveBeenCalledTimes(2);
  expect(fetchLabelPayload).toHaveBeenCalledTimes(2);
  expect(buildLabelGroups).toHaveBeenCalledTimes(2);
});

it("Reintentar vuelve a «cargando» y rearma la pestaña con lo nuevo", async () => {
  const { result } = renderHook(() => useBuiltLabels(orders, "picking"), { wrapper });
  await waitFor(() => expect(result.current.state.status).toBe("ready"));
  jest.mocked(fetchLabelTemplates).mockResolvedValueOnce(templatesResponse({ picking: defaultTemplate("picking", { size: "10x10" }) }));
  act(() => result.current.retry());
  expect(result.current.state).toEqual({ status: "loading", done: 0, total: 3 });
  await waitFor(() => expect(result.current.state.status).toBe("ready"));
  expect(groups(result).map((g) => g.key)).toEqual(["10x10"]);
  expect(buildLabelGroups).toHaveBeenCalledTimes(2);
});

it("Reintentar no vuelve a mostrar lo armado antes mientras rearma", async () => {
  const { result } = renderHook(() => useBuiltLabels(orders, "picking"), { wrapper });
  await waitFor(() => expect(result.current.state.status).toBe("ready"));
  jest.mocked(buildLabelGroups).mockImplementationOnce(() => new Promise(() => {}));
  act(() => result.current.retry());
  await waitFor(() => expect(buildLabelGroups).toHaveBeenCalledTimes(2));
  expect(result.current.state).toEqual({ status: "loading", done: 0, total: 3 });
});

it("avisa el progreso mientras arma", async () => {
  const many = Array.from({ length: 45 }, (_, i) => ({ id: `o-${i}`, orderNumber: `ORD-${i}` }));
  jest.mocked(fetchLabelPayload).mockResolvedValueOnce(many.map((o) => ({ ...ORD_158663, id: o.id, numero: o.orderNumber })));
  const seen: string[] = [];
  const { result } = renderHook(() => { const r = useBuiltLabels(many, "picking"); if (r.state.status === "loading") seen.push(`${r.state.done}/${r.state.total}`); return r; }, { wrapper });
  await waitFor(() => expect(result.current.state.status).toBe("ready"));
  expect(seen).toEqual(expect.arrayContaining(["0/45", "20/45", "40/45"]));
});

it("pista de courier (P6): completa el pedido que llega sin courier y no pisa el que ya trae uno", async () => {
  const sinCourier: LabelOrder = { ...ORD_155373, courier_id: null, courier: null };
  const vacio: LabelOrder = { ...ORD_155373, id: "o-vacio", numero: "ORD-VACIO", courier_id: "", courier: "" };
  const propio: LabelOrder = { ...ORD_155373, id: "o-propio", numero: "ORD-PROPIO" };       // Indriver 1, sin variante
  jest.mocked(fetchLabelPayload).mockResolvedValueOnce([sinCourier, vacio, propio]);
  const shalom = { courierId: "cour-shalom", courier: "Shalom" };
  const refs: OrderLabelRef[] = [
    { id: "o-155373", orderNumber: "ORD-155373", ...shalom },
    { id: "O-VACIO", orderNumber: "ORD-VACIO", ...shalom },                                  // el servidor devuelve el id en minúsculas
    { id: "o-propio", orderNumber: "ORD-PROPIO", ...shalom },
  ];
  const { result } = renderHook(() => useBuiltLabels(refs, "despacho"), { wrapper });
  await waitFor(() => expect(result.current.state.status).toBe("ready"));
  expect(groups(result).map((g) => [g.key, g.template.id, g.orderIds])).toEqual([
    ["10x10", "tpl-shalom", ["o-155373", "o-vacio"]],
    ["10x15", null, ["o-propio"]],
  ]);
  expect(groups(result)[0].labels.join("")).toContain("Shalom");
  expect(groups(result)[1].labels.join("")).toContain("Indriver 1");
  expect(groups(result)[1].labels.join("")).not.toContain("Shalom");
});

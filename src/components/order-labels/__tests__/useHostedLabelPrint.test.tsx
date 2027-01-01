/**
 * Limpieza FEAT-40 (PR 2, Tarea 10) — `useHostedLabelPrint()`, lo que comparten los modales anfitriones del modal de etiquetas
 * (Atención al cliente y Detalle de guía): rastrear el pedido abierto con su alcance, soltarlo solo si sigue siendo el mismo
 * y cerrarlo cuando cambian las claves del anfitrión (P2(c)). El modal se mockea: acá importa qué se rastrea y cuándo se
 * llama `onClose`.
 */
import { act, renderHook } from "@testing-library/react";
import type { OrderLabelPrintRequest } from "../types";
import { useHostedLabelPrint } from "../useHostedLabelPrint";

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { user: { id: "u-1" }, company: { id: "co-1" } } }),
}));
jest.mock("../OrderLabelPrintDialog", () => ({ OrderLabelPrintDialog: () => null }));
// El hook real de la pantalla, anotando cada pedido que el helper le abre (con su `onClose` ya envuelto).
const mockOpened: OrderLabelPrintRequest[] = [];
jest.mock("../useOrderLabelPrint", () => {
  const actual = jest.requireActual("../useOrderLabelPrint");
  const { useCallback } = jest.requireActual("react");
  return {
    ...actual,
    useOrderLabelPrint: () => {
      const labels = actual.useOrderLabelPrint();
      const realOpen = labels.open;
      const open = useCallback(
        (request: OrderLabelPrintRequest) => {
          mockOpened.push(request);
          realOpen(request);
        },
        [realOpen],
      );
      return { ...labels, open };
    },
  };
});

beforeEach(() => {
  mockOpened.length = 0;
});

const request = (orderNumber: string, onClose?: () => void): OrderLabelPrintRequest => ({
  orders: [{ id: `id-${orderNumber}`, orderNumber }],
  initialTab: "picking",
  onClose,
});

it("onClose de un pedido viejo no suelta el nuevo", () => {
  const closeA = jest.fn();
  const closeB = jest.fn();
  const { result } = renderHook(() => useHostedLabelPrint<number>(["k"]));
  act(() => result.current.open(request("ORD-A", closeA), 1));
  // Abrir B con A abierto llama al `onClose` de A (preflight m6(d)); ese aviso no puede soltar lo que se abre después.
  act(() => result.current.open(request("ORD-B", closeB), 2));
  expect(closeA).toHaveBeenCalledTimes(1);
  expect(closeB).not.toHaveBeenCalled();
  expect(result.current.tracked()?.scope).toBe(2);
  expect(result.current.tracked()?.request.orders[0].orderNumber).toBe("ORD-B");
  // Si el `onClose` envuelto de A llega tarde (cuando B ya está rastreado), tampoco suelta a B.
  act(() => mockOpened[0].onClose?.());
  expect(result.current.tracked()?.scope).toBe(2);
  expect(closeB).not.toHaveBeenCalled();
  // Al cerrar B se suelta lo rastreado y se avisa una sola vez.
  act(() => result.current.close());
  expect(closeB).toHaveBeenCalledTimes(1);
  expect(result.current.tracked()).toBeNull();
  expect(result.current.labels.dialog).toBeNull();
});

it("cambiar resetKeys cierra y llama onClose una vez", () => {
  const onClose = jest.fn();
  const { result, rerender } = renderHook(({ keys }) => useHostedLabelPrint<number>(keys), { initialProps: { keys: ["a", true] } });
  act(() => result.current.open(request("ORD-1", onClose), 7));
  expect(result.current.labels.dialog).not.toBeNull();
  // Las mismas claves en otro arreglo no cierran.
  rerender({ keys: ["a", true] });
  expect(onClose).not.toHaveBeenCalled();
  expect(result.current.tracked()).not.toBeNull();
  // Una clave distinta cierra y suelta lo rastreado.
  rerender({ keys: ["b", true] });
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(result.current.tracked()).toBeNull();
  expect(result.current.labels.dialog).toBeNull();
  rerender({ keys: ["b", true] });
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("tracked() devuelve el scope con el que se abrió", () => {
  const scope = { sawLoading: false };
  const { result } = renderHook(() => useHostedLabelPrint<typeof scope>(["k"]));
  expect(result.current.tracked()).toBeNull();
  act(() => result.current.open(request("ORD-1"), scope));
  expect(result.current.tracked()?.scope).toBe(scope);
  // Sin scope (p. ej. el rótulo), se rastrea el pedido con scope null.
  act(() => result.current.open(request("ORD-2")));
  expect(result.current.tracked()?.scope).toBeNull();
  expect(result.current.tracked()?.request.orders[0].orderNumber).toBe("ORD-2");
});

it("close es estable y no hace nada si no hay un pedido abierto", () => {
  const { result, rerender } = renderHook(({ keys }) => useHostedLabelPrint<number>(keys), { initialProps: { keys: ["a"] } });
  const close = result.current.close;
  act(() => result.current.open(request("ORD-1"), 1));
  rerender({ keys: ["a"] });
  expect(result.current.close).toBe(close);
  act(() => result.current.close());
  expect(() => act(() => result.current.close())).not.toThrow();
  expect(result.current.tracked()).toBeNull();
});

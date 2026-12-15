/**
 * Tests: useConEspera (FEAT-37 T5-7) — la búsqueda va al servidor cuando se deja de escribir, y la que llega en la URL
 * no espera.
 */
import { act, renderHook } from "@testing-library/react";
import { useConEspera } from "../useConEspera";

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it("arranca con el valor de entrada, sin esperar", () => {
  const { result } = renderHook(() => useConEspera("desde la URL", 300));
  expect(result.current).toBe("desde la URL");
});

it("cambia recién a los 300 ms del último cambio; los intermedios no pasan", () => {
  const vistos: string[] = [];
  const { result, rerender } = renderHook(({ v }) => {
    const quieto = useConEspera(v, 300);
    vistos.push(quieto);
    return quieto;
  }, { initialProps: { v: "" } });
  rerender({ v: "a" });
  act(() => void jest.advanceTimersByTime(200));
  rerender({ v: "ab" });
  act(() => void jest.advanceTimersByTime(299));
  expect(result.current).toBe("");
  act(() => void jest.advanceTimersByTime(1));
  expect(result.current).toBe("ab");
  expect(vistos).not.toContain("a");
});

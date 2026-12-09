/**
 * Tests: useFiltrosUrl — filtros de una lista que viven en la URL sin salir de la ruta. La búsqueda espera 300 ms, el
 * resto toca la URL en el acto, la URL que cambia por otro lado manda y al desmontar no queda nada pendiente.
 */
import { act, renderHook } from "@testing-library/react";
import { useFiltrosUrl } from "../useFiltrosUrl";

let mockQuery = "";
const mockReplace = jest.fn();
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mockQuery),
  usePathname: () => "/superadmin/lista",
  useRouter: () => ({ replace: mockReplace }),
}));

const CLAVES = ["filtro", "estado", "q"] as const;
const usar = () => renderHook(() => useFiltrosUrl(CLAVES, { conEspera: ["q"] }));

beforeEach(() => {
  mockQuery = "";
  mockReplace.mockClear();
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

it("lee los valores de la URL al montar; lo que no está viene vacío", () => {
  mockQuery = "filtro=mora&otra=1";
  const { result } = usar();
  expect(result.current.valores).toEqual({ filtro: "mora", estado: "", q: "" });
});

it("un filtro cambia en el acto y toca la URL en el acto, sin perder el resto de la query", () => {
  mockQuery = "otra=1";
  const { result } = usar();
  act(() => result.current.cambiar({ filtro: "mora" }));
  expect(result.current.valores.filtro).toBe("mora");
  expect(mockReplace).toHaveBeenCalledWith("/superadmin/lista?otra=1&filtro=mora", { scroll: false });
});

it("la clave con espera cambia en el acto pero la URL se toca una sola vez, 300 ms después de la última tecla", () => {
  const { result } = usar();
  act(() => result.current.cambiar({ q: "a" }));
  act(() => void jest.advanceTimersByTime(200));
  act(() => result.current.cambiar({ q: "ab" }));
  expect(result.current.valores.q).toBe("ab");
  act(() => void jest.advanceTimersByTime(299));
  expect(mockReplace).not.toHaveBeenCalled();
  act(() => void jest.advanceTimersByTime(1));
  expect(mockReplace).toHaveBeenCalledTimes(1);
  expect(mockReplace).toHaveBeenCalledWith("/superadmin/lista?q=ab", { scroll: false });
});

it("dos cambios seguidos antes de que llegue la URL no se pisan", () => {
  const { result } = usar();
  act(() => result.current.cambiar({ filtro: "mora" }));
  act(() => result.current.cambiar({ estado: "activo" }));
  expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/lista?filtro=mora&estado=activo", { scroll: false });
});

it("«null» y el texto vacío quitan la clave de la URL y, si ya no hay query, deja la ruta sola", () => {
  mockQuery = "filtro=mora";
  const { result } = usar();
  act(() => result.current.cambiar({ filtro: null }));
  expect(result.current.valores.filtro).toBe("");
  expect(mockReplace).toHaveBeenCalledWith("/superadmin/lista", { scroll: false });
});

it("un valor que ya está en la URL no la vuelve a tocar", () => {
  mockQuery = "q=ab";
  const { result } = usar();
  act(() => result.current.cambiar({ q: "ab" }));
  act(() => void jest.advanceTimersByTime(300));
  expect(mockReplace).not.toHaveBeenCalled();
});

it("si la URL cambia por otro lado (atrás, adelante o la pestaña de la sección) los valores la siguen", () => {
  mockQuery = "filtro=mora&q=ab";
  const { result, rerender } = usar();
  mockQuery = "";
  rerender();
  expect(result.current.valores).toEqual({ filtro: "", estado: "", q: "" });
  mockQuery = "estado=activo";
  rerender();
  expect(result.current.valores.estado).toBe("activo");
  expect(mockReplace).not.toHaveBeenCalled();
});

it("la URL que esta vista escribió no pisa lo que se siguió tecleando, y una búsqueda pendiente cede ante la URL nueva", () => {
  const { result, rerender } = usar();
  act(() => result.current.cambiar({ q: "a" }));
  act(() => void jest.advanceTimersByTime(300));
  act(() => result.current.cambiar({ q: "ab" }));
  mockQuery = "q=a";
  rerender();
  expect(result.current.valores.q).toBe("ab");
  // Antes de que corra la espera de «ab» llega otra URL: gana la URL y esa espera se cancela.
  mockQuery = "q=otra";
  rerender();
  expect(result.current.valores.q).toBe("otra");
  mockReplace.mockClear();
  act(() => void jest.advanceTimersByTime(1000));
  expect(mockReplace).not.toHaveBeenCalled();
});

it("al desmontar se cancela la escritura pendiente", () => {
  const { result, unmount } = usar();
  act(() => result.current.cambiar({ q: "ab" }));
  unmount();
  act(() => void jest.advanceTimersByTime(1000));
  expect(mockReplace).not.toHaveBeenCalled();
});

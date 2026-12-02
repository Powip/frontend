/**
 * Tests: usePaginas — corta filas en páginas, vuelve a la primera cuando cambian las filas (filtro u orden) y no se
 * mueve si una recarga trae las mismas filas.
 */
import { act, renderHook } from "@testing-library/react";
import { usePaginas } from "../usePaginas";

const filas = (n: number, prefijo = "f") => Array.from({ length: n }, (_, i) => ({ id: `${prefijo}${i}` }));
const clave = (f: { id: string }) => f.id;

it("corta en páginas y avanza", () => {
  const { result } = renderHook(() => usePaginas(filas(45), 20, clave));
  expect(result.current.pagina).toBe(1);
  expect(result.current.totalPaginas).toBe(3);
  expect(result.current.visibles).toHaveLength(20);
  act(() => result.current.irA(3));
  expect(result.current.visibles.map(clave)).toEqual(["f40", "f41", "f42", "f43", "f44"]);
});

it("vuelve a la página 1 cuando cambian las filas", () => {
  const { result, rerender } = renderHook(({ lista }) => usePaginas(lista, 20, clave), { initialProps: { lista: filas(45) } });
  act(() => result.current.irA(2));
  rerender({ lista: filas(45, "g") });
  expect(result.current.pagina).toBe(1);
  expect(result.current.visibles[0].id).toBe("g0");
});

it("una recarga con las mismas filas no cambia de página", () => {
  const { result, rerender } = renderHook(({ lista }) => usePaginas(lista, 20, clave), { initialProps: { lista: filas(45) } });
  act(() => result.current.irA(2));
  rerender({ lista: filas(45) });
  expect(result.current.pagina).toBe(2);
});

it("no pasa de la última página ni baja de la primera", () => {
  const { result } = renderHook(() => usePaginas(filas(45), 20, clave));
  act(() => result.current.irA(9));
  expect(result.current.pagina).toBe(3);
  act(() => result.current.irA(0));
  expect(result.current.pagina).toBe(1);
});

it("sin tamaño de página muestra todo", () => {
  const { result } = renderHook(() => usePaginas(filas(45), undefined, clave));
  expect(result.current.visibles).toHaveLength(45);
  expect(result.current.totalPaginas).toBe(1);
});

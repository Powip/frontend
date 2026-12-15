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
afterEach(() => {
  jest.useRealTimers();
  window.location.hash = "";
});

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

describe("URL en camino (varias escrituras antes de que llegue la primera)", () => {
  /** El hook con un registro de lo que se ve en cada render, para detectar un parpadeo aunque dure un solo render. */
  const conRegistro = () => {
    const vistos: string[] = [];
    const vista = renderHook(() => {
      const r = useFiltrosUrl(CLAVES, { conEspera: ["q"] });
      vistos.push(r.valores.filtro);
      return r;
    });
    return { ...vista, vistos };
  };

  it("una URL intermedia propia que llega con otra en camino no parpadea: se queda lo último que se eligió", () => {
    const { result, rerender, vistos } = conRegistro();
    act(() => result.current.cambiar({ filtro: "mora" }));
    act(() => result.current.cambiar({ filtro: "pagan" }));
    expect(mockReplace).toHaveBeenCalledTimes(2);
    const desde = vistos.length;

    // Llega la primera (la intermedia) y después la segunda: nunca se ve «mora» de nuevo.
    mockQuery = "filtro=mora";
    rerender();
    expect(result.current.valores.filtro).toBe("pagan");
    mockQuery = "filtro=pagan";
    rerender();
    expect(result.current.valores.filtro).toBe("pagan");
    expect(vistos.slice(desde)).not.toContain("mora");
  });

  it("después de una intermedia, la siguiente escritura sigue partiendo de la última que está en camino", () => {
    const { result, rerender } = usar();
    act(() => result.current.cambiar({ filtro: "mora" }));
    act(() => result.current.cambiar({ filtro: "pagan" }));
    mockQuery = "filtro=mora";
    rerender();
    // La segunda todavía no llegó: la tercera no puede perderla.
    act(() => result.current.cambiar({ estado: "activo" }));
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/lista?filtro=pagan&estado=activo", { scroll: false });
  });

  it("las que llegan en orden se van descartando: al llegar la última la lista queda vacía y se parte de la URL", () => {
    const { result, rerender } = usar();
    act(() => result.current.cambiar({ filtro: "mora" }));
    act(() => result.current.cambiar({ estado: "activo" }));
    mockQuery = "filtro=mora";
    rerender();
    mockQuery = "filtro=mora&estado=activo";
    rerender();
    act(() => result.current.cambiar({ q: "" }));
    act(() => result.current.cambiar({ filtro: null }));
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/lista?estado=activo", { scroll: false });
  });

  it("una URL que no está en la lista es de otro lado: manda, y vacía la lista (la siguiente escritura parte de ella)", () => {
    const { result, rerender } = usar();
    act(() => result.current.cambiar({ filtro: "mora" }));
    act(() => result.current.cambiar({ filtro: "pagan" }));
    // El botón «atrás» deja otra URL distinta de las dos que esta vista escribió.
    mockQuery = "filtro=otro";
    rerender();
    expect(result.current.valores.filtro).toBe("otro");
    act(() => result.current.cambiar({ estado: "activo" }));
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/lista?filtro=otro&estado=activo", { scroll: false });
  });

  it("una búsqueda que se siguió tecleando sobrevive a una intermedia propia de otra clave", () => {
    const { result, rerender } = usar();
    act(() => result.current.cambiar({ filtro: "mora" }));
    act(() => result.current.cambiar({ estado: "activo" }));
    act(() => result.current.cambiar({ q: "ab" }));
    mockQuery = "filtro=mora";
    rerender();
    expect(result.current.valores.q).toBe("ab");
    // Su espera sigue viva: a los 300 ms se escribe, partiendo de la última en camino.
    act(() => void jest.advanceTimersByTime(300));
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/lista?filtro=mora&estado=activo&q=ab", { scroll: false });
  });

  it("cambiar sigue siendo la misma función entre renders (contrato del hook)", () => {
    const { result, rerender } = usar();
    const antes = result.current.cambiar;
    act(() => result.current.cambiar({ filtro: "mora" }));
    mockQuery = "filtro=mora";
    rerender();
    expect(result.current.cambiar).toBe(antes);
  });
});

describe("el ancla de la URL", () => {
  it("se conserva al reescribir la query (un filtro o una búsqueda)", () => {
    window.location.hash = "#vencimientos";
    const { result } = usar();
    act(() => result.current.cambiar({ filtro: "mora" }));
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/lista?filtro=mora#vencimientos", { scroll: false });
    act(() => result.current.cambiar({ q: "ab" }));
    act(() => void jest.advanceTimersByTime(300));
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/lista?filtro=mora&q=ab#vencimientos", { scroll: false });
  });

  it("se conserva aunque la query quede vacía", () => {
    window.location.hash = "#vencimientos";
    mockQuery = "filtro=mora";
    const { result } = usar();
    act(() => result.current.cambiar({ filtro: null }));
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/lista#vencimientos", { scroll: false });
  });

  it("sin ancla la URL queda como siempre", () => {
    const { result } = usar();
    act(() => result.current.cambiar({ filtro: "mora" }));
    expect(mockReplace).toHaveBeenLastCalledWith("/superadmin/lista?filtro=mora", { scroll: false });
  });
});

import { render } from "@testing-library/react";
import { useKeepScrollAnchor } from "../useKeepScrollAnchor";

const ROW = 50;

function Lista({ ids }: { ids: string[] }) {
  const keep = useKeepScrollAnchor<HTMLDivElement>(ids.join("|"));
  return (
    <div ref={keep.ref} onScroll={keep.onScroll} data-testid="lista">
      {ids.map((id) => (
        <div key={id} data-anchor-id={id} data-testid={`fila-${id}`} />
      ))}
    </div>
  );
}

/** jsdom no maneja posiciones: cada fila mide ROW y su posición sale del orden actual en el DOM. */
function fijarMedidas(lista: HTMLElement) {
  Object.defineProperty(lista, "clientHeight", { configurable: true, get: () => 200 });
  const posicion = (fila: HTMLElement) =>
    Array.from(lista.querySelectorAll("[data-anchor-id]")).indexOf(fila) * ROW;
  const proto = HTMLElement.prototype;
  jest.spyOn(proto, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
    return this.dataset.anchorId ? posicion(this) : 0;
  });
  jest.spyOn(proto, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
    return this.dataset.anchorId ? ROW : 0;
  });
}

describe("useKeepScrollAnchor", () => {
  afterEach(() => jest.restoreAllMocks());

  const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];

  it("si la persona mira más abajo y un chat sube al primer lugar, la fila que veía no se mueve", () => {
    const { getByTestId, rerender } = render(<Lista ids={ids} />);
    const lista = getByTestId("lista");
    fijarMedidas(lista);
    lista.scrollTop = 150; // la primera fila entera que ve es «d»
    lista.dispatchEvent(new Event("scroll"));
    // El chat «f» recibe un mensaje y sube al primer lugar: todo lo de arriba baja una fila.
    rerender(<Lista ids={["f", "a", "b", "c", "d", "e", "g", "h"]} />);
    // «d» estaba pegada al borde de arriba (150); ahora está en 200 → el scroll sube 50.
    expect(lista.scrollTop).toBe(200);
  });

  it("arriba del todo no hace nada", () => {
    const { getByTestId, rerender } = render(<Lista ids={ids} />);
    const lista = getByTestId("lista");
    fijarMedidas(lista);
    lista.scrollTop = 0;
    lista.dispatchEvent(new Event("scroll"));
    rerender(<Lista ids={["f", "a", "b", "c", "d", "e", "g", "h"]} />);
    expect(lista.scrollTop).toBe(0);
  });

  it("si el chat que veía es el que subió, se ancla en otra fila que no se movió de lugar", () => {
    const { getByTestId, rerender } = render(<Lista ids={ids} />);
    const lista = getByTestId("lista");
    fijarMedidas(lista);
    lista.scrollTop = 100; // ve c, d, e, f
    lista.dispatchEvent(new Event("scroll"));
    // «c» (la primera que veía) sube al primer lugar: no se la toma como ancla.
    rerender(<Lista ids={["c", "a", "b", "d", "e", "f", "g", "h"]} />);
    // «d», «e» y «f» no cambiaron de lugar: su posición no varía y el scroll queda igual.
    expect(lista.scrollTop).toBe(100);
  });
});

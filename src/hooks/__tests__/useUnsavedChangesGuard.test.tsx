import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  confirmLeaveIfUnsaved,
  useUnsavedChangesGuard,
  type UnsavedChangesGuardOptions,
} from "@/hooks/useUnsavedChangesGuard";

const push = jest.fn();
const replace = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }) }));

function Page({ dirty, description, options }: { dirty: boolean; description?: string; options?: UnsavedChangesGuardOptions }) {
  const { dialog } = useUnsavedChangesGuard(dirty, options ?? (description ? { description } : undefined));
  return (
    <div>
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- el guardián intercepta cualquier <a> interno, también el que renderiza <Link> */}
      <a href="/productos" onClick={(event) => { event.preventDefault(); push("link-propio"); }}>Volver al catálogo</a>
      <a href="https://otra.com" onClick={(event) => event.preventDefault()}>Afuera</a>
      {dialog}
    </div>
  );
}

describe("useUnsavedChangesGuard (FEAT-32 M1)", () => {
  beforeEach(() => jest.clearAllMocks());

  it("sin cambios deja navegar", async () => {
    render(<Page dirty={false} />);
    await userEvent.click(screen.getByText("Volver al catálogo"));
    expect(push).toHaveBeenCalledWith("link-propio");
  });

  it("con cambios pregunta antes de salir por un link interno; «Seguir editando» se queda", async () => {
    const user = userEvent.setup();
    render(<Page dirty />);
    await user.click(screen.getByText("Volver al catálogo"));
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByText("Tienes cambios sin guardar")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Seguir editando" }));
    expect(push).not.toHaveBeenCalled();
    await user.click(screen.getByText("Volver al catálogo"));
    await user.click(screen.getByRole("button", { name: "Salir sin guardar" }));
    expect(push).toHaveBeenCalledWith("/productos");
  });

  it("sin texto propio mantiene el de la ficha de producto", async () => {
    render(<Page dirty />);
    await userEvent.click(screen.getByText("Volver al catálogo"));
    expect(screen.getByText("Si sales ahora, se pierden los cambios del contenido del producto.")).toBeInTheDocument();
  });

  it("muestra el texto que pasa la pantalla", async () => {
    render(<Page dirty description="Si sales ahora, se pierden los cambios de las plantillas, las medidas y los logos." />);
    await userEvent.click(screen.getByText("Volver al catálogo"));
    expect(screen.getByText("Si sales ahora, se pierden los cambios de las plantillas, las medidas y los logos.")).toBeInTheDocument();
  });

  it("una salida confirmada que no desmonta la pantalla (otra búsqueda) o que no se va: la guardia vuelve", async () => {
    const unloadPrevented = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    window.history.replaceState({}, "", "/productos/1");
    const { rerender } = render(<Page dirty />);
    await userEvent.click(screen.getByText("Volver al catálogo"));
    await userEvent.click(screen.getByRole("button", { name: "Salir sin guardar" }));
    expect(unloadPrevented()).toBe(false);   // saliendo: el navegador no pregunta otra vez

    // La navegación cambió la URL y la pantalla siguió montada (misma ruta con otra búsqueda): vuelve a avisar.
    window.history.replaceState({}, "", "/productos/1?tab=contenido");
    rerender(<Page dirty />);
    expect(unloadPrevented()).toBe(true);

    // Una salida que no se fue (misma URL): vuelve cuando hay cambios de nuevo.
    await userEvent.click(screen.getByText("Volver al catálogo"));
    await userEvent.click(screen.getByRole("button", { name: "Salir sin guardar" }));
    rerender(<Page dirty={false} />);
    rerender(<Page dirty />);
    expect(unloadPrevented()).toBe(true);
    window.history.replaceState({}, "", "/");
  });

  it("los links a otro sitio no se interceptan; cerrar la pestaña del navegador avisa", async () => {
    render(<Page dirty />);
    await userEvent.click(screen.getByText("Afuera"));
    expect(screen.queryByText("Tienes cambios sin guardar")).not.toBeInTheDocument();
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
});

/**
 * FEAT-40 auditoría #11 y #11b — lo nuevo es opcional: «atrás»/«adelante» del navegador (`guardHistory`), «Cerrar
 * sesión» (`guardLogout`) y los textos y el color del diálogo. Sin pedirlo, la ficha de producto (FEAT-32) sigue igual.
 */
describe("useUnsavedChangesGuard: opciones de FEAT-40", () => {
  const EDITOR: UnsavedChangesGuardOptions = {
    title: "Tienes cambios sin guardar",
    description: "Si sales ahora se pierden los cambios de la plantilla.",
    cancelLabel: "Cancelar",
    confirmLabel: "Confirmar",
    confirmTone: "primary",
    guardHistory: { fallbackHref: "/configuracion" },
    guardLogout: true,
  };
  const EDITOR_URL = "/configuracion/etiquetas?tab=despacho";
  const LEAVE_TEXT = "Si sales ahora se pierden los cambios de la plantilla.";

  /** El navegador vuelve una entrada atrás: de la centinela a la del editor (misma URL). */
  const pressBack = () => act(() => {
    window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
  });

  let go: jest.SpyInstance;
  let back: jest.SpyInstance;
  let pushState: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    // Una página anterior y el editor: la centinela queda encima de los dos.
    window.history.pushState({}, "", "/configuracion");
    window.history.pushState({}, "", EDITOR_URL);
    go = jest.spyOn(window.history, "go").mockImplementation(() => undefined);
    back = jest.spyOn(window.history, "back").mockImplementation(() => undefined);
    pushState = jest.spyOn(window.history, "pushState");
  });

  afterEach(() => jest.restoreAllMocks());

  it("textos, botones y color propios", async () => {
    render(<Page dirty options={EDITOR} />);
    await userEvent.click(screen.getByText("Volver al catálogo"));
    expect(screen.getByRole("heading", { name: "Tienes cambios sin guardar" })).toBeInTheDocument();
    expect(screen.getByText(LEAVE_TEXT)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "Confirmar" });
    expect(confirm).not.toHaveClass("bg-destructive");
    expect(screen.queryByRole("button", { name: "Salir sin guardar" })).not.toBeInTheDocument();
  });

  it("sin pedirlo (FEAT-32) no toca el historial ni pregunta con «atrás»", async () => {
    render(<Page dirty />);
    expect(pushState).not.toHaveBeenCalled();
    await pressBack();
    expect(screen.queryByText("Tienes cambios sin guardar")).not.toBeInTheDocument();
    expect(pushState).not.toHaveBeenCalled();
  });

  describe("«atrás»/«adelante» del navegador (guardHistory)", () => {
    it("sin cambios no agrega nada al historial", () => {
      render(<Page dirty={false} options={EDITOR} />);
      expect(pushState).not.toHaveBeenCalled();
    });

    it("con cambios agrega una entrada centinela con la misma URL (así «adelante» ya no tiene a dónde ir)", () => {
      const before = window.history.length;
      render(<Page dirty options={EDITOR} />);
      expect(pushState).toHaveBeenCalledTimes(1);
      expect(pushState.mock.calls[0][2]).toBeUndefined();   // sin URL: no navega
      expect(window.history.length).toBe(before + 1);
      expect(`${window.location.pathname}${window.location.search}`).toBe(EDITOR_URL);
    });

    it("«atrás» abre el mismo diálogo; «Cancelar» se queda en el editor sin perder los cambios", async () => {
      render(<Page dirty options={EDITOR} />);
      await pressBack();
      expect(screen.getByText(LEAVE_TEXT)).toBeInTheDocument();
      // La centinela se repone en el acto: otro «atrás» con el diálogo abierto tampoco sale.
      expect(pushState).toHaveBeenCalledTimes(2);
      await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
      expect(screen.queryByText(LEAVE_TEXT)).not.toBeInTheDocument();
      expect(go).not.toHaveBeenCalled();
      expect(back).not.toHaveBeenCalled();
      expect(push).not.toHaveBeenCalled();
      expect(replace).not.toHaveBeenCalled();
      // Sigue protegido: otro «atrás» vuelve a preguntar, y cerrar la pestaña también.
      await pressBack();
      expect(screen.getByText(LEAVE_TEXT)).toBeInTheDocument();
      const unload = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(unload);
      expect(unload.defaultPrevented).toBe(true);
    });

    it("«Confirmar» sale a la página anterior (la centinela y la entrada del editor)", async () => {
      render(<Page dirty options={EDITOR} />);
      await pressBack();
      await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
      expect(go).toHaveBeenCalledWith(-2);
      expect(replace).not.toHaveBeenCalled();
      // Lo que dispare esa salida ya no pregunta: ni el popstate ni el `beforeunload` de otra página.
      await pressBack();
      expect(screen.queryByText(LEAVE_TEXT)).not.toBeInTheDocument();
      const unload = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(unload);
      expect(unload.defaultPrevented).toBe(false);
    });

    it("sin página anterior (pestaña nueva), «Confirmar» va a `fallbackHref` en lugar de la centinela", async () => {
      // Solo el editor y la centinela en el historial de la pestaña.
      jest.spyOn(window.history, "length", "get").mockReturnValue(2);
      render(<Page dirty options={EDITOR} />);
      await pressBack();
      await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
      expect(go).not.toHaveBeenCalled();
      expect(replace).toHaveBeenCalledWith("/configuracion");
    });

    it("al quedar sin cambios (se guardó) quita la centinela, y ese «atrás» propio no pregunta", async () => {
      const { rerender } = render(<Page dirty options={EDITOR} />);
      rerender(<Page dirty={false} options={EDITOR} />);
      expect(back).toHaveBeenCalledTimes(1);
      await pressBack();   // el popstate de ese `back()`
      expect(screen.queryByText(LEAVE_TEXT)).not.toBeInTheDocument();
      expect(pushState).toHaveBeenCalledTimes(1);
      // Con cambios otra vez, vuelve a poner la centinela.
      rerender(<Page dirty options={EDITOR} />);
      expect(pushState).toHaveBeenCalledTimes(2);
    });

    it("si vuelve a tener cambios mientras se quita la centinela, la repone cuando el navegador termina", async () => {
      const { rerender } = render(<Page dirty options={EDITOR} />);
      rerender(<Page dirty={false} options={EDITOR} />);
      rerender(<Page dirty options={EDITOR} />);
      expect(pushState).toHaveBeenCalledTimes(1);   // todavía no: el `back()` no terminó
      await pressBack();
      expect(pushState).toHaveBeenCalledTimes(2);
      expect(screen.queryByText(LEAVE_TEXT)).not.toBeInTheDocument();
    });

    it("salir por un link con la centinela arriba la reemplaza (el historial no queda con una entrada de más)", async () => {
      render(<Page dirty options={EDITOR} />);
      await userEvent.click(screen.getByText("Volver al catálogo"));
      await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
      expect(replace).toHaveBeenCalledWith("/productos");
      expect(push).not.toHaveBeenCalledWith("/productos");
    });

    it("si la salida por un link no desmonta la pantalla (misma ruta, otra búsqueda), la guardia vuelve con su centinela", async () => {
      const { rerender } = render(<Page dirty options={EDITOR} />);
      await userEvent.click(screen.getByText("Volver al catálogo"));
      await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
      expect(replace).toHaveBeenCalledWith("/productos");
      window.history.replaceState({}, "", "/configuracion/etiquetas?tab=picking");   // la navegación terminó
      rerender(<Page dirty options={EDITOR} />);
      expect(pushState).toHaveBeenCalledTimes(2);   // centinela nueva arriba de la URL nueva
      await pressBack();
      expect(screen.getByText(LEAVE_TEXT)).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
      const proceed = jest.fn();
      act(() => confirmLeaveIfUnsaved(proceed));
      expect(proceed).not.toHaveBeenCalled();
      expect(screen.getByText(LEAVE_TEXT)).toBeInTheDocument();
    });

    it("al salir con «atrás», nada repone la centinela mientras el navegador ya está en la otra página", async () => {
      const { rerender } = render(<Page dirty options={EDITOR} />);
      await pressBack();
      await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
      expect(go).toHaveBeenCalledWith(-2);
      window.history.replaceState({}, "", "/configuracion");   // ya en la página anterior, antes de desmontarse
      await pressBack();
      rerender(<Page dirty options={EDITOR} />);
      expect(pushState).toHaveBeenCalledTimes(2);   // la del primer «atrás»; ninguna más
      expect(screen.queryByText(LEAVE_TEXT)).not.toBeInTheDocument();
    });

    it("un salto de varias páginas a la vez (otra URL) no se puede deshacer: no pregunta ni repone la centinela", async () => {
      render(<Page dirty options={EDITOR} />);
      window.history.replaceState({}, "", "/ventas");   // el navegador ya está en otra página
      await pressBack();
      expect(screen.queryByText(LEAVE_TEXT)).not.toBeInTheDocument();
      expect(pushState).toHaveBeenCalledTimes(1);
    });
  });

  describe("«Cerrar sesión» (guardLogout + confirmLeaveIfUnsaved)", () => {
    it("sin una pantalla con guardia, cierra sesión en el acto", () => {
      const proceed = jest.fn();
      confirmLeaveIfUnsaved(proceed);
      expect(proceed).toHaveBeenCalledTimes(1);
    });

    it("sin cambios, cierra sesión en el acto", () => {
      render(<Page dirty={false} options={EDITOR} />);
      const proceed = jest.fn();
      confirmLeaveIfUnsaved(proceed);
      expect(proceed).toHaveBeenCalledTimes(1);
    });

    it("con cambios abre el mismo diálogo: «Cancelar» no cierra sesión; «Confirmar» sí", async () => {
      render(<Page dirty options={{ ...EDITOR, guardHistory: undefined }} />);
      const proceed = jest.fn();
      act(() => confirmLeaveIfUnsaved(proceed));
      expect(proceed).not.toHaveBeenCalled();
      expect(screen.getByText(LEAVE_TEXT)).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
      expect(proceed).not.toHaveBeenCalled();

      act(() => confirmLeaveIfUnsaved(proceed));
      await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
      expect(proceed).toHaveBeenCalledTimes(1);
      expect(back).not.toHaveBeenCalled();
      expect(push).not.toHaveBeenCalled();
      expect(replace).not.toHaveBeenCalled();
    });

    it("con la centinela arriba, primero la quita y cierra sesión cuando el navegador termina (sin entrada de más)", async () => {
      render(<Page dirty options={EDITOR} />);
      const proceed = jest.fn();
      act(() => confirmLeaveIfUnsaved(proceed));
      await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
      expect(back).toHaveBeenCalledTimes(1);
      expect(proceed).not.toHaveBeenCalled();
      await pressBack();   // el popstate de ese `back()`
      expect(proceed).toHaveBeenCalledTimes(1);
      expect(pushState).toHaveBeenCalledTimes(1);   // no repone la centinela
      expect(screen.queryByText(LEAVE_TEXT)).not.toBeInTheDocument();
    });

    describe("nunca se queda colgado esperando el popstate (respaldo de 1 s)", () => {
      beforeEach(() => jest.useFakeTimers());
      afterEach(() => jest.useRealTimers());

      /** Confirma «Cerrar sesión» con la centinela arriba (sin `userEvent`: los relojes son falsos). */
      const confirmLogout = (proceed: () => void) => {
        act(() => confirmLeaveIfUnsaved(proceed));
        fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
        expect(back).toHaveBeenCalledTimes(1);
      };

      it("si llega el popstate, cierra sesión una vez y el respaldo no hace nada", () => {
        render(<Page dirty options={EDITOR} />);
        const proceed = jest.fn();
        confirmLogout(proceed);
        act(() => {
          window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
        });
        expect(proceed).toHaveBeenCalledTimes(1);
        act(() => jest.advanceTimersByTime(5000));
        expect(proceed).toHaveBeenCalledTimes(1);
      });

      it("si el popstate no llega, cierra sesión una vez al segundo; uno tardío no la repite ni pregunta", () => {
        render(<Page dirty options={EDITOR} />);
        const proceed = jest.fn();
        confirmLogout(proceed);
        act(() => jest.advanceTimersByTime(999));
        expect(proceed).not.toHaveBeenCalled();
        act(() => jest.advanceTimersByTime(1));
        expect(proceed).toHaveBeenCalledTimes(1);
        act(() => {
          window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
        });
        act(() => jest.advanceTimersByTime(5000));
        expect(proceed).toHaveBeenCalledTimes(1);
        expect(screen.queryByText(LEAVE_TEXT)).not.toBeInTheDocument();
        expect(pushState).toHaveBeenCalledTimes(1);   // no repone la centinela
      });

      it("si la pantalla se desmonta antes, cierra sesión una vez al desmontarse y el respaldo ya no corre", () => {
        const { unmount } = render(<Page dirty options={EDITOR} />);
        const proceed = jest.fn();
        confirmLogout(proceed);
        unmount();
        expect(proceed).toHaveBeenCalledTimes(1);
        act(() => jest.advanceTimersByTime(5000));
        window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
        expect(proceed).toHaveBeenCalledTimes(1);
      });
    });

    it("sin pedirlo (FEAT-32) cierra sesión en el acto aunque haya cambios", () => {
      render(<Page dirty />);
      const proceed = jest.fn();
      confirmLeaveIfUnsaved(proceed);
      expect(proceed).toHaveBeenCalledTimes(1);
    });

    it("al desmontarse la pantalla deja de preguntar", () => {
      const { unmount } = render(<Page dirty options={EDITOR} />);
      unmount();
      const proceed = jest.fn();
      confirmLeaveIfUnsaved(proceed);
      expect(proceed).toHaveBeenCalledTimes(1);
    });
  });
});

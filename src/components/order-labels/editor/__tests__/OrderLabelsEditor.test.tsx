/**
 * FEAT-40 F3 — pantalla «Etiquetas e impresión» (`/configuracion/etiquetas`): guardia de rol, estados de carga,
 * barra de guardado, pestañas con `?tab=`, restaurar con confirmación, fallos del guardado, guardián de cambios sin
 * guardar y logos por tienda (pendientes hasta guardar; un logo que termina de prepararse tarde no se usa).
 * Rulings R2 (mocks limpios y URL restaurada) y m6. Auditoría: cabecera del mockup (miga, título y barra; #4, #5) y
 * salir con cambios también con «atrás» y «Cerrar sesión», con el diálogo del mockup (#11, #11b).
 *
 * FEAT-40 F4 T2 — variantes de despacho por courier: chips, `?courier=` (una vez, con el editor listo), un courier
 * que no está en la lista cuenta como General, crear/eliminar variante, restaurar y vista previa por courier.
 *
 * FEAT-40 F4 T3 — los candados de «requerido por el courier» solo existen al editar la variante de un courier.
 *
 * FEAT-40 F4 T4 — «Campos propios»: el panel va entre «Contenido» y «Reglas»; la imagen de un campo se aplica a la
 * plantilla y al campo donde se eligió (si el campo ya no está o dejó de ser imagen, si cambió la empresa o se salió
 * de la pantalla, se descarta); el pedido de ejemplo de la vista previa llega al panel sin volver a avisar.
 */
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { confirmLeaveIfUnsaved } from "@/hooks/useUnsavedChangesGuard";
import { enrichLabelOrder } from "@/lib/order-labels/enrich";
import type { CustomField, LabelPaperSize, LabelTemplate } from "@/lib/order-labels/types";
import { makeVariant, newCustomField } from "../advancedEdits";
import { editorStateFrom, type EditorState } from "../editorState";
import { prepareLabelImage } from "../labelImage";
import { LivePreview, type LivePreviewProps } from "../LivePreview";
import { fictitiousSampleOrder } from "../sampleOrder";
import { fragileSampleFile } from "../sampleImage";
import { OrderLabelsEditor } from "../OrderLabelsEditor";
import { useLabelEditor, type LabelEditor } from "../useLabelEditor";
import { labelTemplateFixture, templatesResponseFixture } from "./fixtures";

const push = jest.fn();
const replace = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }), usePathname: () => "/configuracion/etiquetas" }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("../useLabelEditor", () => ({ useLabelEditor: jest.fn() }));
jest.mock("../LivePreview", () => ({ LivePreview: jest.fn(() => <div>vista previa</div>) }));
jest.mock("../labelImage", () => ({ ...jest.requireActual("../labelImage"), prepareLabelImage: jest.fn() }));
jest.mock("../sampleImage", () => ({ ...jest.requireActual("../sampleImage"), fragileSampleFile: jest.fn() }));

interface TestStore { id: string; name: string; logo_url: string | null; is_legacy?: boolean; is_active?: boolean }
interface TestCompany { id: string; name: string; cuit?: string; logoUrl?: string; stores: TestStore[] }

const KUNCA_LOGO = "https://cdn.test/k.png";
const NEW_LOGO = "data:image/png;base64,AA";
const STORES: TestStore[] = [{ id: "s-kunca", name: "KUNCA", logo_url: KUNCA_LOGO }, { id: "s-livii", name: "LIVII", logo_url: null }];
const ACME: TestCompany = { id: "c1", name: "Corporacion Aranni SAC", cuit: "20123456789", stores: STORES };
const OTRA: TestCompany = { id: "c2", name: "OTRA SAC", stores: [{ id: "s-otra", name: "OTRA TIENDA", logo_url: null }] };

// Diálogo de salida del mockup (`go`: `confirmBox('Tienes cambios sin guardar', …)`).
const LEAVE_TITLE = "Tienes cambios sin guardar";
const LEAVE_TEXT = "Si sales ahora se pierden los cambios de la plantilla.";

let role: string | null;
let company: TestCompany;
let fake: LabelEditor;

const asRole = (r: string | null) => {
  role = r;
};

function makeEditor(data = templatesResponseFixture()): LabelEditor {
  const state = editorStateFrom(data, STORES);
  return {
    status: "ready",
    retry: jest.fn(),
    data,
    draft: state,
    saved: state,
    dirty: false,
    saving: false,
    failures: [],
    update: jest.fn(),
    updateState: jest.fn(),
    stageFile: jest.fn(),
    restore: jest.fn().mockResolvedValue(undefined),
    save: jest.fn().mockResolvedValue(undefined),
  };
}

/** Cambia lo que devuelve el editor falso a partir del siguiente render. */
const editor = (over: Partial<LabelEditor>) => {
  fake = { ...fake, ...over };
};

/** La última edición del estado pasada a `updateState`, aplicada sobre `base`. */
const appliedState = (base: EditorState = fake.draft!): EditorState => {
  const edit = jest.mocked(fake.updateState).mock.calls.at(-1)?.[0];
  if (!edit) throw new Error("updateState no recibió ninguna edición");
  return edit(base);
};

/** Promesa que se resuelve o rechaza desde el test. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const pngFile = () => new File(["x"], "logo.png", { type: "image/png" });
const lastPreviewProps = () => jest.mocked(LivePreview).mock.calls.at(-1)![0];

// El `Checkbox` de Radix mide su tamaño con `ResizeObserver`, que jsdom no trae.
beforeAll(() => {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  role = "ADMIN";
  company = ACME;
  fake = makeEditor();
  jest.mocked(useAuth).mockImplementation(
    () => ({ auth: role ? { user: { id: "u-1", role }, company } : null }) as unknown as ReturnType<typeof useAuth>,
  );
  jest.mocked(useLabelEditor).mockImplementation(() => fake);
  // Un test puede cambiar la vista previa falsa: cada uno empieza con la simple.
  jest.mocked(LivePreview).mockImplementation(() => <div>vista previa</div>);
});

// La guardia de cambios mueve el historial («atrás» propio para quitar la centinela, `go(-2)` al salir): en los tests
// no se recorre de verdad, así una vuelta pendiente no cambia la URL del test siguiente.
let historyBack: jest.SpyInstance;
let historyGo: jest.SpyInstance;
beforeEach(() => {
  historyBack = jest.spyOn(window.history, "back").mockImplementation(() => undefined);
  historyGo = jest.spyOn(window.history, "go").mockImplementation(() => undefined);
});

afterEach(() => {
  historyBack.mockRestore();
  historyGo.mockRestore();
  window.history.replaceState({}, "", "/configuracion/etiquetas");
});

describe("OrderLabelsEditor", () => {
  it("un rol sin acceso vuelve al panel con aviso", () => {
    asRole("VENTAS");
    const { container, rerender } = render(<OrderLabelsEditor />);
    expect(toast.error).toHaveBeenCalledWith("No tienes permisos para acceder a esta configuración");
    expect(push).toHaveBeenCalledWith("/dashboard");
    expect(container).toBeEmptyDOMElement();
    rerender(<OrderLabelsEditor />);
    expect(push).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it("sin usuario todavía no dibuja nada ni redirige", () => {
    asRole(null);
    const { container } = render(<OrderLabelsEditor />);
    expect(container).toBeEmptyDOMElement();
    expect(push).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("cabecera del mockup: miga, título con su bajada a la izquierda y la barra de guardado a la derecha", () => {
    render(<OrderLabelsEditor />);
    const crumb = screen.getByRole("navigation", { name: "Ruta" });
    expect(crumb).toHaveTextContent("Configuración›Etiquetas e impresión");
    expect(within(crumb).getByRole("link", { name: "Configuración" })).toHaveAttribute("href", "/configuracion");
    expect(within(crumb).getByText("Etiquetas e impresión")).toHaveAttribute("aria-current", "page");

    const title = screen.getByRole("heading", { level: 1, name: "Etiquetas e impresión" });
    const description = screen.getByText("Lo que configures aquí es exactamente lo que se imprime desde Pedidos y Guías & Courier.");
    const head = title.closest("[data-mod-head]") as HTMLElement;
    expect(head).toContainElement(description);
    expect(head).toHaveClass("justify-between");
    // La barra va después del título (a la derecha): «Restaurar predeterminado» y «Guardar cambios».
    const bar = within(head).getByRole("button", { name: /Guardar cambios/ }).parentElement as HTMLElement;
    expect(within(bar).getByRole("button", { name: /Restaurar predeterminado/ })).toBeInTheDocument();
    expect(title.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Sin el «Volver» de `HeaderConfig`.
    expect(screen.queryByRole("button", { name: /Volver/ })).not.toBeInTheDocument();
    expect(screen.getByText("vista previa")).toBeInTheDocument();
  });

  it("«Cambios sin guardar» en ámbar, en la barra, solo con cambios", () => {
    const { rerender } = render(<OrderLabelsEditor />);
    expect(screen.queryByText("Cambios sin guardar")).not.toBeInTheDocument();
    editor({ dirty: true });
    rerender(<OrderLabelsEditor />);
    const dirty = screen.getByText("Cambios sin guardar");
    expect(dirty).toHaveClass("text-amber-600");
    expect(dirty.parentElement).toContainElement(screen.getByRole("button", { name: /Guardar cambios/ }));
  });

  it("bandera apagada", () => {
    editor({ status: "disabled" });
    render(<OrderLabelsEditor />);
    expect(screen.getByText("Todavía no está disponible para tu empresa")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Guardar cambios/ })).not.toBeInTheDocument();
  });

  it("cargando", () => {
    editor({ status: "loading", draft: null, saved: null });
    render(<OrderLabelsEditor />);
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Guardar cambios/ })).not.toBeInTheDocument();
    expect(document.querySelector('[data-slot="skeleton"]')).toBeInTheDocument();
  });

  it("error con reintentar", async () => {
    editor({ status: "error", draft: null, saved: null });
    render(<OrderLabelsEditor />);
    expect(screen.getByText("No se pudieron cargar las etiquetas.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(fake.retry).toHaveBeenCalledTimes(1);
  });

  it("sin cambios no se puede guardar; con cambios sí", async () => {
    const { rerender } = render(<OrderLabelsEditor />);
    expect(screen.getByRole("button", { name: /Guardar cambios/ })).toBeDisabled();
    expect(screen.queryByText("Cambios sin guardar")).not.toBeInTheDocument();
    editor({ dirty: true });
    rerender(<OrderLabelsEditor />);
    expect(screen.getByText("Cambios sin guardar")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Guardar cambios/ }));
    expect(fake.save).toHaveBeenCalled();
  });

  it("guardando, la configuración queda deshabilitada", () => {
    editor({ dirty: true, saving: true });
    render(<OrderLabelsEditor />);
    expect(screen.getByRole("switch", { name: "Mostrar Cliente" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Guardando…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Restaurar predeterminado/ })).toBeDisabled();
    expect(screen.getByLabelText("Subir logo de KUNCA")).toBeDisabled();
    // m6: el fieldset no ensancha la columna de la grilla.
    const fieldset = screen.getByRole("switch", { name: "Mostrar Cliente" }).closest("fieldset");
    expect(fieldset).toBeDisabled();
    expect(fieldset).toHaveClass("min-w-0", "border-0", "p-0", "m-0");
  });

  it("abre en despacho con ?tab=despacho", () => {
    window.history.pushState({}, "", "/configuracion/etiquetas?tab=despacho");
    render(<OrderLabelsEditor />);
    expect(screen.getByRole("tab", { name: /Etiqueta de despacho/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText(/se usa para todos los couriers que no tienen variante propia/)).toBeInTheDocument();
    expect(lastPreviewProps()).toEqual(expect.objectContaining({ tipo: "despacho", subtitle: "Despacho · General · 10 × 15 cm" }));
  });

  it("sin ?tab o con otro valor abre en picking; las pestañas cambian de plantilla", async () => {
    window.history.pushState({}, "", "/configuracion/etiquetas?tab=otra");
    render(<OrderLabelsEditor />);
    expect(screen.getByRole("tab", { name: /Etiqueta de picking/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: /Etiqueta de despacho/ })).toHaveAttribute("aria-selected", "false");
    expect(screen.queryByText(/se usa para todos los couriers que no tienen variante propia/)).not.toBeInTheDocument();
    expect(lastPreviewProps()).toEqual(expect.objectContaining({ tipo: "picking", subtitle: "Picking · 10 × 15 cm" }));

    await userEvent.click(screen.getByRole("tab", { name: /Etiqueta de despacho/ }));
    expect(screen.getByRole("tab", { name: /Etiqueta de despacho/ })).toHaveAttribute("aria-selected", "true");
    expect(lastPreviewProps().template).toBe(fake.draft!.general);
  });

  it("restaurar pide confirmación", async () => {
    render(<OrderLabelsEditor />);
    await userEvent.click(screen.getByRole("button", { name: /Restaurar predeterminado/ }));
    expect(
      screen.getByText("Se restablece la etiqueta de picking al diseño estándar de POWIP. Los logos de tus tiendas no cambian."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeInTheDocument();   // botones del mockup (`#ovConf`)
    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(fake.restore).toHaveBeenCalledWith({ tab: "picking" });
  });

  it("mientras se restaura no se puede guardar", async () => {
    const pending = deferred<void>();
    editor({ dirty: true, restore: jest.fn(() => pending.promise) });
    render(<OrderLabelsEditor />);
    await userEvent.click(screen.getByRole("button", { name: /Restaurar predeterminado/ }));
    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(screen.getByRole("button", { name: /Guardar cambios/ })).toBeDisabled();
    await act(async () => pending.resolve());
    expect(screen.getByRole("button", { name: /Guardar cambios/ })).toBeEnabled();
  });

  it("restaurar en despacho restablece la General", async () => {
    window.history.pushState({}, "", "/configuracion/etiquetas?tab=despacho");
    render(<OrderLabelsEditor />);
    await userEvent.click(screen.getByRole("button", { name: /Restaurar predeterminado/ }));
    expect(
      screen.getByText(
        "Se restablece la plantilla General de despacho al diseño estándar de POWIP. Los logos de tus tiendas no cambian.",
      ),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(fake.restore).toHaveBeenCalledWith({ tab: "despacho", courierId: null });
  });

  it("muestra qué no se guardó", () => {
    editor({
      dirty: true,
      failures: [{ step: "plantillas", what: "Etiqueta de picking", message: "Solo un administrador puede editar las etiquetas" }],
    });
    render(<OrderLabelsEditor />);
    expect(screen.getByText("No se guardó todo")).toBeInTheDocument();
    expect(screen.getByText("Etiqueta de picking: Solo un administrador puede editar las etiquetas")).toBeInTheDocument();
    expect(
      screen.getByText("Corrige y vuelve a tocar «Guardar cambios»; lo que ya se guardó no se repite."),
    ).toBeInTheDocument();
  });

  it("el aviso de fallos solo se ve mientras quedan cambios sin guardar", () => {
    editor({
      dirty: false,
      failures: [{ step: "plantillas", what: "Etiqueta de picking", message: "Solo un administrador puede editar las etiquetas" }],
    });
    const { rerender } = render(<OrderLabelsEditor />);
    expect(screen.queryByText("No se guardó todo")).not.toBeInTheDocument();
    expect(screen.queryByText("Etiqueta de picking: Solo un administrador puede editar las etiquetas")).not.toBeInTheDocument();

    editor({ dirty: true });
    rerender(<OrderLabelsEditor />);
    expect(screen.getByText("No se guardó todo")).toBeInTheDocument();
  });

  describe("salir con cambios sin guardar (auditoría #11 y #11b)", () => {
    const leaveDialog = () => screen.getByRole("alertdialog");

    it("sin cambios, la miga lleva a Configuración sin preguntar", async () => {
      render(<OrderLabelsEditor />);
      await userEvent.click(screen.getByRole("link", { name: "Configuración" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("«Configuración» de la miga pregunta con el diálogo del mockup; «Cancelar» se queda y «Confirmar» sale", async () => {
      editor({ dirty: true });
      render(<OrderLabelsEditor />);
      await userEvent.click(screen.getByRole("link", { name: "Configuración" }));
      expect(within(leaveDialog()).getByRole("heading", { name: LEAVE_TITLE })).toBeInTheDocument();
      expect(within(leaveDialog()).getByText(LEAVE_TEXT)).toBeInTheDocument();
      await userEvent.click(within(leaveDialog()).getByRole("button", { name: "Cancelar" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(push).not.toHaveBeenCalled();
      expect(replace).not.toHaveBeenCalled();

      await userEvent.click(screen.getByRole("link", { name: "Configuración" }));
      await userEvent.click(within(leaveDialog()).getByRole("button", { name: "Confirmar" }));
      // Con cambios hay una entrada centinela arriba del historial: el destino la reemplaza.
      expect(replace).toHaveBeenCalledWith("/configuracion");
    });

    it("el «atrás» del navegador pregunta con el mismo diálogo y «Cancelar» se queda sin perder los cambios", async () => {
      editor({ dirty: true });
      render(<OrderLabelsEditor />);
      act(() => {
        window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
      });
      expect(within(leaveDialog()).getByText(LEAVE_TEXT)).toBeInTheDocument();
      await userEvent.click(within(leaveDialog()).getByRole("button", { name: "Cancelar" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(historyGo).not.toHaveBeenCalled();
      expect(screen.getByText("Cambios sin guardar")).toBeInTheDocument();
      expect(fake.updateState).not.toHaveBeenCalled();
      expect(fake.update).not.toHaveBeenCalled();
    });

    it("«Cerrar sesión» con cambios pregunta antes; sin cambios, no", async () => {
      const proceed = jest.fn();
      const { rerender } = render(<OrderLabelsEditor />);
      confirmLeaveIfUnsaved(proceed);
      expect(proceed).toHaveBeenCalledTimes(1);

      editor({ dirty: true });
      rerender(<OrderLabelsEditor />);
      act(() => confirmLeaveIfUnsaved(proceed));
      expect(proceed).toHaveBeenCalledTimes(1);
      expect(within(leaveDialog()).getByText(LEAVE_TEXT)).toBeInTheDocument();
      await userEvent.click(within(leaveDialog()).getByRole("button", { name: "Confirmar" }));
      // Con cambios hay una centinela arriba del historial: primero se quita y después se cierra sesión.
      expect(historyBack).toHaveBeenCalledTimes(1);
      expect(proceed).toHaveBeenCalledTimes(1);
      act(() => {
        window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
      });
      expect(proceed).toHaveBeenCalledTimes(2);
    });
  });

  it("un clic en un campo edita la plantilla de la pestaña", async () => {
    render(<OrderLabelsEditor />);
    await userEvent.click(screen.getByRole("button", { name: "Campos y títulos de Cliente" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "DNI" }));   // en picking, DNI viene apagado (contratos §2.1)
    expect(fake.update).toHaveBeenCalledWith({ tab: "picking" }, expect.any(Function));
    const edit = jest.mocked(fake.update).mock.calls.at(-1)![1] as (t: LabelTemplate) => LabelTemplate;
    expect(edit(fake.draft!.picking).config.blocks.find((b) => b.id === "cliente")!.fields.dni).toBe(true);
  });

  it("la vista previa recibe la empresa con los logos del borrador y la misma identidad si nada cambió", () => {
    const { rerender } = render(<OrderLabelsEditor />);
    const first = lastPreviewProps();
    expect(first.companyId).toBe("c1");
    expect(first.template).toBe(fake.draft!.picking);
    expect(first.paperSizes).toBe(fake.draft!.paperSizes);
    expect(first.company).toEqual(
      expect.objectContaining({
        name: "Corporacion Aranni SAC",
        cuit: "20123456789",
        stores: [
          { id: "s-kunca", name: "KUNCA", logo_url: KUNCA_LOGO },
          { id: "s-livii", name: "LIVII", logo_url: null },
        ],
      }),
    );

    rerender(<OrderLabelsEditor />);
    expect(lastPreviewProps().company).toBe(first.company);

    // Editar la plantilla cambia el borrador pero no los logos: la empresa sigue siendo la misma.
    editor({ draft: { ...fake.draft!, picking: { ...fake.draft!.picking, header_mode: "razon" } } });
    rerender(<OrderLabelsEditor />);
    expect(lastPreviewProps().company).toBe(first.company);

    editor({ draft: { ...fake.draft!, logos: { ...fake.draft!.logos, "s-livii": NEW_LOGO } } });
    rerender(<OrderLabelsEditor />);
    expect(lastPreviewProps().company).not.toBe(first.company);
    expect(lastPreviewProps().company.stores![1].logo_url).toBe(NEW_LOGO);
  });

  it("la vista previa recibe primero las tiendas comerciales: el pedido ficticio no usa una legada ni una desactivada", () => {
    company = {
      ...ACME,
      stores: [
        { id: "s-vieja", name: "VIEJA", logo_url: null, is_legacy: true },
        { id: "s-off", name: "OFF", logo_url: null, is_active: false },
        { id: "s-kunca", name: "KUNCA", logo_url: KUNCA_LOGO },
        { id: "s-livii", name: "LIVII", logo_url: null, is_active: true },
      ],
    };
    render(<OrderLabelsEditor />);
    // Las legadas y las desactivadas siguen en la lista (un pedido real puede ser de una de ellas), pero detrás.
    expect(lastPreviewProps().company.stores!.map((s) => s.id)).toEqual(["s-kunca", "s-livii", "s-vieja", "s-off"]);
  });

  describe("logos por tienda", () => {
    it("elegir un logo lo deja preparado hasta guardar", async () => {
      const blob = new Blob(["x"], { type: "image/png" });
      jest.mocked(prepareLabelImage).mockResolvedValue({ blob, previewUrl: NEW_LOGO });
      render(<OrderLabelsEditor />);
      const file = pngFile();
      await userEvent.upload(screen.getByLabelText("Subir logo de LIVII"), file);
      expect(prepareLabelImage).toHaveBeenCalledWith(file);
      expect(fake.stageFile).toHaveBeenCalledWith(NEW_LOGO, blob);
      expect(appliedState().logos).toEqual({ "s-kunca": KUNCA_LOGO, "s-livii": NEW_LOGO });
      expect(toast.success).toHaveBeenCalledWith("Logo de LIVII listo. Guarda para aplicarlo.");
    });

    it("una imagen que no sirve avisa con el mensaje y no cambia nada", async () => {
      jest.mocked(prepareLabelImage).mockRejectedValue(new Error("No se pudo leer la imagen. Usa un PNG o JPG."));
      render(<OrderLabelsEditor />);
      await userEvent.upload(screen.getByLabelText("Subir logo de LIVII"), pngFile());
      expect(toast.error).toHaveBeenCalledWith("No se pudo leer la imagen. Usa un PNG o JPG.");
      expect(fake.stageFile).not.toHaveBeenCalled();
      expect(fake.updateState).not.toHaveBeenCalled();
    });

    it("quitar un logo lo deja en null hasta guardar", async () => {
      render(<OrderLabelsEditor />);
      await userEvent.click(screen.getByRole("button", { name: "Quitar logo de KUNCA" }));
      expect(appliedState().logos).toEqual({ "s-kunca": null, "s-livii": null });
    });

    it("mientras se prepara un logo no se puede guardar", async () => {
      const pending = deferred<{ blob: Blob; previewUrl: string }>();
      jest.mocked(prepareLabelImage).mockReturnValue(pending.promise);
      editor({ dirty: true });
      render(<OrderLabelsEditor />);
      expect(screen.getByRole("button", { name: /Guardar cambios/ })).toBeEnabled();
      await userEvent.upload(screen.getByLabelText("Subir logo de LIVII"), pngFile());
      expect(screen.getByRole("button", { name: /Guardar cambios/ })).toBeDisabled();
      await act(async () => pending.resolve({ blob: new Blob(["x"]), previewUrl: NEW_LOGO }));
      expect(screen.getByRole("button", { name: /Guardar cambios/ })).toBeEnabled();
    });

    it("un logo que termina de prepararse después de cambiar de empresa no se usa", async () => {
      const pending = deferred<{ blob: Blob; previewUrl: string }>();
      jest.mocked(prepareLabelImage).mockReturnValue(pending.promise);
      const { rerender } = render(<OrderLabelsEditor />);
      await userEvent.upload(screen.getByLabelText("Subir logo de LIVII"), pngFile());
      company = OTRA;
      rerender(<OrderLabelsEditor />);
      await act(async () => pending.resolve({ blob: new Blob(["x"]), previewUrl: NEW_LOGO }));
      expect(fake.stageFile).not.toHaveBeenCalled();
      expect(fake.updateState).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
    });

    it("un logo que termina de prepararse después de salir no se usa (ni su error)", async () => {
      const ok = deferred<{ blob: Blob; previewUrl: string }>();
      const bad = deferred<{ blob: Blob; previewUrl: string }>();
      jest.mocked(prepareLabelImage).mockReturnValueOnce(ok.promise).mockReturnValueOnce(bad.promise);
      const { unmount } = render(<OrderLabelsEditor />);
      await userEvent.upload(screen.getByLabelText("Subir logo de LIVII"), pngFile());
      await userEvent.upload(screen.getByLabelText("Subir logo de KUNCA"), pngFile());
      unmount();
      await act(async () => {
        ok.resolve({ blob: new Blob(["x"]), previewUrl: NEW_LOGO });
        bad.reject(new Error("No se pudo leer la imagen. Usa un PNG o JPG."));
      });
      expect(fake.stageFile).not.toHaveBeenCalled();
      expect(fake.updateState).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
    });
  });

  describe("variantes por courier", () => {
    const USES_GENERAL_TITLE = "Este courier usa la General: elige General o crea una variante";
    const SHALOM = { id: "c-shalom", name: "Shalom" };
    const OLVA = { id: "c-olva", name: "Olva Courier" };

    /** Editor con una variante guardada para Shalom (más chica, para distinguirla de la General). */
    const withShalomVariant = () => {
      fake = makeEditor(
        templatesResponseFixture({ variants: [labelTemplateFixture("despacho", { id: "t-shalom", courier_id: "c-shalom", is_default: false, size: "10x10" })] }),
      );
    };

    const chip = (name: RegExp) => screen.getByRole("button", { name });

    it("?courier= abre la variante de ese courier", async () => {
      window.history.pushState({}, "", "/configuracion/etiquetas?tab=despacho&courier=c-olva");
      render(<OrderLabelsEditor />);
      expect(await screen.findByRole("button", { name: /Olva Courier.*usa General/i })).toHaveAttribute("aria-pressed", "true");
      expect(screen.queryByText("Tamaño de papel")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Restaurar predeterminado/ })).toBeDisabled();
    });

    it("?courier= desconocido se ignora: Despacho queda en General", async () => {
      window.history.pushState({}, "", "/configuracion/etiquetas?tab=despacho&courier=c-borrado");
      render(<OrderLabelsEditor />);
      expect(await screen.findByRole("button", { name: /General.*base para todos/i })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByText("Tamaño de papel")).toBeInTheDocument();
      expect(lastPreviewProps()).toEqual(expect.objectContaining({ subtitle: "Despacho · General · 10 × 15 cm", sampleCourier: null }));
    });

    it("?courier= abre Despacho aunque ?tab= diga otra cosa", () => {
      window.history.pushState({}, "", "/configuracion/etiquetas?tab=picking&courier=c-olva");
      render(<OrderLabelsEditor />);
      expect(screen.getByRole("tab", { name: /Etiqueta de despacho/ })).toHaveAttribute("aria-selected", "true");
      expect(chip(/Olva Courier.*usa General/i)).toHaveAttribute("aria-pressed", "true");
    });

    it("?courier= se aplica cuando el editor queda listo, y una sola vez", async () => {
      window.history.pushState({}, "", "/configuracion/etiquetas?courier=c-olva");
      // Mientras carga todavía no hay couriers: aplicarlo ahora lo descartaría como desconocido.
      editor({ status: "loading", data: undefined, draft: null, saved: null });
      const { rerender } = render(<OrderLabelsEditor />);
      expect(screen.queryByRole("tab")).not.toBeInTheDocument();

      fake = makeEditor();
      rerender(<OrderLabelsEditor />);
      expect(screen.getByRole("tab", { name: /Etiqueta de despacho/ })).toHaveAttribute("aria-selected", "true");
      expect(chip(/Olva Courier.*usa General/i)).toHaveAttribute("aria-pressed", "true");

      await userEvent.click(chip(/General.*base para todos/i));
      editor({ data: { ...fake.data!, couriers: [...fake.data!.couriers] } });   // una recarga del listado
      rerender(<OrderLabelsEditor />);
      expect(chip(/General.*base para todos/i)).toHaveAttribute("aria-pressed", "true");
    });

    it("un courier sin variante: sin paneles, vista previa de la General con su courier y restaurar deshabilitado", async () => {
      window.history.pushState({}, "", "/configuracion/etiquetas?tab=despacho&courier=c-olva");
      const { rerender } = render(<OrderLabelsEditor />);
      expect(screen.queryByText("Contenido de la etiqueta")).not.toBeInTheDocument();
      const props = lastPreviewProps();
      expect(props).toEqual(
        expect.objectContaining({ tipo: "despacho", subtitle: "Despacho · Olva Courier (usa General) · 10 × 15 cm", sampleCourier: OLVA }),
      );
      expect(props.template).toBe(fake.draft!.general);
      expect(screen.getByRole("button", { name: /Restaurar predeterminado/ })).toHaveAttribute("title", USES_GENERAL_TITLE);

      // Sin churn: el mismo courier es el mismo objeto en el siguiente render.
      rerender(<OrderLabelsEditor />);
      expect(lastPreviewProps().sampleCourier).toBe(props.sampleCourier);

      // En picking no hay courier de ejemplo.
      await userEvent.click(screen.getByRole("tab", { name: /Etiqueta de picking/ }));
      expect(lastPreviewProps().sampleCourier).toBeNull();
      expect(screen.getByRole("button", { name: /Restaurar predeterminado/ })).toBeEnabled();
      expect(screen.getByRole("button", { name: /Restaurar predeterminado/ })).not.toHaveAttribute("title");
    });

    it("«Editar la General (afecta a todos)» vuelve a la General", async () => {
      window.history.pushState({}, "", "/configuracion/etiquetas?tab=despacho&courier=c-olva");
      render(<OrderLabelsEditor />);
      await userEvent.click(screen.getByRole("button", { name: "Editar la General (afecta a todos)" }));
      expect(chip(/General.*base para todos/i)).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByText("Tamaño de papel")).toBeInTheDocument();
    });

    it("crear variante actualiza el estado y avisa", async () => {
      window.history.pushState({}, "", "/configuracion/etiquetas?tab=despacho");
      render(<OrderLabelsEditor />);
      await userEvent.click(chip(/Olva Courier.*usa General/i));
      await userEvent.click(screen.getByRole("button", { name: "Crear variante para Olva Courier" }));
      expect(fake.updateState).toHaveBeenCalledTimes(1);
      const next = appliedState();
      expect(next.variants["c-olva"]).toEqual(makeVariant(fake.draft!.general, "c-olva"));
      expect(next.variants["c-olva"]).not.toBe(fake.draft!.general);
      expect(toast.success).toHaveBeenCalledWith("Variante creada para Olva Courier. Ajústala y guarda.");
    });

    it("crear variante no pisa una que ya existe", async () => {
      withShalomVariant();
      window.history.pushState({}, "", "/configuracion/etiquetas?tab=despacho&courier=c-olva");
      render(<OrderLabelsEditor />);
      await userEvent.click(screen.getByRole("button", { name: "Crear variante para Olva Courier" }));
      const existing = { ...fake.draft!, variants: { ...fake.draft!.variants, "c-olva": fake.draft!.variants["c-shalom"] } };
      expect(appliedState(existing)).toBe(existing);
    });

    it("con variante: se editan sus paneles, subtítulo propio y restaurar restablece la variante", async () => {
      withShalomVariant();
      window.history.pushState({}, "", "/configuracion/etiquetas?tab=despacho");
      render(<OrderLabelsEditor />);
      await userEvent.click(chip(/Shalom.*variante propia/i));
      expect(screen.getByText("Tamaño de papel")).toBeInTheDocument();
      expect(lastPreviewProps()).toEqual(expect.objectContaining({ subtitle: "Despacho · Shalom · 10 × 10 cm", sampleCourier: SHALOM }));
      expect(lastPreviewProps().template).toBe(fake.draft!.variants["c-shalom"]);

      await userEvent.click(screen.getByRole("button", { name: /^10 × 15 cm/ }));
      expect(fake.update).toHaveBeenLastCalledWith({ tab: "despacho", courierId: "c-shalom" }, expect.any(Function));

      expect(screen.getByRole("button", { name: /Restaurar predeterminado/ })).toBeEnabled();
      await userEvent.click(screen.getByRole("button", { name: /Restaurar predeterminado/ }));
      expect(
        screen.getByText("Se restablece la variante de Shalom al diseño estándar de POWIP. Los logos de tus tiendas no cambian."),
      ).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
      expect(fake.restore).toHaveBeenCalledWith({ tab: "despacho", courierId: "c-shalom" });
    });

    it("eliminar variante actualiza el estado y avisa", async () => {
      withShalomVariant();
      window.history.pushState({}, "", "/configuracion/etiquetas?tab=despacho&courier=c-shalom");
      render(<OrderLabelsEditor />);
      await userEvent.click(screen.getByRole("button", { name: "Eliminar variante" }));
      await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
      expect(appliedState().variants).toEqual({});
      expect(toast.success).toHaveBeenCalledWith("Shalom ahora usa la plantilla General");
    });

    it("un courier elegido que desaparece de la lista cuenta como General en todo", async () => {
      withShalomVariant();
      window.history.pushState({}, "", "/configuracion/etiquetas?tab=despacho&courier=c-shalom");
      const { rerender } = render(<OrderLabelsEditor />);
      expect(chip(/Shalom.*variante propia/i)).toHaveAttribute("aria-pressed", "true");
      // Se abre «Restaurar» de la variante y, entre medio, Shalom deja de estar (desactivado o cambio de empresa).
      await userEvent.click(screen.getByRole("button", { name: /Restaurar predeterminado/ }));

      editor({ data: { ...fake.data!, couriers: [OLVA] } });
      rerender(<OrderLabelsEditor />);
      await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
      expect(fake.restore).not.toHaveBeenCalled();

      expect(chip(/General.*base para todos/i)).toHaveAttribute("aria-pressed", "true");
      expect(screen.queryByRole("button", { name: /Shalom/ })).not.toBeInTheDocument();
      expect(screen.getByText("Tamaño de papel")).toBeInTheDocument();
      expect(lastPreviewProps()).toEqual(expect.objectContaining({ subtitle: "Despacho · General · 10 × 15 cm", sampleCourier: null }));
      expect(lastPreviewProps().template).toBe(fake.draft!.general);

      await userEvent.click(screen.getByRole("button", { name: /Restaurar predeterminado/ }));
      expect(
        screen.getByText("Se restablece la plantilla General de despacho al diseño estándar de POWIP. Los logos de tus tiendas no cambian."),
      ).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
      expect(fake.restore).toHaveBeenCalledWith({ tab: "despacho", courierId: null });
    });

    describe("candados de campos requeridos (solo en variantes)", () => {
      const LOCK = /Marcar como requerido por el courier|Quitar requerido/;
      const openBlock = (name: string) => userEvent.click(screen.getByRole("button", { name: `Campos y títulos de ${name}` }));

      it("la General y picking no tienen candados; la variante de un courier sí, con su nombre", async () => {
        withShalomVariant();
        window.history.pushState({}, "", "/configuracion/etiquetas?tab=despacho");
        render(<OrderLabelsEditor />);

        // General.
        await openBlock("Destinatario");
        expect(screen.getByRole("checkbox", { name: "DNI" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: LOCK })).not.toBeInTheDocument();
        expect(screen.queryByText(/requeridos por/)).not.toBeInTheDocument();

        // Variante de Shalom.
        await userEvent.click(chip(/Shalom.*variante propia/i));
        expect(screen.getByText("requeridos por Shalom")).toBeInTheDocument();
        expect(screen.getAllByRole("button", { name: /^Marcar como requerido por el courier: / })).toHaveLength(6);
        expect(screen.getByRole("checkbox", { name: "DNI" })).toBeInTheDocument();

        // Picking: sin candados ni nota.
        await userEvent.click(screen.getByRole("tab", { name: /Etiqueta de picking/ }));
        await openBlock("Cliente");
        expect(screen.getByRole("checkbox", { name: "DNI" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: LOCK })).not.toBeInTheDocument();
        expect(screen.queryByText(/requeridos por/)).not.toBeInTheDocument();

        // De vuelta en Despacho · General: tampoco.
        await userEvent.click(screen.getByRole("tab", { name: /Etiqueta de despacho/ }));
        await userEvent.click(chip(/General.*base para todos/i));
        expect(screen.queryByRole("button", { name: LOCK })).not.toBeInTheDocument();
        expect(screen.queryByText(/requeridos por/)).not.toBeInTheDocument();
      });

      it("cerrar el candado edita la variante de ese courier", async () => {
        withShalomVariant();
        window.history.pushState({}, "", "/configuracion/etiquetas?tab=despacho&courier=c-shalom");
        render(<OrderLabelsEditor />);
        await openBlock("Destinatario");
        await userEvent.click(screen.getByRole("button", { name: "Marcar como requerido por el courier: DNI" }));
        expect(fake.update).toHaveBeenLastCalledWith({ tab: "despacho", courierId: "c-shalom" }, expect.any(Function));
        const edit = jest.mocked(fake.update).mock.calls.at(-1)![1] as (t: LabelTemplate) => LabelTemplate;
        expect(edit(fake.draft!.variants["c-shalom"]).config.required).toEqual({ dest: ["dni"] });
      });

      it("un courier sin variante, o que ya no está en la lista, no muestra candados", async () => {
        withShalomVariant();
        window.history.pushState({}, "", "/configuracion/etiquetas?tab=despacho&courier=c-shalom");
        const { rerender } = render(<OrderLabelsEditor />);
        await openBlock("Destinatario");
        expect(screen.getByText("requeridos por Shalom")).toBeInTheDocument();

        // Shalom deja de estar entre los couriers: cuenta como General.
        editor({ data: { ...fake.data!, couriers: [OLVA] } });
        rerender(<OrderLabelsEditor />);
        expect(screen.queryByText(/requeridos por/)).not.toBeInTheDocument();
        await openBlock("Destinatario");
        expect(screen.queryByRole("button", { name: LOCK })).not.toBeInTheDocument();

        // Olva no tiene variante: no hay paneles.
        await userEvent.click(chip(/Olva Courier.*usa General/i));
        expect(screen.queryByText("Contenido de la etiqueta")).not.toBeInTheDocument();
        expect(screen.queryByText(/requeridos por/)).not.toBeInTheDocument();
      });
    });

    it("guardando no se crea ni se elimina una variante, pero se puede elegir el courier", async () => {
      withShalomVariant();
      editor({ dirty: true, saving: true });
      window.history.pushState({}, "", "/configuracion/etiquetas?tab=despacho");
      render(<OrderLabelsEditor />);
      await userEvent.click(chip(/Olva Courier.*usa General/i));
      expect(chip(/Olva Courier.*usa General/i)).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: "Crear variante para Olva Courier" })).toBeDisabled();

      await userEvent.click(chip(/Shalom.*variante propia/i));
      expect(chip(/Shalom.*variante propia/i)).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: "Eliminar variante" })).toBeDisabled();
      expect(fake.updateState).not.toHaveBeenCalled();
    });
  });

  describe("campos propios", () => {
    const IMAGE = "data:image/png;base64,CAMPO";
    const imageBlob = () => new Blob(["x"], { type: "image/png" });

    /** El borrador con estos campos propios en picking. */
    const pickingWith = (custom: CustomField[]): EditorState => ({
      ...fake.draft!,
      picking: { ...fake.draft!.picking, config: { ...fake.draft!.picking.config, custom } },
    });
    const lastUpdate = () => jest.mocked(fake.update).mock.calls.at(-1)!;

    it("el panel va entre «Contenido de la etiqueta» y «Reglas de visualización» y edita la plantilla de la pestaña", async () => {
      render(<OrderLabelsEditor />);
      const titles = screen.getAllByRole("heading", { level: 4 }).map((h) => h.textContent);
      const content = titles.indexOf("Contenido de la etiqueta");
      expect(titles.slice(content, content + 3)).toEqual(["Contenido de la etiqueta", "Campos propios", "Reglas de visualización"]);

      await userEvent.click(screen.getByRole("button", { name: "Agregar texto" }));
      const [target, edit] = lastUpdate();
      expect(target).toEqual({ tab: "picking" });
      expect(edit(fake.draft!.picking).config.custom).toEqual([newCustomField("text")]);
    });

    it("guardando, el panel queda deshabilitado", () => {
      editor({ dirty: true, saving: true, draft: pickingWith([newCustomField("text"), newCustomField("img")]) });
      render(<OrderLabelsEditor />);
      expect(screen.getByRole("button", { name: "Agregar texto" })).toBeDisabled();
      expect(screen.getByLabelText("Texto que se imprime")).toBeDisabled();
      expect(screen.getByRole("combobox", { name: "Insertar dato del pedido" })).toBeDisabled();
      expect(screen.getByLabelText("Subir imagen")).toBeDisabled();
      expect(screen.getAllByRole("button", { name: "Eliminar campo" })[0]).toBeDisabled();
    });

    it("elegir una imagen la deja preparada en el campo hasta guardar", async () => {
      const blob = imageBlob();
      jest.mocked(prepareLabelImage).mockResolvedValue({ blob, previewUrl: IMAGE });
      editor({ draft: pickingWith([newCustomField("text"), newCustomField("img")]) });
      render(<OrderLabelsEditor />);
      const file = pngFile();
      await userEvent.upload(screen.getByLabelText("Subir imagen"), file);
      expect(prepareLabelImage).toHaveBeenCalledWith(file);
      expect(fake.stageFile).toHaveBeenCalledWith(IMAGE, blob);
      const [target, edit] = lastUpdate();
      expect(target).toEqual({ tab: "picking" });
      expect(edit(fake.draft!.picking).config.custom).toEqual([newCustomField("text"), { ...newCustomField("img"), img_url: IMAGE }]);
    });

    it("la imagen va a la plantilla donde se eligió aunque se cambie de pestaña", async () => {
      const pending = deferred<{ blob: Blob; previewUrl: string }>();
      jest.mocked(prepareLabelImage).mockReturnValue(pending.promise);
      editor({ draft: pickingWith([newCustomField("img")]) });
      render(<OrderLabelsEditor />);
      await userEvent.upload(screen.getByLabelText("Subir imagen"), pngFile());
      await userEvent.click(screen.getByRole("tab", { name: /Etiqueta de despacho/ }));
      await act(async () => pending.resolve({ blob: imageBlob(), previewUrl: IMAGE }));
      const [target, edit] = lastUpdate();
      expect(target).toEqual({ tab: "picking" });
      expect(edit(fake.draft!.picking).config.custom[0].img_url).toBe(IMAGE);
    });

    it.each([
      ["el campo se eliminó", [] as CustomField[]],
      ["el campo pasó a ser texto", [{ ...newCustomField("img"), type: "text" as const }]],
    ])("si mientras se prepara %s, la imagen se descarta", async (_case, custom) => {
      const pending = deferred<{ blob: Blob; previewUrl: string }>();
      jest.mocked(prepareLabelImage).mockReturnValue(pending.promise);
      editor({ draft: pickingWith([newCustomField("img")]) });
      const { rerender } = render(<OrderLabelsEditor />);
      await userEvent.upload(screen.getByLabelText("Subir imagen"), pngFile());
      editor({ draft: pickingWith(custom) });
      rerender(<OrderLabelsEditor />);
      await act(async () => pending.resolve({ blob: imageBlob(), previewUrl: IMAGE }));
      expect(fake.stageFile).not.toHaveBeenCalled();
      expect(fake.update).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
    });

    it("una imagen que termina de prepararse después de salir no se usa (ni su error)", async () => {
      const ok = deferred<{ blob: Blob; previewUrl: string }>();
      const bad = deferred<{ blob: Blob; previewUrl: string }>();
      jest.mocked(prepareLabelImage).mockReturnValueOnce(ok.promise).mockReturnValueOnce(bad.promise);
      editor({ draft: pickingWith([newCustomField("img"), newCustomField("img")]) });
      const { unmount } = render(<OrderLabelsEditor />);
      const [first, second] = screen.getAllByLabelText("Subir imagen");
      await userEvent.upload(first, pngFile());
      await userEvent.upload(second, pngFile());
      unmount();
      await act(async () => {
        ok.resolve({ blob: imageBlob(), previewUrl: IMAGE });
        bad.reject(new Error("No se pudo leer la imagen. Usa un PNG o JPG."));
      });
      expect(fake.stageFile).not.toHaveBeenCalled();
      expect(fake.update).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
    });

    it("una imagen que termina de prepararse después de cambiar de empresa no se usa", async () => {
      const pending = deferred<{ blob: Blob; previewUrl: string }>();
      jest.mocked(prepareLabelImage).mockReturnValue(pending.promise);
      editor({ draft: pickingWith([newCustomField("img")]) });
      const { rerender } = render(<OrderLabelsEditor />);
      await userEvent.upload(screen.getByLabelText("Subir imagen"), pngFile());
      company = OTRA;
      rerender(<OrderLabelsEditor />);
      await act(async () => pending.resolve({ blob: imageBlob(), previewUrl: IMAGE }));
      expect(fake.stageFile).not.toHaveBeenCalled();
      expect(fake.update).not.toHaveBeenCalled();
    });

    it("una imagen que no sirve avisa con el mensaje y no cambia nada", async () => {
      jest.mocked(prepareLabelImage).mockRejectedValue(new Error("La imagen pesa 1 MB o más. Usa una más liviana."));
      editor({ draft: pickingWith([newCustomField("img")]) });
      render(<OrderLabelsEditor />);
      await userEvent.upload(screen.getByLabelText("Subir imagen"), pngFile());
      expect(toast.error).toHaveBeenCalledWith("La imagen pesa 1 MB o más. Usa una más liviana.");
      expect(fake.stageFile).not.toHaveBeenCalled();
      expect(fake.update).not.toHaveBeenCalled();
    });

    it("mientras se prepara una imagen no se puede guardar", async () => {
      const pending = deferred<{ blob: Blob; previewUrl: string }>();
      jest.mocked(prepareLabelImage).mockReturnValue(pending.promise);
      editor({ dirty: true, draft: pickingWith([newCustomField("img")]) });
      render(<OrderLabelsEditor />);
      await userEvent.upload(screen.getByLabelText("Subir imagen"), pngFile());
      expect(screen.getByRole("button", { name: /Guardar cambios/ })).toBeDisabled();
      await act(async () => pending.resolve({ blob: imageBlob(), previewUrl: IMAGE }));
      expect(screen.getByRole("button", { name: /Guardar cambios/ })).toBeEnabled();
    });

    describe("«Usar ejemplo “Frágil”» (auditoría #49)", () => {
      const SAMPLE = "Usar ejemplo “Frágil”";
      const sampleFile = () => new File(["png"], "fragil.png", { type: "image/png" });

      it("pasa por la misma preparación que un archivo elegido y queda pendiente en el campo hasta guardar", async () => {
        const file = sampleFile();
        const blob = imageBlob();
        jest.mocked(fragileSampleFile).mockResolvedValue(file);
        jest.mocked(prepareLabelImage).mockResolvedValue({ blob, previewUrl: IMAGE });
        editor({ draft: pickingWith([newCustomField("text"), newCustomField("img")]) });
        render(<OrderLabelsEditor />);
        await userEvent.click(screen.getByRole("button", { name: SAMPLE }));
        await waitFor(() => expect(fake.stageFile).toHaveBeenCalledWith(IMAGE, blob));
        expect(prepareLabelImage).toHaveBeenCalledWith(file);
        const [target, edit] = lastUpdate();
        expect(target).toEqual({ tab: "picking" });
        expect(edit(fake.draft!.picking).config.custom).toEqual([newCustomField("text"), { ...newCustomField("img"), img_url: IMAGE }]);
      });

      it("mientras se arma el ejemplo no se puede guardar", async () => {
        const pending = deferred<File>();
        jest.mocked(fragileSampleFile).mockReturnValue(pending.promise);
        jest.mocked(prepareLabelImage).mockResolvedValue({ blob: imageBlob(), previewUrl: IMAGE });
        editor({ dirty: true, draft: pickingWith([newCustomField("img")]) });
        render(<OrderLabelsEditor />);
        await userEvent.click(screen.getByRole("button", { name: SAMPLE }));
        expect(screen.getByRole("button", { name: /Guardar cambios/ })).toBeDisabled();
        expect(prepareLabelImage).not.toHaveBeenCalled();
        await act(async () => pending.resolve(sampleFile()));
        expect(screen.getByRole("button", { name: /Guardar cambios/ })).toBeEnabled();
        expect(fake.stageFile).toHaveBeenCalled();
      });

      it("si no se puede armar, avisa con el mensaje y no cambia nada", async () => {
        jest.mocked(fragileSampleFile).mockRejectedValue(new Error("No se pudo armar el ejemplo. Sube una imagen PNG o JPG."));
        editor({ draft: pickingWith([newCustomField("img")]) });
        render(<OrderLabelsEditor />);
        await userEvent.click(screen.getByRole("button", { name: SAMPLE }));
        await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo armar el ejemplo. Sube una imagen PNG o JPG."));
        expect(prepareLabelImage).not.toHaveBeenCalled();
        expect(fake.stageFile).not.toHaveBeenCalled();
        expect(fake.update).not.toHaveBeenCalled();
      });

      it("un ejemplo que termina de armarse después de salir no se usa (ni su error)", async () => {
        const pending = deferred<File>();
        jest.mocked(fragileSampleFile).mockReturnValue(pending.promise);
        editor({ draft: pickingWith([newCustomField("img")]) });
        const { unmount } = render(<OrderLabelsEditor />);
        await userEvent.click(screen.getByRole("button", { name: SAMPLE }));
        unmount();
        jest.mocked(prepareLabelImage).mockResolvedValue({ blob: imageBlob(), previewUrl: IMAGE });
        await act(async () => pending.resolve(sampleFile()));
        expect(fake.stageFile).not.toHaveBeenCalled();
        expect(fake.update).not.toHaveBeenCalled();
        expect(toast.error).not.toHaveBeenCalled();
      });
    });

    it("el pedido de ejemplo de la vista previa llega al panel, y guardarlo no hace que la vista previa vuelva a avisar", () => {
      let notices = 0;
      // Como la real: avisa cuando cambia su pedido, que depende de la empresa que recibe.
      function NotifyingPreview({ company: labelCompany, onSampleOrderChange }: LivePreviewProps) {
        useEffect(() => {
          notices += 1;
          onSampleOrderChange?.(enrichLabelOrder(fictitiousSampleOrder(labelCompany.stores?.[0]?.id ?? null), labelCompany, ""));
        }, [labelCompany, onSampleOrderChange]);
        return <div>vista previa</div>;
      }
      jest.mocked(LivePreview).mockImplementation(NotifyingPreview);
      editor({ draft: pickingWith([newCustomField("data")]) });
      render(<OrderLabelsEditor />);
      expect(screen.getByText("Se imprime como “Monto por cobrar: S/ 169.00” en el pedido de ejemplo.")).toBeInTheDocument();
      expect(notices).toBe(1);
    });

    it("el pedido de ejemplo de otra empresa no se usa", () => {
      editor({ draft: pickingWith([newCustomField("data")]) });
      const { rerender } = render(<OrderLabelsEditor />);
      expect(screen.getByText("Se imprime como “Monto por cobrar: —” en el pedido de ejemplo.")).toBeInTheDocument();
      const props = lastPreviewProps();
      act(() => props.onSampleOrderChange!(enrichLabelOrder(fictitiousSampleOrder("s-kunca"), props.company, "")));
      expect(screen.getByText("Se imprime como “Monto por cobrar: S/ 169.00” en el pedido de ejemplo.")).toBeInTheDocument();

      company = OTRA;
      rerender(<OrderLabelsEditor />);
      expect(screen.getByText("Se imprime como “Monto por cobrar: —” en el pedido de ejemplo.")).toBeInTheDocument();
    });
  });

  describe("medidas de papel propias", () => {
    const OLVA: LabelPaperSize = { id: "u1", nombre: "Olva", ancho_mm: 100, alto_mm: 120 };
    const PROVISORIA: LabelPaperSize = { id: "nuevo-1", nombre: "Provisoria", ancho_mm: 60, alto_mm: null };
    const SIZE_SAVED = (name: string) => `Medida “${name}” lista. Guarda para aplicarla.`;

    /** Borrador con estas medidas; `picking` y `general` apuntan a las medidas que se indican. */
    const withSizes = (
      sizes: LabelPaperSize[],
      use: { picking?: string; general?: string; variants?: LabelTemplate[] } = {},
    ) => {
      const base = editorStateFrom(templatesResponseFixture({ paper_sizes: sizes, variants: use.variants }), STORES);
      const draft: EditorState = {
        ...base,
        picking: { ...base.picking, size: use.picking ?? base.picking.size },
        general: { ...base.general, size: use.general ?? base.general.size },
      };
      editor({ draft, saved: draft });
    };

    const dialogBox = () => screen.getByRole("dialog");
    const typeInto = async (label: string, text: string) => {
      await userEvent.clear(screen.getByLabelText(label));
      await userEvent.type(screen.getByLabelText(label), text);
    };

    it("«Otra medida» abre el diálogo vacío; guardar la deja en el borrador y elegida en picking", async () => {
      render(<OrderLabelsEditor />);
      await userEvent.click(screen.getByRole("button", { name: /Otra medida/ }));
      expect(screen.getByRole("heading", { name: "Nueva medida de papel" })).toBeInTheDocument();
      expect(screen.getByLabelText("Nombre")).toHaveValue("");
      expect(screen.queryByRole("button", { name: "Eliminar medida" })).not.toBeInTheDocument();
      await typeInto("Ancho (mm)", "100");
      await typeInto("Alto (mm)", "120");
      await userEvent.click(screen.getByRole("button", { name: "Guardar medida" }));

      expect(fake.updateState).toHaveBeenCalledTimes(1);
      const next = appliedState();
      expect(next.paperSizes).toEqual([{ id: "nuevo-1", nombre: "10 × 12 cm", ancho_mm: 100, alto_mm: 120 }]);
      expect(next.picking.size).toBe("nuevo-1");
      expect(next.general.size).toBe(fake.draft!.general.size);
      expect(toast.success).toHaveBeenCalledWith(SIZE_SAVED("10 × 12 cm"));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("en Despacho, la medida nueva queda elegida en la General (y no en picking)", async () => {
      window.history.pushState({}, "", "/configuracion/etiquetas?tab=despacho");
      render(<OrderLabelsEditor />);
      await userEvent.click(screen.getByRole("button", { name: /Otra medida/ }));
      await userEvent.type(screen.getByLabelText("Nombre"), "Rollo");
      await typeInto("Ancho (mm)", "50");
      await userEvent.click(screen.getByRole("checkbox", { name: /Alto automático/ }));
      await userEvent.click(screen.getByRole("button", { name: "Guardar medida" }));
      const next = appliedState();
      expect(next.paperSizes).toEqual([{ id: "nuevo-1", nombre: "Rollo", ancho_mm: 50, alto_mm: null }]);
      expect(next.general.size).toBe("nuevo-1");
      expect(next.picking.size).toBe(fake.draft!.picking.size);
      expect(toast.success).toHaveBeenCalledWith(SIZE_SAVED("Rollo"));
    });

    it("con la variante de un courier, la medida nueva queda elegida en esa variante", async () => {
      editor({
        draft: editorStateFrom(
          templatesResponseFixture({ variants: [labelTemplateFixture("despacho", { id: "t-shalom", courier_id: "c-shalom", is_default: false })] }),
          STORES,
        ),
      });
      window.history.pushState({}, "", "/configuracion/etiquetas?tab=despacho&courier=c-shalom");
      render(<OrderLabelsEditor />);
      await userEvent.click(await screen.findByRole("button", { name: /Otra medida/ }));
      await typeInto("Ancho (mm)", "100");
      await typeInto("Alto (mm)", "100");
      await userEvent.click(screen.getByRole("button", { name: "Guardar medida" }));
      const next = appliedState();
      expect(next.variants["c-shalom"].size).toBe("nuevo-1");
      expect(next.general.size).toBe(fake.draft!.general.size);
    });

    it("un dato inválido no guarda ni avisa; el diálogo sigue abierto", async () => {
      render(<OrderLabelsEditor />);
      await userEvent.click(screen.getByRole("button", { name: /Otra medida/ }));
      await typeInto("Ancho (mm)", "300");
      await userEvent.click(screen.getByRole("button", { name: "Guardar medida" }));
      expect(screen.getByText("El ancho debe estar entre 40 y 210 mm.")).toBeInTheDocument();
      expect(fake.updateState).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
      expect(dialogBox()).toBeInTheDocument();
    });

    it("Cancelar no toca el borrador", async () => {
      withSizes([OLVA]);
      render(<OrderLabelsEditor />);
      await userEvent.click(screen.getByRole("button", { name: "Editar medida Olva" }));
      await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(fake.updateState).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
    });

    it("el lápiz abre la medida con sus datos y guardar cambia nombre y medidas sin cambiar lo que usa cada plantilla", async () => {
      withSizes([OLVA], { picking: "u1" });
      render(<OrderLabelsEditor />);
      await userEvent.click(screen.getByRole("button", { name: "Editar medida Olva" }));
      expect(screen.getByRole("heading", { name: "Editar medida" })).toBeInTheDocument();
      expect(screen.getByLabelText("Nombre")).toHaveValue("Olva");
      expect(screen.getByLabelText("Ancho (mm)")).toHaveValue(100);
      expect(screen.getByLabelText("Alto (mm)")).toHaveValue(120);
      await typeInto("Nombre", "Olva 10 × 13");
      await typeInto("Alto (mm)", "130");
      await userEvent.click(screen.getByRole("button", { name: "Guardar medida" }));

      const next = appliedState();
      expect(next.paperSizes).toEqual([{ id: "u1", nombre: "Olva 10 × 13", ancho_mm: 100, alto_mm: 130 }]);
      expect(next.picking.size).toBe("u1");
      expect(toast.success).toHaveBeenCalledWith(SIZE_SAVED("Olva 10 × 13"));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("guardar una edición sin cambios cierra sin tocar el borrador ni avisar «Guarda para aplicarla»", async () => {
      withSizes([OLVA]);
      render(<OrderLabelsEditor />);
      await userEvent.click(screen.getByRole("button", { name: "Editar medida Olva" }));
      await userEvent.click(screen.getByRole("button", { name: "Guardar medida" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(fake.updateState).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
    });

    it("abrir otra medida o una nueva después de editar no arrastra lo escrito", async () => {
      withSizes([OLVA, PROVISORIA]);
      render(<OrderLabelsEditor />);
      await userEvent.click(screen.getByRole("button", { name: "Editar medida Olva" }));
      await typeInto("Nombre", "Sin guardar");
      await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
      await userEvent.click(screen.getByRole("button", { name: "Editar medida Provisoria" }));
      expect(screen.getByLabelText("Nombre")).toHaveValue("Provisoria");
      expect(screen.getByRole("checkbox", { name: /Alto automático/ })).toBeChecked();
      await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
      await userEvent.click(screen.getByRole("button", { name: /Otra medida/ }));
      expect(screen.getByLabelText("Nombre")).toHaveValue("");
      expect(screen.getByLabelText("Ancho (mm)")).toHaveValue(null);
    });

    it("borrar una medida en uso avisa cuántas plantillas pasan a 10 × 15", async () => {
      withSizes([OLVA], { picking: "u1", general: "u1" });
      render(<OrderLabelsEditor />);
      await userEvent.click(screen.getByRole("button", { name: "Editar medida Olva" }));
      await userEvent.click(screen.getByRole("button", { name: "Eliminar medida" }));

      // El diálogo de la medida se cierra y se abre la confirmación; todavía no se borró nada.
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("alertdialog")).toBeInTheDocument();
      expect(screen.getByText("Eliminar medida “Olva”")).toBeInTheDocument();
      expect(screen.getByText("La usan 2 plantilla(s): pasarán a 10 × 15 cm.")).toBeInTheDocument();
      expect(fake.updateState).not.toHaveBeenCalled();

      await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
      expect(fake.updateState).toHaveBeenCalledTimes(1);
      const next = appliedState();
      expect(next.paperSizes).toEqual([]);
      expect(next.picking.size).toBe("10x15");
      expect(next.general.size).toBe("10x15");
      expect(toast.success).toHaveBeenCalledWith("Medida eliminada. Guarda para aplicarla.");
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("cuenta también las variantes que usan la medida", async () => {
      const variant = labelTemplateFixture("despacho", { id: "t-shalom", courier_id: "c-shalom", is_default: false, size: "u1" });
      withSizes([OLVA], { picking: "u1", variants: [variant] });
      render(<OrderLabelsEditor />);
      await userEvent.click(screen.getByRole("button", { name: "Editar medida Olva" }));
      await userEvent.click(screen.getByRole("button", { name: "Eliminar medida" }));
      expect(screen.getByText("La usan 2 plantilla(s): pasarán a 10 × 15 cm.")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
      const next = appliedState();
      expect(next.picking.size).toBe("10x15");
      expect(next.variants["c-shalom"].size).toBe("10x15");
    });

    it("una medida que ninguna plantilla usa lo dice; una provisoria se elimina igual", async () => {
      withSizes([PROVISORIA]);
      render(<OrderLabelsEditor />);
      await userEvent.click(screen.getByRole("button", { name: "Editar medida Provisoria" }));
      await userEvent.click(screen.getByRole("button", { name: "Eliminar medida" }));
      expect(screen.getByText("Eliminar medida “Provisoria”")).toBeInTheDocument();
      expect(screen.getByText("Ninguna plantilla la usa.")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
      expect(appliedState().paperSizes).toEqual([]);
    });

    it("cancelar la confirmación no borra nada", async () => {
      withSizes([OLVA], { picking: "u1" });
      render(<OrderLabelsEditor />);
      await userEvent.click(screen.getByRole("button", { name: "Editar medida Olva" }));
      await userEvent.click(screen.getByRole("button", { name: "Eliminar medida" }));
      await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(fake.updateState).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
    });

    it("el conteo es el de cuando se abre la confirmación", async () => {
      withSizes([OLVA], { picking: "u1", general: "u1" });
      const { rerender } = render(<OrderLabelsEditor />);
      await userEvent.click(screen.getByRole("button", { name: "Editar medida Olva" }));
      await userEvent.click(screen.getByRole("button", { name: "Eliminar medida" }));
      expect(screen.getByText("La usan 2 plantilla(s): pasarán a 10 × 15 cm.")).toBeInTheDocument();
      withSizes([OLVA], { picking: "u1" });
      rerender(<OrderLabelsEditor />);
      expect(screen.getByText("La usan 2 plantilla(s): pasarán a 10 × 15 cm.")).toBeInTheDocument();
    });

    describe("al cambiar de empresa", () => {
      it("el diálogo de medida abierto se cierra y no reaparece al volver", async () => {
        withSizes([OLVA], { picking: "u1" });
        const { rerender } = render(<OrderLabelsEditor />);
        await userEvent.click(screen.getByRole("button", { name: "Editar medida Olva" }));
        expect(dialogBox()).toBeInTheDocument();

        company = OTRA;
        rerender(<OrderLabelsEditor />);
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        company = ACME;
        rerender(<OrderLabelsEditor />);
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        expect(fake.updateState).not.toHaveBeenCalled();
      });

      it("la confirmación de borrado abierta se cierra: no se puede confirmar ni sale «Medida eliminada»", async () => {
        withSizes([OLVA], { picking: "u1" });
        const { rerender } = render(<OrderLabelsEditor />);
        await userEvent.click(screen.getByRole("button", { name: "Editar medida Olva" }));
        await userEvent.click(screen.getByRole("button", { name: "Eliminar medida" }));
        expect(screen.getByRole("alertdialog")).toBeInTheDocument();

        company = OTRA;
        rerender(<OrderLabelsEditor />);
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
        company = ACME;
        rerender(<OrderLabelsEditor />);
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Confirmar" })).not.toBeInTheDocument();
        expect(fake.updateState).not.toHaveBeenCalled();
        expect(toast.success).not.toHaveBeenCalled();
      });
    });

    describe("el foco vuelve al botón que abrió el diálogo", () => {
      // Un borrador de verdad: las ediciones se aplican y la pantalla se vuelve a dibujar (una medida borrada desaparece).
      function useStatefulEditor(): LabelEditor {
        const [draft, setDraft] = useState(fake.draft!);
        return { ...fake, draft, updateState: (edit) => setDraft((d) => edit(d)) };
      }
      beforeEach(() => {
        jest.mocked(useLabelEditor).mockImplementation(useStatefulEditor);
      });
      const createButton = () => screen.getByRole("button", { name: /Otra medida/ });
      const focusOn = (get: () => HTMLElement) => waitFor(() => expect(get()).toHaveFocus());

      it("Cancelar en el diálogo de una medida: el lápiz de esa medida", async () => {
        withSizes([OLVA, PROVISORIA]);
        render(<OrderLabelsEditor />);
        const pencil = screen.getByRole("button", { name: "Editar medida Provisoria" });
        await userEvent.click(pencil);
        await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
        await focusOn(() => pencil);
      });

      it("Escape en el diálogo de una medida nueva: «Otra medida»", async () => {
        withSizes([OLVA]);
        render(<OrderLabelsEditor />);
        await userEvent.click(createButton());
        expect(dialogBox()).toBeInTheDocument();
        await userEvent.keyboard("{Escape}");
        await focusOn(createButton);
      });

      it("guardar una medida nueva: «Otra medida»", async () => {
        withSizes([OLVA]);
        render(<OrderLabelsEditor />);
        await userEvent.click(createButton());
        await typeInto("Ancho (mm)", "100");
        await typeInto("Alto (mm)", "120");
        await userEvent.click(screen.getByRole("button", { name: "Guardar medida" }));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        await focusOn(createButton);
      });

      it("guardar el cambio de nombre de una medida: su lápiz (ya con el nombre nuevo)", async () => {
        withSizes([OLVA]);
        render(<OrderLabelsEditor />);
        await userEvent.click(screen.getByRole("button", { name: "Editar medida Olva" }));
        await typeInto("Nombre", "Olva grande");
        await userEvent.click(screen.getByRole("button", { name: "Guardar medida" }));
        await focusOn(() => screen.getByRole("button", { name: "Editar medida Olva grande" }));
      });

      it("el lápiz de otra medida no se confunde con el de la que se abrió", async () => {
        withSizes([OLVA, PROVISORIA]);
        render(<OrderLabelsEditor />);
        await userEvent.click(screen.getByRole("button", { name: "Editar medida Provisoria" }));
        await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
        await focusOn(() => screen.getByRole("button", { name: "Editar medida Provisoria" }));
        expect(screen.getByRole("button", { name: "Editar medida Olva" })).not.toHaveFocus();
      });

      it("«Eliminar medida»: el foco queda en la confirmación, no se lo lleva el diálogo que se cierra", async () => {
        withSizes([OLVA], { picking: "u1" });
        render(<OrderLabelsEditor />);
        const pencil = screen.getByRole("button", { name: "Editar medida Olva" });
        await userEvent.click(pencil);
        await userEvent.click(screen.getByRole("button", { name: "Eliminar medida" }));
        const confirm = screen.getByRole("alertdialog");
        // Radix devuelve el foco al cerrar un diálogo en el turno siguiente: se espera a que pase.
        await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
        expect(confirm).toContainElement(document.activeElement as HTMLElement);
        expect(pencil).not.toHaveFocus();
      });

      it("cancelar la confirmación de borrado: el lápiz de la medida", async () => {
        withSizes([OLVA], { picking: "u1" });
        render(<OrderLabelsEditor />);
        const pencil = screen.getByRole("button", { name: "Editar medida Olva" });
        await userEvent.click(pencil);
        await userEvent.click(screen.getByRole("button", { name: "Eliminar medida" }));
        await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancelar" }));
        await focusOn(() => pencil);
      });

      it("borrar la medida (ya no hay lápiz): «Otra medida»", async () => {
        withSizes([OLVA], { picking: "u1" });
        render(<OrderLabelsEditor />);
        await userEvent.click(screen.getByRole("button", { name: "Editar medida Olva" }));
        await userEvent.click(screen.getByRole("button", { name: "Eliminar medida" }));
        await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Confirmar" }));
        expect(screen.queryByRole("button", { name: "Editar medida Olva" })).not.toBeInTheDocument();
        await focusOn(createButton);
      });
    });

    it("guardando, el lápiz y «Otra medida» quedan deshabilitados", () => {
      withSizes([OLVA]);
      editor({ dirty: true, saving: true });
      render(<OrderLabelsEditor />);
      expect(screen.getByRole("button", { name: "Editar medida Olva" })).toBeDisabled();
      expect(screen.getByRole("button", { name: /Otra medida/ })).toBeDisabled();
    });

    it("con un courier que usa la General no hay panel de tamaño, así que tampoco «Otra medida»", () => {
      window.history.pushState({}, "", "/configuracion/etiquetas?tab=despacho&courier=c-olva");
      render(<OrderLabelsEditor />);
      expect(screen.queryByRole("button", { name: /Otra medida/ })).not.toBeInTheDocument();
    });
  });
});

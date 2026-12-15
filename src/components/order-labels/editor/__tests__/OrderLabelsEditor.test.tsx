/**
 * FEAT-40 F3 — pantalla «Etiquetas e impresión» (`/configuracion/etiquetas`): guardia de rol, estados de carga,
 * barra de guardado, pestañas con `?tab=`, restaurar con confirmación, fallos del guardado, guardián de cambios sin
 * guardar y logos por tienda (pendientes hasta guardar; un logo que termina de prepararse tarde no se usa).
 * Rulings R2 (mocks limpios y URL restaurada), R6(a) (encabezado `HeaderConfig`) y m6.
 */
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import type { LabelTemplate } from "@/lib/order-labels/types";
import { editorStateFrom, type EditorState } from "../editorState";
import { prepareLabelImage } from "../labelImage";
import { LivePreview } from "../LivePreview";
import { OrderLabelsEditor } from "../OrderLabelsEditor";
import { useLabelEditor, type LabelEditor } from "../useLabelEditor";
import { templatesResponseFixture } from "./fixtures";

const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/configuracion/etiquetas" }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("../useLabelEditor", () => ({ useLabelEditor: jest.fn() }));
jest.mock("../LivePreview", () => ({ LivePreview: jest.fn(() => <div>vista previa</div>) }));
jest.mock("../labelImage", () => ({ ...jest.requireActual("../labelImage"), prepareLabelImage: jest.fn() }));

interface TestStore { id: string; name: string; logo_url: string | null; is_legacy?: boolean; is_active?: boolean }
interface TestCompany { id: string; name: string; cuit?: string; logoUrl?: string; stores: TestStore[] }

const KUNCA_LOGO = "https://cdn.test/k.png";
const NEW_LOGO = "data:image/png;base64,AA";
const STORES: TestStore[] = [{ id: "s-kunca", name: "KUNCA", logo_url: KUNCA_LOGO }, { id: "s-livii", name: "LIVII", logo_url: null }];
const ACME: TestCompany = { id: "c1", name: "Corporacion Aranni SAC", cuit: "20123456789", stores: STORES };
const OTRA: TestCompany = { id: "c2", name: "OTRA SAC", stores: [{ id: "s-otra", name: "OTRA TIENDA", logo_url: null }] };

const LEAVE_TEXT = "Si sales ahora, se pierden los cambios de las plantillas, las medidas y los logos.";

let role: string | null;
let company: TestCompany;
let fake: LabelEditor;

const asRole = (r: string | null) => {
  role = r;
};

function makeEditor(): LabelEditor {
  const data = templatesResponseFixture();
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

beforeEach(() => {
  jest.clearAllMocks();
  role = "ADMIN";
  company = ACME;
  fake = makeEditor();
  jest.mocked(useAuth).mockImplementation(
    () => ({ auth: role ? { user: { id: "u-1", role }, company } : null }) as unknown as ReturnType<typeof useAuth>,
  );
  jest.mocked(useLabelEditor).mockImplementation(() => fake);
});

afterEach(() => window.history.replaceState({}, "", "/configuracion/etiquetas"));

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

  it("encabezado de Configuración con título y descripción", () => {
    render(<OrderLabelsEditor />);
    expect(screen.getByRole("heading", { name: "Etiquetas e impresión" })).toBeInTheDocument();
    expect(
      screen.getByText("Lo que configures aquí es exactamente lo que se imprime desde Pedidos y Guías & Courier."),
    ).toBeInTheDocument();
    expect(screen.getByText("vista previa")).toBeInTheDocument();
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
    await userEvent.click(screen.getByRole("button", { name: "Restaurar" }));
    expect(fake.restore).toHaveBeenCalledWith({ tab: "picking" });
  });

  it("mientras se restaura no se puede guardar", async () => {
    const pending = deferred<void>();
    editor({ dirty: true, restore: jest.fn(() => pending.promise) });
    render(<OrderLabelsEditor />);
    await userEvent.click(screen.getByRole("button", { name: /Restaurar predeterminado/ }));
    await userEvent.click(screen.getByRole("button", { name: "Restaurar" }));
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
    await userEvent.click(screen.getByRole("button", { name: "Restaurar" }));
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

  it("«Volver» con cambios pide confirmación", async () => {
    editor({ dirty: true });
    render(<OrderLabelsEditor />);
    await userEvent.click(screen.getByRole("button", { name: /Volver/ }));
    expect(screen.getByText(LEAVE_TEXT)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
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
});

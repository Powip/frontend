/**
 * FEAT-40 F4 T5 — diálogo de medida de papel propia (mockup `#ovSize`): validación con los textos de
 * `paperSizeProblem` (solo después de intentar guardar), alto automático, nombre por defecto, editar trae los
 * datos de la medida y ofrece eliminarla, y el formulario se rearma cada vez que se abre (ruling R2: mocks limpios).
 */
import type { ComponentProps } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { LabelPaperSize } from "@/lib/order-labels/types";
import { PaperSizeDialog } from "../PaperSizeDialog";

const OLVA: LabelPaperSize = { id: "u1", nombre: "Olva", ancho_mm: 100, alto_mm: 120 };
const ROLLO: LabelPaperSize = { id: "u2", nombre: "Rollo 5 × 8 cm", ancho_mm: 50, alto_mm: null };

const WIDTH_ERROR = "El ancho debe estar entre 40 y 210 mm.";
const HEIGHT_ERROR = "El alto debe estar entre 30 y 297 mm, o marca “Alto automático”.";
const WHOLE_MM_ERROR = "Usa milímetros enteros.";

const onSave = jest.fn();
const onDelete = jest.fn();
const onClose = jest.fn();

type DialogProps = Partial<ComponentProps<typeof PaperSizeDialog>>;
const dialog = (props: DialogProps = {}) => (
  <PaperSizeDialog open size={null} onSave={onSave} onDelete={onDelete} onClose={onClose} {...props} />
);

const save = () => userEvent.click(screen.getByRole("button", { name: "Guardar medida" }));

// El `Checkbox` de Radix mide su tamaño con `ResizeObserver`, que jsdom no trae.
beforeAll(() => {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => jest.clearAllMocks());

describe("PaperSizeDialog", () => {
  it("nueva: título, bajada y campos vacíos con los textos del mockup, sin «Eliminar medida»", () => {
    render(dialog());
    expect(screen.getByRole("heading", { name: "Nueva medida de papel" })).toBeInTheDocument();
    expect(screen.getByText("Usa la medida exacta del rollo o etiqueta de tu impresora. Ancho de 40 a 210 mm.")).toBeInTheDocument();
    const name = screen.getByLabelText("Nombre");
    expect(name).toHaveValue("");
    expect(name).toHaveAttribute("placeholder", "Ej. Etiqueta Olva 10 × 12");
    expect(name).toHaveAttribute("maxlength", "60");
    expect(screen.getByLabelText("Ancho (mm)")).toHaveAttribute("type", "number");
    expect(screen.getByLabelText("Ancho (mm)")).toHaveAttribute("placeholder", "100");
    expect(screen.getByLabelText("Alto (mm)")).toHaveAttribute("placeholder", "120");
    expect(screen.getByRole("checkbox", { name: "Alto automático (rollo continuo, se corta según el contenido)" })).not.toBeChecked();
    expect(screen.queryByRole("button", { name: "Eliminar medida" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeInTheDocument();
  });

  it("valida ancho y alto con los textos del mockup", async () => {
    render(dialog());
    await userEvent.type(screen.getByLabelText("Ancho (mm)"), "300");
    await save();
    expect(screen.getByText(WIDTH_ERROR)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("en rango pero con decimales avisa «Usa milímetros enteros.» en el campo que lo tiene", async () => {
    render(dialog());
    await userEvent.type(screen.getByLabelText("Ancho (mm)"), "100.5");
    await userEvent.type(screen.getByLabelText("Alto (mm)"), "120");
    await save();
    expect(screen.getByRole("alert")).toHaveTextContent(WHOLE_MM_ERROR);
    expect(screen.getByLabelText("Ancho (mm)")).toHaveAttribute("aria-invalid", "true");
    expect(onSave).not.toHaveBeenCalled();
  });

  it("sin alto y sin «Alto automático» no guarda y avisa; al corregir, el aviso se va", async () => {
    render(dialog());
    await userEvent.type(screen.getByLabelText("Ancho (mm)"), "100");
    await save();
    expect(screen.getByText(HEIGHT_ERROR)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("Alto (mm)"), "120");
    expect(screen.queryByText(HEIGHT_ERROR)).not.toBeInTheDocument();
    await save();
    expect(onSave).toHaveBeenCalledWith({ nombre: "10 × 12 cm", ancho_mm: 100, alto_mm: 120 });
  });

  it("el aviso no sale antes de intentar guardar", async () => {
    render(dialog());
    await userEvent.type(screen.getByLabelText("Ancho (mm)"), "300");
    expect(screen.queryByText(WIDTH_ERROR)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  describe("el aviso se une al campo con el problema (accesibilidad)", () => {
    const fieldsOf = () => ({
      nombre: screen.getByLabelText("Nombre"),
      ancho: screen.getByLabelText("Ancho (mm)"),
      alto: screen.getByLabelText("Alto (mm)"),
    });
    const expectOnly = (invalid: "nombre" | "ancho" | "alto" | null) => {
      const fields = fieldsOf();
      const error = screen.queryByRole("alert");
      for (const [name, field] of Object.entries(fields)) {
        if (name === invalid) {
          expect(error).toHaveAttribute("id");
          expect(field).toHaveAttribute("aria-invalid", "true");
          expect(field).toHaveAttribute("aria-describedby", error!.id);
        } else {
          expect(field).not.toHaveAttribute("aria-invalid");
          expect(field).not.toHaveAttribute("aria-describedby");
        }
      }
      if (invalid === null) expect(error).not.toBeInTheDocument();
    };

    it("sin intentar guardar, ningún campo se marca", async () => {
      render(dialog());
      await userEvent.type(screen.getByLabelText("Ancho (mm)"), "300");
      expectOnly(null);
    });

    it("ancho inválido: se marca el ancho, apuntando al aviso", async () => {
      render(dialog());
      await userEvent.type(screen.getByLabelText("Ancho (mm)"), "300");
      await save();
      expectOnly("ancho");
    });

    it("alto inválido: se marca el alto y no el ancho; al corregirlo, la marca se va con el aviso", async () => {
      render(dialog());
      await userEvent.type(screen.getByLabelText("Ancho (mm)"), "100");
      await save();
      expectOnly("alto");
      await userEvent.type(screen.getByLabelText("Alto (mm)"), "120");
      expectOnly(null);
    });

    it("nombre demasiado largo: se marca el nombre", async () => {
      render(dialog());
      await userEvent.type(screen.getByLabelText("Ancho (mm)"), "100");
      await userEvent.type(screen.getByLabelText("Alto (mm)"), "120");
      // `maxlength` no frena un valor puesto desde afuera (pegado, autocompletado): lo revisa la validación.
      fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "a".repeat(61) } });
      await save();
      expect(screen.getByText("El nombre no puede tener más de 60 caracteres.")).toBeInTheDocument();
      expectOnly("nombre");
    });
  });

  it("los decimales no son medidas válidas", async () => {
    render(dialog());
    await userEvent.type(screen.getByLabelText("Ancho (mm)"), "50.5");
    await save();
    expect(screen.getByText(WHOLE_MM_ERROR)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("alto automático y nombre por defecto", async () => {
    render(dialog());
    await userEvent.type(screen.getByLabelText("Ancho (mm)"), "50");
    await userEvent.click(screen.getByRole("checkbox", { name: /Alto automático/ }));
    expect(screen.getByLabelText("Alto (mm)")).toBeDisabled();
    await save();
    expect(onSave).toHaveBeenCalledWith({ nombre: "5 × continuo", ancho_mm: 50, alto_mm: null });
  });

  it("guarda el nombre recortado y el alto escrito", async () => {
    render(dialog());
    await userEvent.type(screen.getByLabelText("Nombre"), "  Etiqueta Olva 10 × 12  ");
    await userEvent.type(screen.getByLabelText("Ancho (mm)"), "100");
    await userEvent.type(screen.getByLabelText("Alto (mm)"), "120");
    await save();
    expect(onSave).toHaveBeenCalledWith({ nombre: "Etiqueta Olva 10 × 12", ancho_mm: 100, alto_mm: 120 });
  });

  it("con Enter en un campo también guarda (y valida igual)", async () => {
    render(dialog());
    await userEvent.type(screen.getByLabelText("Ancho (mm)"), "300{Enter}");
    expect(screen.getByText(WIDTH_ERROR)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
    await userEvent.clear(screen.getByLabelText("Ancho (mm)"));
    await userEvent.type(screen.getByLabelText("Ancho (mm)"), "100");
    await userEvent.type(screen.getByLabelText("Alto (mm)"), "120{Enter}");
    expect(onSave).toHaveBeenCalledWith({ nombre: "10 × 12 cm", ancho_mm: 100, alto_mm: 120 });
  });

  it("editar trae los datos y ofrece eliminar", async () => {
    render(dialog({ size: OLVA }));
    expect(screen.getByRole("heading", { name: "Editar medida" })).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre")).toHaveValue("Olva");
    expect(screen.getByLabelText("Ancho (mm)")).toHaveValue(100);
    expect(screen.getByLabelText("Alto (mm)")).toHaveValue(120);
    expect(screen.getByRole("checkbox", { name: /Alto automático/ })).not.toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Eliminar medida" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("editar una medida de alto automático la abre con la casilla marcada y el alto apagado", async () => {
    render(dialog({ size: ROLLO }));
    expect(screen.getByRole("checkbox", { name: /Alto automático/ })).toBeChecked();
    expect(screen.getByLabelText("Alto (mm)")).toBeDisabled();
    expect(screen.getByLabelText("Alto (mm)")).toHaveValue(null);
    await save();
    expect(onSave).toHaveBeenCalledWith({ nombre: "Rollo 5 × 8 cm", ancho_mm: 50, alto_mm: null });
  });

  it("al desmarcar «Alto automático» se puede escribir el alto", async () => {
    render(dialog({ size: ROLLO }));
    await userEvent.click(screen.getByRole("checkbox", { name: /Alto automático/ }));
    expect(screen.getByLabelText("Alto (mm)")).toBeEnabled();
    await userEvent.type(screen.getByLabelText("Alto (mm)"), "80");
    await save();
    expect(onSave).toHaveBeenCalledWith({ nombre: "Rollo 5 × 8 cm", ancho_mm: 50, alto_mm: 80 });
  });

  it("Cancelar cierra sin guardar", async () => {
    render(dialog({ size: OLVA }));
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("Escape también cierra", async () => {
    render(dialog());
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("cerrado no dibuja nada", () => {
    render(dialog({ open: false }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("el formulario se rearma cada vez que se abre: lo escrito y el aviso no sobreviven, y trae la medida que toca", async () => {
    const { rerender } = render(dialog());
    await userEvent.type(screen.getByLabelText("Nombre"), "Borrador");
    await userEvent.type(screen.getByLabelText("Ancho (mm)"), "300");
    await userEvent.click(screen.getByRole("checkbox", { name: /Alto automático/ }));
    await save();
    expect(screen.getByText(WIDTH_ERROR)).toBeInTheDocument();

    rerender(dialog({ open: false }));
    rerender(dialog({ open: true }));
    expect(screen.getByLabelText("Nombre")).toHaveValue("");
    expect(screen.getByLabelText("Ancho (mm)")).toHaveValue(null);
    expect(screen.getByRole("checkbox", { name: /Alto automático/ })).not.toBeChecked();
    expect(screen.queryByText(WIDTH_ERROR)).not.toBeInTheDocument();

    rerender(dialog({ open: false, size: OLVA }));
    rerender(dialog({ open: true, size: OLVA }));
    expect(screen.getByLabelText("Nombre")).toHaveValue("Olva");
    await userEvent.clear(screen.getByLabelText("Nombre"));
    await userEvent.type(screen.getByLabelText("Nombre"), "Cambiado");

    rerender(dialog({ open: false, size: OLVA }));
    rerender(dialog({ open: true, size: ROLLO }));
    expect(screen.getByLabelText("Nombre")).toHaveValue("Rollo 5 × 8 cm");
    expect(screen.getByRole("checkbox", { name: /Alto automático/ })).toBeChecked();
  });

  it("cerrar sin guardar y volver a abrir la misma medida descarta lo escrito", async () => {
    const { rerender } = render(dialog({ size: OLVA }));
    await userEvent.clear(screen.getByLabelText("Ancho (mm)"));
    await userEvent.type(screen.getByLabelText("Ancho (mm)"), "55");
    rerender(dialog({ open: false, size: OLVA }));
    rerender(dialog({ open: true, size: OLVA }));
    expect(screen.getByLabelText("Ancho (mm)")).toHaveValue(100);
  });
});

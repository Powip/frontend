/**
 * FEAT-40 F3 — panel «Tamaño de papel» del editor: los 4 tamaños fijos, las medidas propias (solo elegir),
 * etiquetas por hoja en A4 y el aviso de la impresora. El seleccionado sale de `effectiveSize` (ruling m4).
 *
 * FEAT-40 F4 T5 — con `onEditSize` cada medida propia lleva su lápiz y con `onCreateSize` aparece «Otra medida»; sin
 * esas props no se dibujan (el test de F3 de arriba sigue valiendo).
 */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { LabelPaperSize, LabelTemplate } from "@/lib/order-labels/types";
import { PaperSizePanel } from "../PaperSizePanel";
import { labelTemplateFixture } from "./fixtures";

const tpl = labelTemplateFixture;
const onChange = jest.fn();
const apply = (): ((t: LabelTemplate) => LabelTemplate) => onChange.mock.calls.at(-1)[0];

const ROLLO: LabelPaperSize = { id: "u1", nombre: "Rollo 5 × 8 cm", ancho_mm: 50, alto_mm: null };
const ETIQUETA: LabelPaperSize = { id: "u2", nombre: "Etiqueta 7,5 × 10", ancho_mm: 75, alto_mm: 100 };

beforeEach(() => jest.clearAllMocks());

describe("PaperSizePanel", () => {
  it("marca el tamaño de la plantilla y cambia a otro", async () => {
    render(<PaperSizePanel tipo="picking" template={tpl("picking")} paperSizes={[]} onChange={onChange} />);
    expect(screen.getByRole("button", { name: /10 × 15 cm/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Ticket 80 mm/ })).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(screen.getByRole("button", { name: /Ticket 80 mm/ }));
    expect(apply()(tpl("picking")).size).toBe("t80");
  });

  it("muestra los cuatro tamaños fijos con su bajada", () => {
    render(<PaperSizePanel tipo="picking" template={tpl("picking")} paperSizes={[]} onChange={onChange} />);
    for (const [name, hint] of [
      ["10 × 10 cm", "Térmica cuadrada"],
      ["10 × 15 cm", "Térmica estándar courier"],
      ["Ticket 80 mm", "Impresora de tickets"],
      ["A4", "Impresora normal, varias por hoja"],
    ]) {
      expect(screen.getByRole("button", { name: `${name} ${hint}` })).toBeInTheDocument();
    }
  });

  it("A4 muestra etiquetas por hoja y marca la elegida", async () => {
    render(<PaperSizePanel tipo="picking" template={tpl("picking", { size: "a4", a4_por_hoja: 4 })} paperSizes={[]} onChange={onChange} />);
    expect(screen.getByText("Etiquetas por hoja A4:")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "4" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "1" })).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(screen.getByRole("button", { name: "2" }));
    expect(apply()(tpl("picking", { size: "a4" })).a4_por_hoja).toBe(2);
  });

  it("sin A4 no muestra etiquetas por hoja", () => {
    render(<PaperSizePanel tipo="picking" template={tpl("picking", { size: "10x10" })} paperSizes={[]} onChange={onChange} />);
    expect(screen.queryByText("Etiquetas por hoja A4:")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "2" })).not.toBeInTheDocument();
  });

  it("lista las medidas propias y se pueden elegir; sin lápiz ni «Otra medida» todavía", async () => {
    render(<PaperSizePanel tipo="despacho" template={tpl("despacho")} paperSizes={[ROLLO]} onChange={onChange} />);
    expect(screen.getByText("50 × alto automático · personalizada")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Rollo 5 × 8 cm/ }));
    expect(apply()(tpl("despacho")).size).toBe("u1");
    expect(screen.queryByText("Otra medida")).not.toBeInTheDocument();
    expect(screen.queryByTitle("Editar medida")).not.toBeInTheDocument();
  });

  it("la bajada de una medida con alto usa «ancho × alto mm» y marca la elegida", () => {
    render(<PaperSizePanel tipo="despacho" template={tpl("despacho", { size: "u2" })} paperSizes={[ROLLO, ETIQUETA]} onChange={onChange} />);
    expect(screen.getByText("75 × 100 mm · personalizada")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Etiqueta 7,5 × 10/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Rollo 5 × 8 cm/ })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: /10 × 15 cm/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("las medidas con decimales salen con el formato de F2 (`num`)", () => {
    const decimal: LabelPaperSize = { id: "u3", nombre: "Mini", ancho_mm: 62.5, alto_mm: 40.25 };
    render(<PaperSizePanel tipo="despacho" template={tpl("despacho")} paperSizes={[decimal]} onChange={onChange} />);
    expect(screen.getByText("62.5 × 40.25 mm · personalizada")).toBeInTheDocument();
  });

  it("una plantilla que apunta a una medida borrada marca «10 × 15 cm» y no muestra A4", () => {
    render(<PaperSizePanel tipo="despacho" template={tpl("despacho", { size: "borrada" })} paperSizes={[ROLLO]} onChange={onChange} />);
    expect(screen.getByRole("button", { name: /10 × 15 cm/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Rollo 5 × 8 cm/ })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText("Etiquetas por hoja A4:")).not.toBeInTheDocument();
  });

  it("explica para qué sirve cada etiqueta y qué pasa si el contenido no entra", () => {
    const { rerender } = render(<PaperSizePanel tipo="picking" template={tpl("picking")} paperSizes={[]} onChange={onChange} />);
    expect(screen.getByRole("heading", { name: "Tamaño de papel" })).toBeInTheDocument();
    expect(screen.getByText(/La etiqueta de picking se pega o acompaña al paquete mientras se prepara\./)).toBeInTheDocument();
    expect(screen.getByText(/POWIP imprime una etiqueta de continuación \(2\/2\)\. Nunca corta una etiqueta a la mitad\./)).toBeInTheDocument();
    rerender(<PaperSizePanel tipo="despacho" template={tpl("despacho")} paperSizes={[]} onChange={onChange} />);
    expect(screen.getByText(/La etiqueta de despacho va pegada en el paquete que entregas al courier\./)).toBeInTheDocument();
    expect(screen.queryByText(/se pega o acompaña/)).not.toBeInTheDocument();
  });

  it("avisa que la impresora debe tener el mismo papel", () => {
    render(<PaperSizePanel tipo="picking" template={tpl("picking")} paperSizes={[]} onChange={onChange} />);
    expect(screen.getByText(/Configura en tu impresora el mismo tamaño de papel\. Si la impresora tiene otro, achica o corta la etiqueta\./)).toBeInTheDocument();
  });

  describe("medidas propias (F4)", () => {
    const OLVA: LabelPaperSize = { id: "u1", nombre: "Olva", ancho_mm: 100, alto_mm: 120 };

    it("lápiz y «Otra medida»", async () => {
      const onCreateSize = jest.fn(), onEditSize = jest.fn();
      render(<PaperSizePanel tipo="picking" template={tpl("picking")} paperSizes={[OLVA]} onChange={onChange} onCreateSize={onCreateSize} onEditSize={onEditSize} />);
      await userEvent.click(screen.getByRole("button", { name: "Editar medida Olva" }));
      expect(onEditSize).toHaveBeenCalledWith("u1");
      await userEvent.click(screen.getByRole("button", { name: /Otra medida/ }));
      expect(onCreateSize).toHaveBeenCalled();
      expect(onChange).not.toHaveBeenCalled();
    });

    it("el lápiz es un botón aparte del que elige la medida (no hay botones anidados) y no la elige", async () => {
      const onEditSize = jest.fn();
      render(<PaperSizePanel tipo="picking" template={tpl("picking")} paperSizes={[OLVA]} onChange={onChange} onEditSize={onEditSize} />);
      const pencil = screen.getByRole("button", { name: "Editar medida Olva" });
      const select = screen.getByRole("button", { name: /^Olva 100 × 120 mm · personalizada$/ });
      expect(pencil).toHaveAttribute("type", "button");
      expect(select).not.toContainElement(pencil);
      expect(within(select).queryByRole("button")).not.toBeInTheDocument();
      await userEvent.click(pencil);
      expect(onChange).not.toHaveBeenCalled();
      await userEvent.click(select);
      expect(apply()(tpl("picking")).size).toBe("u1");
      expect(onEditSize).toHaveBeenCalledTimes(1);
    });

    it("«Otra medida» va después de las medidas propias y no elige nada", async () => {
      render(<PaperSizePanel tipo="picking" template={tpl("picking")} paperSizes={[OLVA]} onChange={onChange} onCreateSize={jest.fn()} onEditSize={jest.fn()} />);
      const other = screen.getByRole("button", { name: /Otra medida/ });
      expect(other).toHaveAttribute("type", "button");
      expect(screen.getByText("Ingresa ancho y alto")).toBeInTheDocument();
      expect(other).not.toHaveAttribute("aria-pressed");
      const all = screen.getAllByRole("button").map((b) => b.textContent);
      const olva = all.findIndex((t) => t?.startsWith("Olva"));
      expect(olva).toBeGreaterThan(-1);
      expect(all.findIndex((t) => t?.startsWith("Otra medida"))).toBeGreaterThan(olva);
    });

    it("cada medida propia tiene su lápiz con su nombre", () => {
      render(<PaperSizePanel tipo="despacho" template={tpl("despacho")} paperSizes={[ROLLO, ETIQUETA]} onChange={onChange} onEditSize={jest.fn()} />);
      expect(screen.getByRole("button", { name: "Editar medida Rollo 5 × 8 cm" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Editar medida Etiqueta 7,5 × 10" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Editar medida 10 × 15 cm" })).not.toBeInTheDocument();
    });

    it("cada acción se dibuja solo si se pasa su función", () => {
      const { rerender } = render(<PaperSizePanel tipo="picking" template={tpl("picking")} paperSizes={[OLVA]} onChange={onChange} onCreateSize={jest.fn()} />);
      expect(screen.getByRole("button", { name: /Otra medida/ })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Editar medida Olva" })).not.toBeInTheDocument();
      rerender(<PaperSizePanel tipo="picking" template={tpl("picking")} paperSizes={[OLVA]} onChange={onChange} onEditSize={jest.fn()} />);
      expect(screen.queryByRole("button", { name: /Otra medida/ })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Editar medida Olva" })).toBeInTheDocument();
    });

    it("un fieldset deshabilitado apaga también el lápiz y «Otra medida»", () => {
      render(
        <fieldset disabled>
          <PaperSizePanel tipo="picking" template={tpl("picking")} paperSizes={[OLVA]} onChange={onChange} onCreateSize={jest.fn()} onEditSize={jest.fn()} />
        </fieldset>,
      );
      expect(screen.getByRole("button", { name: "Editar medida Olva" })).toBeDisabled();
      expect(screen.getByRole("button", { name: /Otra medida/ })).toBeDisabled();
    });
  });
});

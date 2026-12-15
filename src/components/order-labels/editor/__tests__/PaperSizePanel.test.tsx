/**
 * FEAT-40 F3 — panel «Tamaño de papel» del editor: los 4 tamaños fijos, las medidas propias (solo elegir),
 * etiquetas por hoja en A4 y el aviso de la impresora. El seleccionado sale de `effectiveSize` (ruling m4).
 */
import { render, screen } from "@testing-library/react";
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
});

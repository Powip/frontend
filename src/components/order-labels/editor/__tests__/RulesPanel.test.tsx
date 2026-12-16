/**
 * FEAT-40 F3 — panel «Reglas de visualización» del editor: ocultar líneas en S/ 0.00, ocultar campos vacíos y
 * orden de la ubicación. Cada cambio pide una edición de la plantilla con `onChange`.
 */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { withConfig } from "@/lib/order-labels/__tests__/fixtures";
import type { LabelTemplate } from "@/lib/order-labels/types";
import { RulesPanel } from "../RulesPanel";
import { labelTemplateFixture } from "./fixtures";

const onChange = jest.fn();

/** Última edición pasada a `onChange`, aplicada sobre `base`. */
const apply = (base: LabelTemplate): LabelTemplate => {
  const edit = onChange.mock.calls.at(-1)?.[0] as ((t: LabelTemplate) => LabelTemplate) | undefined;
  if (!edit) throw new Error("onChange no recibió ninguna edición");
  return edit(base);
};

const withOpts = (patch: Partial<LabelTemplate["config"]["opts"]>): LabelTemplate => {
  const t = labelTemplateFixture("despacho");
  return withConfig(t, { opts: { ...t.config.opts, ...patch } });
};

beforeEach(() => jest.clearAllMocks());

describe("RulesPanel", () => {
  it("reglas", async () => {
    const t = labelTemplateFixture("picking");
    render(<RulesPanel template={t} onChange={onChange} />);

    const hideEmpty = screen.getByRole("switch", { name: "Ocultar campos vacíos" });
    expect(hideEmpty).toBeChecked();
    await userEvent.click(hideEmpty);
    expect(apply(t).config.opts.hideEmpty).toBe(false);

    const loc = screen.getByRole("combobox", { name: "Orden de la ubicación" });
    expect(loc).toHaveValue("dpd");
    await userEvent.selectOptions(loc, "dpr");
    expect(apply(t).config.opts.loc).toBe("dpr");
    // Cada edición toca solo su opción.
    expect(apply(t).config.opts).toEqual({ hideZero: true, hideEmpty: true, loc: "dpr" });
  });

  it("textos del mockup", () => {
    render(<RulesPanel template={labelTemplateFixture("picking")} onChange={onChange} />);
    expect(screen.getByText("Reglas de visualización")).toBeInTheDocument();
    expect(screen.getByText("Evitan datos vacíos o confusos en la etiqueta.")).toBeInTheDocument();
    expect(
      screen.getByRole("switch", {
        name: "Ocultar líneas en S/ 0.00",
        description: "Ej. no imprimir “IGV S/ 0.00” ni “Envío S/ 0.00”. El Total y el Por cobrar siempre se muestran.",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("switch", {
        name: "Ocultar campos vacíos",
        description: "Ej. si el producto no tiene SKU o el pedido aún no tiene guía, no se imprime la línea.",
      }),
    ).toBeInTheDocument();
    const loc = screen.getByRole("combobox", { name: "Orden de la ubicación", description: "Cómo se escribe el destino" });
    expect(Array.from((loc as HTMLSelectElement).options).map((o) => [o.value, o.text])).toEqual([
      ["dpd", "Distrito · Provincia · Departamento"],
      ["dpr", "Departamento · Provincia · Distrito"],
    ]);
  });

  it("muestra lo guardado y prende «Ocultar líneas en S/ 0.00»", async () => {
    const t = withOpts({ hideZero: false, hideEmpty: false, loc: "dpr" });
    render(<RulesPanel template={t} onChange={onChange} />);
    const hideZero = screen.getByRole("switch", { name: "Ocultar líneas en S/ 0.00" });
    expect(hideZero).not.toBeChecked();
    expect(screen.getByRole("switch", { name: "Ocultar campos vacíos" })).not.toBeChecked();
    expect(screen.getByRole("combobox", { name: "Orden de la ubicación" })).toHaveValue("dpr");

    await userEvent.click(hideZero);
    expect(apply(t).config.opts).toEqual({ hideZero: true, hideEmpty: false, loc: "dpr" });
  });

  it("el select vuelve a «Distrito · Provincia · Departamento»", async () => {
    const t = withOpts({ loc: "dpr" });
    render(<RulesPanel template={t} onChange={onChange} />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Orden de la ubicación" }), "dpd");
    expect(apply(t).config.opts.loc).toBe("dpd");
  });

  it("interruptores con type=button (no envían el formulario de la pantalla)", () => {
    render(<RulesPanel template={labelTemplateFixture("picking")} onChange={onChange} />);
    for (const sw of screen.getAllByRole("switch")) expect(sw).toHaveAttribute("type", "button");
  });
});

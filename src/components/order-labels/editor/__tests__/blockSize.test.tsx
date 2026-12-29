import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { LabelTemplate } from "@/lib/order-labels/types";
import { BlocksPanel } from "../BlocksPanel";
import { toTemplateInput } from "../editorState";
import { setBlockSize } from "../templateEdits";
import { labelTemplateFixture } from "./fixtures";

const sizeOf = (t: LabelTemplate, id: string) => t.config.blocks.find((b) => b.id === id)?.size;

describe("setBlockSize", () => {
  const t = labelTemplateFixture("despacho");
  it("pone l/xl y vuelve a Normal quitando la clave", () => {
    const l = setBlockSize(t, "ident", "l");
    expect(sizeOf(l, "ident")).toBe("l");
    expect(sizeOf(setBlockSize(l, "ident", "xl"), "ident")).toBe("xl");
    const back = setBlockSize(l, "ident", null);
    expect("size" in (back.config.blocks.find((b) => b.id === "ident") ?? {})).toBe(false);
    expect(back.config).toEqual(t.config);
  });
  it("sin cambio o bloque desconocido: misma referencia", () => {
    expect(setBlockSize(t, "ident", null)).toBe(t);
    expect(setBlockSize(t, "nope", "l")).toBe(t);
  });
});

describe("toTemplateInput con size", () => {
  const t = labelTemplateFixture("despacho");
  it("Normal no manda la clave (un ms-courier viejo no rechaza nada)", () => {
    const json = JSON.stringify(toTemplateInput(t));
    expect(json).not.toContain('"size":"l"');
    expect(toTemplateInput(t).config.blocks.every((b) => !("size" in b))).toBe(true);
  });
  it("Grande/Muy grande viajan solo en su bloque; valores raros no viajan", () => {
    const input = toTemplateInput(setBlockSize(setBlockSize(t, "ident", "xl"), "dest", "l"));
    expect(input.config.blocks.find((b) => b.id === "ident")?.size).toBe("xl");
    expect(input.config.blocks.find((b) => b.id === "dest")?.size).toBe("l");
    expect(input.config.blocks.filter((b) => "size" in b)).toHaveLength(2);
    const weird = { ...t, config: { ...t.config, blocks: t.config.blocks.map((b) => ({ ...b, size: "zzz" as never })) } };
    expect(toTemplateInput(weird).config.blocks.some((b) => "size" in b)).toBe(false);
  });
  it("ida y vuelta: lo guardado vuelve igual al leerlo", () => {
    const saved = toTemplateInput(setBlockSize(t, "ident", "l"));
    const reloaded: LabelTemplate = { ...t, config: saved.config };
    expect(toTemplateInput(reloaded)).toEqual(saved);
  });
});

describe("BlocksPanel: Tamaño del texto", () => {
  it("cada bloque encendido trae Normal / Grande / Muy grande y elige uno", async () => {
    const onChange = jest.fn();
    const t = labelTemplateFixture("despacho");
    render(<BlocksPanel tipo="despacho" template={t} onChange={onChange} />);
    const group = screen.getAllByRole("radiogroup", { name: /Tamaño del texto de/ })[0];
    const radios = within(group).getAllByRole("radio");
    expect(radios.map((r) => r.textContent)).toEqual(["Normal", "Grande", "Muy grande"]);
    expect(radios[0]).toHaveAttribute("aria-checked", "true");
    await userEvent.click(radios[1]);
    const edit = onChange.mock.calls.at(-1)?.[0] as (x: LabelTemplate) => LabelTemplate;
    expect(edit(t).config.blocks.filter((b) => b.size === "l")).toHaveLength(1);
  });
  it("muestra marcado lo guardado", () => {
    const t = setBlockSize(labelTemplateFixture("despacho"), "ident", "xl");
    render(<BlocksPanel tipo="despacho" template={t} onChange={jest.fn()} />);
    expect(screen.getByRole("radiogroup", { name: /Tamaño del texto de Identificación/i }) ?? null).toBeTruthy();
    expect(screen.getAllByRole("radio", { checked: true, name: "Muy grande" })).toHaveLength(1);
  });
});

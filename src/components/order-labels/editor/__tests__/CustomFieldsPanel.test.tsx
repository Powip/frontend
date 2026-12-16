/**
 * FEAT-40 F4 T4 — panel «Campos propios» del editor (mockup `custRow` / `addCust`): agregar hasta 10, pestañas de
 * tipo, texto con «Insertar dato del pedido» en la posición del cursor (y el cursor vuelve al campo), imagen (subir,
 * tamaño, el input se limpia: m7), dato del pedido con título y ejemplo, estilo / alineación / condición y eliminar.
 * Ruling R2: mocks limpios en cada test.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { toast } from "sonner";
import { DATA_FIELD_KEYS, DATA_FIELD_NAMES, dataFieldValue } from "@/lib/order-labels/dataFields";
import { customFieldsHtml } from "@/lib/order-labels/custom";
import { setBlock, withConfig } from "@/lib/order-labels/__tests__/fixtures";
import { enrichLabelOrder, type LabelCompanyContext, type LabelRenderOrder } from "@/lib/order-labels/enrich";
import type { CustomField, LabelTemplate, LabelTipo } from "@/lib/order-labels/types";
import { CUSTOM_TEXT_MAX, newCustomField } from "../advancedEdits";
import { CustomFieldsPanel } from "../CustomFieldsPanel";
import { fictitiousSampleOrder } from "../sampleOrder";
import { fragileSampleFile } from "../sampleImage";
import { labelTemplateFixture } from "./fixtures";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("../sampleImage", () => ({ ...jest.requireActual("../sampleImage"), fragileSampleFile: jest.fn() }));

const tpl = (tipo: LabelTipo): LabelTemplate => labelTemplateFixture(tipo);
const withCustom = (...c: CustomField[]) => { const t = tpl("despacho"); return { ...t, config: { ...t.config, custom: c } }; };

const company: LabelCompanyContext = { name: "Corporacion Aranni SAC", stores: [{ id: "s1", name: "KUNCA" }] };
const sampleOrder: LabelRenderOrder = enrichLabelOrder(fictitiousSampleOrder("s1"), company, "");
const COBRAR = dataFieldValue("cobrar", sampleOrder);   // «S/ 169.00» con el formato de F2

const TEXT_PLACEHOLDER = "Ej. FRÁGIL · Revisa tu producto antes de pagar";

/** La última edición pasada a `onChange`, aplicada sobre `base`. */
const applyLast = (onChange: jest.Mock, base: LabelTemplate): LabelTemplate => {
  const edit = onChange.mock.calls.at(-1)?.[0] as ((t: LabelTemplate) => LabelTemplate) | undefined;
  if (!edit) throw new Error("onChange no recibió ninguna edición");
  return edit(base);
};

/** El panel con la plantilla en estado: cada edición se aplica, como en la pantalla. */
function Harness({ initial, sample = null }: { initial: LabelTemplate; sample?: LabelRenderOrder | null }) {
  const [template, setTemplate] = useState(initial);
  return <CustomFieldsPanel template={template} onChange={(edit) => setTemplate(edit)} sampleOrder={sample} onPickImage={jest.fn()} />;
}

const card = (n: number) => screen.getByRole("group", { name: `Campo propio ${n}` });

beforeEach(() => jest.clearAllMocks());

describe("CustomFieldsPanel", () => {
  it("vacío, agregar y límite de 10", async () => {
    const onChange = jest.fn();
    const { rerender } = render(<CustomFieldsPanel template={tpl("picking")} onChange={onChange} sampleOrder={null} onPickImage={jest.fn()} />);
    expect(screen.getByText("Aún no agregas campos propios.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Agregar dato del pedido" }));
    expect(onChange.mock.calls[0][0](tpl("picking")).config.custom[0]).toEqual({ type: "data", field: "cobrar", style: "box", align: "center", cond: "all" });
    rerender(<CustomFieldsPanel template={withCustom(...Array.from({ length: 10 }, () => newCustomField("text")))} onChange={onChange} sampleOrder={null} onPickImage={jest.fn()} />);
    expect(screen.getByRole("button", { name: "Agregar texto" })).toBeDisabled();
    expect(screen.getByText("Máximo 10 campos propios.")).toBeInTheDocument();
  });

  it("título, ayuda, botones de agregar y un campo de cada tipo", async () => {
    const onChange = jest.fn();
    render(<CustomFieldsPanel template={tpl("picking")} onChange={onChange} sampleOrder={null} onPickImage={jest.fn()} />);
    expect(screen.getByRole("heading", { name: "Campos propios" })).toBeInTheDocument();
    expect(screen.getByText(/Agrega información que POWIP no trae por defecto/)).toBeInTheDocument();
    expect(screen.queryByText("Máximo 10 campos propios.")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Agregar texto" }));
    expect(applyLast(onChange, tpl("picking")).config.custom).toEqual([newCustomField("text")]);
    await userEvent.click(screen.getByRole("button", { name: "Agregar imagen" }));
    expect(applyLast(onChange, tpl("picking")).config.custom).toEqual([newCustomField("img")]);
    // Se agrega al final de los que ya hay.
    const one = withCustom(newCustomField("text"));
    await userEvent.click(screen.getByRole("button", { name: "Agregar dato del pedido" }));
    expect(applyLast(onChange, one).config.custom).toEqual([newCustomField("text"), newCustomField("data")]);
  });

  it("pestañas de tipo: la elegida está marcada y cambiar de tipo conserva lo escrito", async () => {
    const onChange = jest.fn();
    const base = withCustom({ ...newCustomField("text"), text: "FRÁGIL" });
    render(<CustomFieldsPanel template={base} onChange={onChange} sampleOrder={null} onPickImage={jest.fn()} />);
    const tabs = within(card(1)).getByRole("group", { name: "Tipo de campo" });
    expect(within(tabs).getByRole("button", { name: "Texto" })).toHaveAttribute("aria-pressed", "true");
    expect(within(tabs).getByRole("button", { name: "Imagen" })).toHaveAttribute("aria-pressed", "false");
    expect(within(tabs).getByRole("button", { name: "Dato del pedido" })).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(within(tabs).getByRole("button", { name: "Imagen" }));
    expect(applyLast(onChange, base).config.custom[0]).toEqual({ ...newCustomField("text"), text: "FRÁGIL", type: "img", img_size: "m" });
    await userEvent.click(within(tabs).getByRole("button", { name: "Dato del pedido" }));
    expect(applyLast(onChange, base).config.custom[0]).toEqual({ ...newCustomField("text"), text: "FRÁGIL", type: "data", field: "cobrar" });
  });

  describe("texto", () => {
    it("escribir guarda el texto; tope de 120 caracteres", () => {
      const onChange = jest.fn();
      const base = withCustom(newCustomField("text"));
      render(<CustomFieldsPanel template={base} onChange={onChange} sampleOrder={null} onPickImage={jest.fn()} />);
      expect(screen.getByText("Texto que se imprime")).toBeInTheDocument();
      const input = screen.getByLabelText("Texto que se imprime");
      expect(input).toHaveAttribute("placeholder", TEXT_PLACEHOLDER);
      expect(input).toHaveAttribute("maxLength", String(CUSTOM_TEXT_MAX));
      fireEvent.change(input, { target: { value: "FRÁGIL" } });
      expect(applyLast(onChange, base).config.custom[0].text).toBe("FRÁGIL");
      expect(screen.getByText("Ej. “Cobrar {cobrar} con {metodo}” se completa con los datos de cada pedido.")).toBeInTheDocument();
    });

    it("el selector de datos tiene la opción vacía y todos los datos del pedido, en orden", () => {
      render(<CustomFieldsPanel template={withCustom(newCustomField("text"))} onChange={jest.fn()} sampleOrder={null} onPickImage={jest.fn()} />);
      const select = screen.getByRole("combobox", { name: "Insertar dato del pedido" });
      const options = within(select).getAllByRole("option");
      expect(options[0]).toHaveTextContent("+ Insertar dato del pedido…");
      expect(options[0]).toHaveValue("");
      expect(options.slice(1).map((o) => (o as HTMLOptionElement).value)).toEqual([...DATA_FIELD_KEYS]);
      expect(options.slice(1).map((o) => o.textContent)).toEqual(DATA_FIELD_KEYS.map((k) => DATA_FIELD_NAMES[k]));
      expect(select).toHaveValue("");
    });

    it("insertar dato en la posición del cursor", async () => {
      const onChange = jest.fn();
      render(<CustomFieldsPanel template={withCustom({ ...newCustomField("text"), text: "Cobrar  con Yape" })} onChange={onChange} sampleOrder={null} onPickImage={jest.fn()} />);
      const input = screen.getByPlaceholderText("Ej. FRÁGIL · Revisa tu producto antes de pagar") as HTMLInputElement;
      input.setSelectionRange(7, 7);
      await userEvent.selectOptions(screen.getByRole("combobox", { name: "Insertar dato del pedido" }), "cobrar");
      expect(onChange.mock.calls.at(-1)[0](withCustom(newCustomField("text"))).config.custom[0].text).toBe("Cobrar {cobrar} con Yape");
      // El selector vuelve a la opción vacía.
      expect(screen.getByRole("combobox", { name: "Insertar dato del pedido" })).toHaveValue("");
    });

    it("después de insertar, el foco y el cursor vuelven al texto, justo después del dato", async () => {
      render(<Harness initial={withCustom({ ...newCustomField("text"), text: "Cobrar  con Yape" })} />);
      const input = screen.getByLabelText("Texto que se imprime") as HTMLInputElement;
      input.setSelectionRange(7, 7);
      await userEvent.selectOptions(screen.getByRole("combobox", { name: "Insertar dato del pedido" }), "cobrar");
      expect(input).toHaveValue("Cobrar {cobrar} con Yape");
      expect(input).toHaveFocus();
      expect(input.selectionStart).toBe(15);
      expect(input.selectionEnd).toBe(15);
      expect(screen.getByRole("combobox", { name: "Insertar dato del pedido" })).toHaveValue("");

      // Un render posterior (otra edición) no le vuelve a quitar el foco a quien lo tenga.
      const add = screen.getByRole("button", { name: "Agregar imagen" });
      await userEvent.click(add);
      expect(screen.getAllByRole("group", { name: /^Campo propio / })).toHaveLength(2);
      expect(add).toHaveFocus();
    });

    it("con texto seleccionado, el dato lo reemplaza", async () => {
      const onChange = jest.fn();
      const base = withCustom({ ...newCustomField("text"), text: "Cobrar  con Yape" });
      render(<CustomFieldsPanel template={base} onChange={onChange} sampleOrder={null} onPickImage={jest.fn()} />);
      (screen.getByLabelText("Texto que se imprime") as HTMLInputElement).setSelectionRange(12, 16);
      await userEvent.selectOptions(screen.getByRole("combobox", { name: "Insertar dato del pedido" }), "metodo");
      expect(applyLast(onChange, base).config.custom[0].text).toBe("Cobrar  con {metodo}");
    });

    it("sin tocar el campo, el dato va al final", async () => {
      const onChange = jest.fn();
      const base = withCustom({ ...newCustomField("text"), text: "Cobrar" });
      render(<CustomFieldsPanel template={base} onChange={onChange} sampleOrder={null} onPickImage={jest.fn()} />);
      await userEvent.selectOptions(screen.getByRole("combobox", { name: "Insertar dato del pedido" }), "cobrar");
      expect(applyLast(onChange, base).config.custom[0].text).toBe("Cobrar{cobrar}");
    });

    it("si el texto pasaría de 120 caracteres, avisa y no cambia nada", async () => {
      const onChange = jest.fn();
      render(<CustomFieldsPanel template={withCustom({ ...newCustomField("text"), text: "x".repeat(115) })} onChange={onChange} sampleOrder={null} onPickImage={jest.fn()} />);
      await userEvent.selectOptions(screen.getByRole("combobox", { name: "Insertar dato del pedido" }), "cobrar");
      expect(toast.error).toHaveBeenCalledWith("El texto puede tener hasta 120 caracteres.");
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByRole("combobox", { name: "Insertar dato del pedido" })).toHaveValue("");
    });

    it("cada tarjeta inserta en su propio texto", async () => {
      const onChange = jest.fn();
      const base = withCustom({ ...newCustomField("text"), text: "A" }, { ...newCustomField("text"), text: "B" });
      render(<CustomFieldsPanel template={base} onChange={onChange} sampleOrder={null} onPickImage={jest.fn()} />);
      await userEvent.selectOptions(within(card(2)).getByRole("combobox", { name: "Insertar dato del pedido" }), "numero");
      expect(applyLast(onChange, base).config.custom.map((f) => f.text)).toEqual(["A", "B{numero}"]);
    });
  });

  it("imagen: sube y elige tamaño", async () => {
    const onChange = jest.fn();
    const onPickImage = jest.fn();
    const base = withCustom(newCustomField("text"), newCustomField("img"));
    const { rerender } = render(<CustomFieldsPanel template={base} onChange={onChange} sampleOrder={null} onPickImage={onPickImage} />);
    const img = card(2);
    expect(within(img).getByText("Sin imagen")).toBeInTheDocument();
    expect(within(img).queryByRole("img")).not.toBeInTheDocument();
    expect(within(img).getByText("Ej. sello “Frágil”, logo del courier, QR de Yape del negocio. Se imprime en blanco y negro. PNG o JPG.")).toBeInTheDocument();
    const input = within(img).getByLabelText("Subir imagen") as HTMLInputElement;
    expect(input).toHaveAttribute("type", "file");
    expect(input).toHaveAttribute("accept", "image/png,image/jpeg");

    const file = new File(["x"], "fragil.png", { type: "image/png" });
    await userEvent.upload(input, file);
    expect(onPickImage).toHaveBeenCalledWith(1, file);
    // m7: se limpia, así elegir el mismo archivo otra vez vuelve a avisar.
    expect(input.value).toBe("");
    await userEvent.upload(input, file);
    expect(onPickImage).toHaveBeenCalledTimes(2);

    const size = within(img).getByRole("combobox", { name: "Tamaño de la imagen" });
    expect(size).toHaveValue("m");
    expect(within(size).getAllByRole("option").map((o) => [(o as HTMLOptionElement).value, o.textContent])).toEqual([
      ["s", "Pequeña"], ["m", "Mediana"], ["l", "Grande"],
    ]);
    await userEvent.selectOptions(size, "l");
    expect(applyLast(onChange, base).config.custom[1].img_size).toBe("l");

    const withImage = withCustom(newCustomField("text"), { ...newCustomField("img"), img_url: "data:image/png;base64,AA" });
    rerender(<CustomFieldsPanel template={withImage} onChange={onChange} sampleOrder={null} onPickImage={onPickImage} />);
    expect(within(card(2)).getByRole("img")).toHaveAttribute("src", "data:image/png;base64,AA");
    expect(within(card(2)).getByLabelText("Cambiar imagen")).toBeInTheDocument();
    expect(within(card(2)).queryByText("Sin imagen")).not.toBeInTheDocument();
  });

  describe("«Usar ejemplo “Frágil”» (mockup L733)", () => {
    const SAMPLE = "Usar ejemplo “Frágil”";

    it("solo en un campo de imagen sin imagen; deja el ejemplo en ese campo por el mismo camino que un archivo elegido", async () => {
      const sample = new File(["png"], "fragil.png", { type: "image/png" });
      jest.mocked(fragileSampleFile).mockResolvedValue(sample);
      const onPickImage = jest.fn();
      const base = withCustom(newCustomField("text"), newCustomField("img"), newCustomField("data"));
      const { rerender } = render(<CustomFieldsPanel template={base} onChange={jest.fn()} sampleOrder={null} onPickImage={onPickImage} />);
      expect(within(card(1)).queryByRole("button", { name: SAMPLE })).not.toBeInTheDocument();
      expect(within(card(3)).queryByRole("button", { name: SAMPLE })).not.toBeInTheDocument();

      const button = within(card(2)).getByRole("button", { name: SAMPLE });
      expect(button).toHaveAttribute("type", "button");
      await userEvent.click(button);
      expect(fragileSampleFile).toHaveBeenCalledTimes(1);
      expect(onPickImage).toHaveBeenCalledTimes(1);
      const [index, file] = onPickImage.mock.calls[0];
      expect(index).toBe(1);
      await expect(file).resolves.toBe(sample);

      // Con una imagen ya puesta, el botón no está (como el mockup: `c.img ? '' : …`).
      const withImage = withCustom(newCustomField("text"), { ...newCustomField("img"), img_url: "data:image/png;base64,AA" });
      rerender(<CustomFieldsPanel template={withImage} onChange={jest.fn()} sampleOrder={null} onPickImage={onPickImage} />);
      expect(within(card(2)).queryByRole("button", { name: SAMPLE })).not.toBeInTheDocument();
    });

    it("va entre «Subir imagen» y el tamaño, como el mockup", () => {
      render(<CustomFieldsPanel template={withCustom(newCustomField("img"))} onChange={jest.fn()} sampleOrder={null} onPickImage={jest.fn()} />);
      const row = screen.getByRole("group", { name: "Imagen" });
      const order = Array.from(row.querySelectorAll("label, button, select")).map((el) =>
        el.tagName === "SELECT" ? el.getAttribute("aria-label") : el.textContent?.trim(),
      );
      expect(order).toEqual(["Subir imagen", SAMPLE, "Tamaño de la imagen"]);
    });

    it("con el panel deshabilitado por el fieldset, tampoco se puede usar", () => {
      render(
        <fieldset disabled>
          <CustomFieldsPanel template={withCustom(newCustomField("img"))} onChange={jest.fn()} sampleOrder={null} onPickImage={jest.fn()} />
        </fieldset>,
      );
      expect(screen.getByRole("button", { name: SAMPLE })).toBeDisabled();
    });
  });

  it("imagen con una URL que la etiqueta no acepta: no se muestra", () => {
    render(<CustomFieldsPanel template={withCustom({ ...newCustomField("img"), img_url: "javascript:alert(1)" })} onChange={jest.fn()} sampleOrder={null} onPickImage={jest.fn()} />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText("Sin imagen")).toBeInTheDocument();
    expect(screen.getByLabelText("Subir imagen")).toBeInTheDocument();
  });

  it("dato del pedido: título por defecto, sin título y ejemplo", () => {
    render(<CustomFieldsPanel template={withCustom({ ...newCustomField("data"), label: "Cobrar" })} onChange={jest.fn()} sampleOrder={sampleOrder} onPickImage={jest.fn()} />);
    expect(screen.getByText(/Se imprime como “Cobrar: S\/ 169\.00” en el pedido de ejemplo\./)).toBeInTheDocument();
  });

  it("dato del pedido: sin título propio usa el nombre del dato; vacío = sin título; sin pedido, «—»", () => {
    const { rerender } = render(<CustomFieldsPanel template={withCustom(newCustomField("data"))} onChange={jest.fn()} sampleOrder={sampleOrder} onPickImage={jest.fn()} />);
    expect(screen.getByLabelText("Título (opcional)")).toHaveValue("Monto por cobrar");
    expect(screen.getByText(`Se imprime como “Monto por cobrar: ${COBRAR}” en el pedido de ejemplo.`)).toBeInTheDocument();

    rerender(<CustomFieldsPanel template={withCustom({ ...newCustomField("data"), label: "" })} onChange={jest.fn()} sampleOrder={sampleOrder} onPickImage={jest.fn()} />);
    expect(screen.getByLabelText("Título (opcional)")).toHaveValue("");
    expect(screen.getByLabelText("Título (opcional)")).toHaveAttribute("placeholder", "Sin título");
    expect(screen.getByText(`Se imprime como “${COBRAR}” en el pedido de ejemplo.`)).toBeInTheDocument();

    rerender(<CustomFieldsPanel template={withCustom({ ...newCustomField("data"), field: "nota", label: "Nota" })} onChange={jest.fn()} sampleOrder={null} onPickImage={jest.fn()} />);
    expect(screen.getByText("Se imprime como “Nota: —” en el pedido de ejemplo.")).toBeInTheDocument();
  });

  it("dato del pedido: elegir el dato y escribir el título", () => {
    const onChange = jest.fn();
    const base = withCustom(newCustomField("data"));
    render(<CustomFieldsPanel template={base} onChange={onChange} sampleOrder={sampleOrder} onPickImage={jest.fn()} />);
    const field = screen.getByRole("combobox", { name: "Dato del pedido" });
    expect(field).toHaveValue("cobrar");
    expect(within(field).getAllByRole("option")).toHaveLength(DATA_FIELD_KEYS.length);
    fireEvent.change(field, { target: { value: "cliente" } });
    expect(applyLast(onChange, base).config.custom[0].field).toBe("cliente");

    const title = screen.getByLabelText("Título (opcional)");
    expect(title).toHaveAttribute("maxLength", String(CUSTOM_TEXT_MAX));
    fireEvent.change(title, { target: { value: "Por cobrar" } });
    expect(applyLast(onChange, base).config.custom[0].label).toBe("Por cobrar");
    fireEvent.change(title, { target: { value: "" } });
    expect(applyLast(onChange, base).config.custom[0].label).toBe("");
  });

  it("estilo no aparece en imagen; mostrar en «Solo pagados»", async () => {
    const onChange = jest.fn();
    const base = withCustom(newCustomField("text"), newCustomField("img"));
    render(<CustomFieldsPanel template={base} onChange={onChange} sampleOrder={null} onPickImage={jest.fn()} />);
    expect(within(card(1)).getByRole("combobox", { name: "Estilo" })).toHaveValue("box");
    expect(within(card(2)).queryByRole("combobox", { name: "Estilo" })).not.toBeInTheDocument();
    expect(within(card(2)).getByRole("combobox", { name: "Alineación" })).toHaveValue("center");

    const cond = within(card(2)).getByRole("combobox", { name: "Mostrar en" });
    expect(within(cond).getAllByRole("option").map((o) => [(o as HTMLOptionElement).value, o.textContent])).toEqual([
      ["all", "Todos los pedidos"], ["cod", "Solo con monto por cobrar"], ["paid", "Solo pagados"],
    ]);
    await userEvent.selectOptions(cond, "paid");
    expect(applyLast(onChange, base).config.custom[1].cond).toBe("paid");
  });

  it("estilo y alineación", async () => {
    const onChange = jest.fn();
    const base = withCustom({ ...newCustomField("data"), style: "" });
    render(<CustomFieldsPanel template={base} onChange={onChange} sampleOrder={null} onPickImage={jest.fn()} />);
    const style = screen.getByRole("combobox", { name: "Estilo" });
    expect(within(style).getAllByRole("option").map((o) => [(o as HTMLOptionElement).value, o.textContent])).toEqual([
      ["", "Texto normal"], ["box", "En recuadro"], ["dest", "Destacado (negro)"],
    ]);
    await userEvent.selectOptions(style, "dest");
    expect(applyLast(onChange, base).config.custom[0].style).toBe("dest");
    await userEvent.selectOptions(style, "");
    expect(applyLast(onChange, base).config.custom[0].style).toBe("");

    const align = screen.getByRole("combobox", { name: "Alineación" });
    expect(within(align).getAllByRole("option").map((o) => [(o as HTMLOptionElement).value, o.textContent])).toEqual([
      ["center", "Centrado"], ["left", "A la izquierda"],
    ]);
    await userEvent.selectOptions(align, "left");
    expect(applyLast(onChange, base).config.custom[0].align).toBe("left");
  });

  describe("«Alineación» solo tiene efecto con el estilo «Texto normal» (el recuadro y el destacado van centrados)", () => {
    const CENTERED = "El recuadro y el destacado van centrados.";

    it.each(["box", "dest"] as const)("texto con estilo %s: «Alineación» deshabilitada, con la ayuda, sin tocar lo guardado", (style) => {
      render(<CustomFieldsPanel template={withCustom({ ...newCustomField("text"), style, align: "left" })} onChange={jest.fn()} sampleOrder={null} onPickImage={jest.fn()} />);
      const align = within(card(1)).getByRole("combobox", { name: "Alineación" });
      expect(align).toBeDisabled();
      // Lo que se imprime es centrado; el guardado («a la izquierda») vuelve a valer si se pasa a «Texto normal».
      expect(align).toHaveValue("center");
      const help = within(card(1)).getByText(CENTERED);
      expect(align).toHaveAttribute("aria-describedby", help.id);
    });

    it("dato del pedido con estilo «Destacado»: también deshabilitada", () => {
      render(<CustomFieldsPanel template={withCustom({ ...newCustomField("data"), style: "dest" })} onChange={jest.fn()} sampleOrder={null} onPickImage={jest.fn()} />);
      expect(screen.getByRole("combobox", { name: "Alineación" })).toBeDisabled();
      expect(screen.getByText(CENTERED)).toBeInTheDocument();
    });

    it("con «Texto normal» se puede elegir y no hay ayuda; lo guardado a la izquierda se muestra a la izquierda", () => {
      render(<CustomFieldsPanel template={withCustom({ ...newCustomField("text"), style: "", align: "left" })} onChange={jest.fn()} sampleOrder={null} onPickImage={jest.fn()} />);
      const align = screen.getByRole("combobox", { name: "Alineación" });
      expect(align).toBeEnabled();
      expect(align).toHaveValue("left");
      expect(align).not.toHaveAttribute("aria-describedby");
      expect(screen.queryByText(CENTERED)).not.toBeInTheDocument();
    });

    it("la imagen siempre respeta la alineación (aunque traiga un estilo suelto)", () => {
      render(<CustomFieldsPanel template={withCustom({ ...newCustomField("img"), style: "box", align: "left" })} onChange={jest.fn()} sampleOrder={null} onPickImage={jest.fn()} />);
      const align = screen.getByRole("combobox", { name: "Alineación" });
      expect(align).toBeEnabled();
      expect(align).toHaveValue("left");
      expect(screen.queryByText(CENTERED)).not.toBeInTheDocument();
    });

    it("al cambiar el estilo, se habilita o se deshabilita en el momento", async () => {
      render(<Harness initial={withCustom({ ...newCustomField("text"), style: "box", align: "left" })} />);
      expect(screen.getByRole("combobox", { name: "Alineación" })).toBeDisabled();
      await userEvent.selectOptions(screen.getByRole("combobox", { name: "Estilo" }), "");
      expect(screen.getByRole("combobox", { name: "Alineación" })).toBeEnabled();
      expect(screen.getByRole("combobox", { name: "Alineación" })).toHaveValue("left");
      await userEvent.selectOptions(screen.getByRole("combobox", { name: "Estilo" }), "dest");
      expect(screen.getByRole("combobox", { name: "Alineación" })).toBeDisabled();
    });
  });

  describe("«Dato del pedido»: la ayuda dice lo que imprime el renderer con el pedido de ejemplo", () => {
    const COND_HELP = "No se imprime en el pedido de ejemplo (no cumple «Mostrar en»).";
    const EMPTY_HELP = "No se imprime en el pedido de ejemplo: el dato está vacío.";
    const noCobrar: LabelRenderOrder = { ...sampleOrder, montos: { ...sampleOrder.montos, por_cobrar: 0 } };
    const noAdelanto: LabelRenderOrder = { ...sampleOrder, montos: { ...sampleOrder.montos, adelanto: 0 } };
    const dataTemplate = (patch: Partial<CustomField>, hideEmpty: boolean): LabelTemplate => {
      const t = withCustom({ ...newCustomField("data"), ...patch });
      return withConfig(t, { opts: { ...t.config.opts, hideEmpty } });
    };

    it("«Solo con monto por cobrar» sin nada por cobrar: no se imprime (no cumple «Mostrar en»)", () => {
      render(<CustomFieldsPanel template={dataTemplate({ cond: "cod" }, true)} onChange={jest.fn()} sampleOrder={noCobrar} onPickImage={jest.fn()} />);
      expect(screen.getByText(COND_HELP)).toBeInTheDocument();
      expect(screen.queryByText(/Se imprime como/)).not.toBeInTheDocument();
    });

    it("«Solo pagados» con algo por cobrar: no se imprime; con todo pagado, sí", () => {
      const { rerender } = render(<CustomFieldsPanel template={dataTemplate({ cond: "paid" }, true)} onChange={jest.fn()} sampleOrder={sampleOrder} onPickImage={jest.fn()} />);
      expect(screen.getByText(COND_HELP)).toBeInTheDocument();
      rerender(<CustomFieldsPanel template={dataTemplate({ cond: "paid" }, true)} onChange={jest.fn()} sampleOrder={noCobrar} onPickImage={jest.fn()} />);
      expect(screen.queryByText(COND_HELP)).not.toBeInTheDocument();
      expect(screen.getByText(`Se imprime como “Monto por cobrar: S/ 0.00” en el pedido de ejemplo.`)).toBeInTheDocument();
    });

    it("dato vacío con «ocultar vacíos»: no se imprime porque el dato está vacío; sin «ocultar vacíos» sale «—»", () => {
      const { rerender } = render(<CustomFieldsPanel template={dataTemplate({ field: "adelanto", label: "Adelanto" }, true)} onChange={jest.fn()} sampleOrder={noAdelanto} onPickImage={jest.fn()} />);
      expect(screen.getByText(EMPTY_HELP)).toBeInTheDocument();
      rerender(<CustomFieldsPanel template={dataTemplate({ field: "adelanto", label: "Adelanto" }, false)} onChange={jest.fn()} sampleOrder={noAdelanto} onPickImage={jest.fn()} />);
      expect(screen.queryByText(EMPTY_HELP)).not.toBeInTheDocument();
      expect(screen.getByText("Se imprime como “Adelanto: —” en el pedido de ejemplo.")).toBeInTheDocument();
    });

    it("si no cumple «Mostrar en» y además está vacío, manda la condición (como el renderer)", () => {
      render(<CustomFieldsPanel template={dataTemplate({ field: "adelanto", cond: "paid" }, true)} onChange={jest.fn()} sampleOrder={{ ...noAdelanto, montos: { ...noAdelanto.montos, por_cobrar: 500 } }} onPickImage={jest.fn()} />);
      expect(screen.getByText(COND_HELP)).toBeInTheDocument();
    });

    it("sin pedido de ejemplo sigue igual: «—», aunque tenga condición y «ocultar vacíos»", () => {
      render(<CustomFieldsPanel template={dataTemplate({ cond: "cod", label: "Cobrar" }, true)} onChange={jest.fn()} sampleOrder={null} onPickImage={jest.fn()} />);
      expect(screen.getByText("Se imprime como “Cobrar: —” en el pedido de ejemplo.")).toBeInTheDocument();
    });

    it("coincide con lo que imprime el renderer en todas las combinaciones", () => {
      for (const cond of ["all", "cod", "paid"] as const) {
        for (const order of [sampleOrder, noCobrar, noAdelanto, { ...noCobrar, montos: { ...noCobrar.montos, adelanto: 0 } }]) {
          for (const field of ["cobrar", "adelanto"] as const) {
            for (const hideEmpty of [true, false]) {
              const template = dataTemplate({ field, cond }, hideEmpty);
              const { unmount } = render(<CustomFieldsPanel template={template} onChange={jest.fn()} sampleOrder={order} onPickImage={jest.fn()} />);
              const says = screen.queryByText(COND_HELP) !== null || screen.queryByText(EMPTY_HELP) !== null ? "no se imprime" : "se imprime";
              const prints = customFieldsHtml(template, order) !== "" ? "se imprime" : "no se imprime";
              expect([cond, field, hideEmpty, order.montos, says]).toEqual([cond, field, hideEmpty, order.montos, prints]);
              unmount();
            }
          }
        }
      }
    });
  });

  describe("el bloque «Campos propios» apagado en «Contenido de la etiqueta»", () => {
    const NOTICE = "El bloque “Campos propios” está apagado en Contenido de la etiqueta: estos campos no se imprimen.";

    it("avisa que los campos no se imprimen", () => {
      const off = setBlock(withCustom(newCustomField("text")), "custom", { on: false });
      render(<CustomFieldsPanel template={off} onChange={jest.fn()} sampleOrder={null} onPickImage={jest.fn()} />);
      const note = screen.getByText(NOTICE);
      expect(note.parentElement).toHaveClass("bg-amber-50", "text-amber-800");
    });

    it("con el bloque encendido no hay aviso", () => {
      render(<CustomFieldsPanel template={withCustom(newCustomField("text"))} onChange={jest.fn()} sampleOrder={null} onPickImage={jest.fn()} />);
      expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
    });

    it("el aviso aparece y se va cuando se enciende o se apaga el bloque", () => {
      const on = withCustom(newCustomField("text"));
      const { rerender } = render(<CustomFieldsPanel template={on} onChange={jest.fn()} sampleOrder={null} onPickImage={jest.fn()} />);
      rerender(<CustomFieldsPanel template={setBlock(on, "custom", { on: false })} onChange={jest.fn()} sampleOrder={null} onPickImage={jest.fn()} />);
      expect(screen.getByText(NOTICE)).toBeInTheDocument();
      rerender(<CustomFieldsPanel template={on} onChange={jest.fn()} sampleOrder={null} onPickImage={jest.fn()} />);
      expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
    });
  });

  it("eliminar campo", async () => {
    const onChange = jest.fn();
    const base = withCustom(newCustomField("text"));
    render(<CustomFieldsPanel template={base} onChange={onChange} sampleOrder={null} onPickImage={jest.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Eliminar campo" }));
    expect(applyLast(onChange, base).config.custom).toEqual([]);
  });

  it("eliminar el segundo deja el primero", async () => {
    const onChange = jest.fn();
    const base = withCustom({ ...newCustomField("text"), text: "A" }, newCustomField("data"));
    render(<CustomFieldsPanel template={base} onChange={onChange} sampleOrder={null} onPickImage={jest.fn()} />);
    await userEvent.click(within(card(2)).getByRole("button", { name: "Eliminar campo" }));
    expect(applyLast(onChange, base).config.custom).toEqual([{ ...newCustomField("text"), text: "A" }]);
  });

  it("con todo el panel deshabilitado por un fieldset, no se puede editar nada", () => {
    render(
      <fieldset disabled>
        <CustomFieldsPanel template={withCustom(newCustomField("text"), newCustomField("img"))} onChange={jest.fn()} sampleOrder={null} onPickImage={jest.fn()} />
      </fieldset>,
    );
    expect(screen.getByRole("button", { name: "Agregar texto" })).toBeDisabled();
    expect(screen.getByLabelText("Texto que se imprime")).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Insertar dato del pedido" })).toBeDisabled();
    expect(screen.getByLabelText("Subir imagen")).toBeDisabled();
    for (const button of screen.getAllByRole("button", { name: "Eliminar campo" })) expect(button).toBeDisabled();
  });

  it("las pestañas de tipo se ven apagadas mientras el panel está deshabilitado (igual que agregar y eliminar)", () => {
    render(
      <fieldset disabled>
        <CustomFieldsPanel template={withCustom(newCustomField("text"))} onChange={jest.fn()} sampleOrder={null} onPickImage={jest.fn()} />
      </fieldset>,
    );
    const tabs = within(card(1)).getByRole("group", { name: "Tipo de campo" });
    for (const tab of within(tabs).getAllByRole("button")) {
      expect(tab).toBeDisabled();
      expect(tab).toHaveClass("disabled:opacity-45");
    }
    expect(screen.getByRole("button", { name: "Eliminar campo" })).toHaveClass("disabled:opacity-45");
  });

  it("cerrar el diálogo de archivos sin elegir uno no avisa", () => {
    const onPickImage = jest.fn();
    render(<CustomFieldsPanel template={withCustom(newCustomField("img"))} onChange={jest.fn()} sampleOrder={null} onPickImage={onPickImage} />);
    fireEvent.change(screen.getByLabelText("Subir imagen"), { target: { files: [] } });
    expect(onPickImage).not.toHaveBeenCalled();
  });
});

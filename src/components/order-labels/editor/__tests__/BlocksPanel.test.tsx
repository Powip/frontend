/**
 * FEAT-40 F3 — panel «Contenido de la etiqueta» del editor: bloques (interruptor y orden con flechas), campos
 * de cada bloque y títulos que se imprimen. Chip, interruptor y conteo siguen lo que se imprime (ruling R7a),
 * aviso sin QR ni código de barras en picking (R1), bajada de «Campos propios» (R6c) y bloques que el catálogo
 * del frontend no conoce (m5).
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setBlock, withConfig } from "@/lib/order-labels/__tests__/fixtures";
import { labelTitle } from "@/lib/order-labels/titles";
import type { LabelTemplate, LabelTipo } from "@/lib/order-labels/types";
import { BlocksPanel } from "../BlocksPanel";
import { labelTemplateFixture } from "./fixtures";

const onChange = jest.fn();

let lastTemplate: LabelTemplate;
/** Plantilla de prueba; queda como base de `apply()`. */
const tpl = (tipo: LabelTipo, patch: Partial<LabelTemplate> = {}): LabelTemplate => {
  lastTemplate = labelTemplateFixture(tipo, patch);
  return lastTemplate;
};
/** Última edición pasada a `onChange`, aplicada sobre `base` (por defecto, la última plantilla armada con `tpl`). */
const apply = (base: LabelTemplate = lastTemplate): LabelTemplate => {
  const edit = onChange.mock.calls.at(-1)?.[0] as ((t: LabelTemplate) => LabelTemplate) | undefined;
  if (!edit) throw new Error("onChange no recibió ninguna edición");
  return edit(base);
};

const ids = (t: LabelTemplate) => t.config.blocks.map((b) => b.id);
const switchNames = () => screen.getAllByRole("switch").map((s) => s.getAttribute("aria-label"));

const NO_SCAN = "Sin QR ni código de barras, el celular no puede abrir el pedido escaneando esta etiqueta";

beforeEach(() => jest.clearAllMocks());

describe("BlocksPanel", () => {
  it("apagar un bloque, moverlo y ver el conteo", async () => {
    render(<BlocksPanel tipo="picking" template={tpl("picking")} onChange={onChange} />);
    expect(screen.getByText(/Datos de contacto y destino · 5\/6 campos/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("switch", { name: "Mostrar Cliente" }));
    expect(apply().config.blocks.find((b) => b.id === "cliente")!.on).toBe(false);
    expect(screen.getByRole("button", { name: "Subir Encabezado" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Bajar Encabezado" }));
    expect(apply().config.blocks[1].id).toBe("cab");
  });

  it("abre el bloque: chips de campos y títulos con el de POWIP como placeholder", async () => {
    render(<BlocksPanel tipo="despacho" template={tpl("despacho")} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Campos y títulos de Destinatario" }));
    const dni = screen.getByRole("checkbox", { name: "DNI" });
    expect(dni).toHaveAttribute("aria-checked", "true");
    await userEvent.click(dni);
    expect(apply().config.blocks.find((b) => b.id === "dest")!.fields.dni).toBe(false);
    const input = screen.getByPlaceholderText("Destinatario");
    fireEvent.change(input, { target: { value: "Para" } });
    expect(apply().config.labels["dest.nombre"]).toBe("Para");
    expect(input).toHaveAttribute("maxLength", "120");
  });

  it("campos propios: sin desplegar y con su cantidad", () => {
    const { rerender } = render(<BlocksPanel tipo="picking" template={tpl("picking")} onChange={onChange} />);
    expect(screen.getByText("Campos propios")).toBeInTheDocument();
    expect(screen.getByText("Textos fijos que agrega el negocio · 0 campo(s)")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Campos y títulos de Campos propios" })).not.toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Mostrar Campos propios" })).toBeChecked();

    const custom = [
      { type: "text", text: "FRÁGIL", style: "box", align: "center", cond: "all" },
      { type: "data", field: "cobrar", style: "", align: "center", cond: "cod" },
    ] as const;
    const withCustom = withConfig(tpl("despacho"), { custom: [...custom] });
    rerender(<BlocksPanel tipo="despacho" template={withCustom} onChange={onChange} />);
    expect(screen.getByText("Textos fijos que agrega el negocio · 2 campo(s)")).toBeInTheDocument();
  });

  it("textos del mockup, una fila por bloque en el orden de la plantilla", () => {
    const t = tpl("picking");
    const reordered = withConfig(t, { blocks: [...t.config.blocks].reverse() });
    render(<BlocksPanel tipo="picking" template={reordered} onChange={onChange} />);
    expect(screen.getByText("Contenido de la etiqueta")).toBeInTheDocument();
    expect(
      screen.getByText("Activa los bloques que quieres ver, ordénalos con las flechas y abre cada bloque para elegir sus campos."),
    ).toBeInTheDocument();
    expect(switchNames()).toEqual([
      "Mostrar Campos propios", "Mostrar Nota del pedido", "Mostrar Totales", "Mostrar Productos a preparar",
      "Mostrar Envío", "Mostrar Cliente", "Mostrar Banda de cobro", "Mostrar Identificación", "Mostrar Encabezado",
    ]);
    expect(screen.getByRole("button", { name: "Subir Campos propios" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Bajar Encabezado" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Subir Encabezado" })).toBeEnabled();
  });

  it("subir un bloque lo cambia con el de arriba", async () => {
    render(<BlocksPanel tipo="despacho" template={tpl("despacho")} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Subir Destinatario" }));
    expect(ids(apply()).slice(0, 3)).toEqual(["rem", "dest", "cour"]);
  });

  it("un bloque apagado cuenta 0 campos y se ve apagado; encenderlo pide encenderlo", async () => {
    const off = setBlock(tpl("picking"), "cobro", { on: false });
    render(<BlocksPanel tipo="picking" template={off} onChange={onChange} />);
    expect(screen.getByText("Monto que el courier debe cobrar · 0/3 campos")).toBeInTheDocument();
    const sw = screen.getByRole("switch", { name: "Mostrar Banda de cobro" });
    expect(sw).not.toBeChecked();
    await userEvent.click(sw);
    expect(apply(off).config.blocks.find((b) => b.id === "cobro")!.on).toBe(true);
  });

  it("con el bloque apagado los chips se ven apagados y tocar uno enciende campo y bloque", async () => {
    const off = setBlock(tpl("despacho"), "dest", { on: false });
    render(<BlocksPanel tipo="despacho" template={off} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Campos y títulos de Destinatario" }));
    const nombre = screen.getByRole("checkbox", { name: "Nombre" });
    expect(nombre).toHaveAttribute("aria-checked", "false");
    await userEvent.click(nombre);
    const dest = apply(off).config.blocks.find((b) => b.id === "dest")!;
    expect(dest.on).toBe(true);
    expect(dest.fields.nombre).toBe(true);
  });

  it("chips en el orden del catálogo, apagados por defecto sin marcar", async () => {
    render(<BlocksPanel tipo="picking" template={tpl("picking")} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Campos y títulos de Encabezado" }));
    const chips = screen.getAllByRole("checkbox");
    expect(chips.map((c) => c.textContent)).toEqual(["Logo", "Nombre", "Razón social y RUC"]);
    expect(chips.map((c) => c.getAttribute("aria-checked"))).toEqual(["true", "true", "false"]);
    // Encabezado no tiene títulos editables.
    expect(screen.queryByText("Títulos que se imprimen")).not.toBeInTheDocument();
  });

  it("desplegar y plegar: aria-expanded y los campos aparecen y se van", async () => {
    render(<BlocksPanel tipo="despacho" template={tpl("despacho")} onChange={onChange} />);
    const toggle = screen.getByRole("button", { name: "Campos y títulos de Pie" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("checkbox").map((c) => c.textContent)).toEqual(["Generado por POWIP", "Link de seguimiento"]);
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    // Abrir un bloque es estado de la pantalla: no pide ninguna edición.
    expect(onChange).not.toHaveBeenCalled();
  });

  it("títulos: uno por clave del bloque, con el título guardado y vacío = el de POWIP", async () => {
    const t = withConfig(tpl("despacho"), { labels: { "dest.nombre": "Para" } });
    render(<BlocksPanel tipo="despacho" template={t} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Campos y títulos de Destinatario" }));
    expect(screen.getByText("Títulos que se imprimen")).toBeInTheDocument();
    expect(screen.getByText("· deja vacío para usar el de POWIP")).toBeInTheDocument();
    expect(screen.getAllByRole("textbox").map((i) => i.getAttribute("placeholder"))).toEqual([
      "Destinatario", "DNI", "Teléfono", "Agencia",
    ]);
    const nombre = screen.getByRole("textbox", { name: "Destinatario" });
    expect(nombre).toHaveValue("Para");
    expect(screen.getByRole("textbox", { name: "Teléfono" })).toHaveValue("");

    fireEvent.change(nombre, { target: { value: "" } });
    expect(labelTitle("despacho", apply(t).config.labels, "dest.nombre")).toBe("Destinatario");
  });

  it("campo requerido: chip encendido que no se apaga, interruptor trabado y conteo de lo que se imprime", async () => {
    const base = setBlock(tpl("despacho"), "dest", { on: false });
    const t = withConfig(base, { required: { dest: ["dni"] } });
    render(<BlocksPanel tipo="despacho" template={t} onChange={onChange} />);
    // Bloque apagado con un requerido: se imprime solo el DNI.
    expect(screen.getByText("Quién recibe · 1/5 campos")).toBeInTheDocument();
    const sw = screen.getByRole("switch", { name: "Mostrar Destinatario" });
    expect(sw).toBeChecked();
    expect(sw).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "Campos y títulos de Destinatario" }));
    const dni = screen.getByRole("checkbox", { name: "DNI" });
    expect(dni).toHaveAttribute("aria-checked", "true");
    expect(dni).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("checkbox", { name: "Nombre" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("checkbox", { name: "Nombre" })).not.toHaveAttribute("aria-disabled");
    await userEvent.click(dni);
    await userEvent.click(sw);
    expect(onChange).not.toHaveBeenCalled();
  });

  describe("aviso sin QR ni código de barras (R1)", () => {
    it("picking con Identificación apagada → aviso", () => {
      render(<BlocksPanel tipo="picking" template={setBlock(tpl("picking"), "ident", { on: false })} onChange={onChange} />);
      expect(screen.getByText(NO_SCAN)).toBeInTheDocument();
    });

    it("picking sin QR ni barras con el bloque encendido → aviso", () => {
      const t = setBlock(tpl("picking"), "ident", { fields: { qr: false, barras: false } });
      render(<BlocksPanel tipo="picking" template={t} onChange={onChange} />);
      expect(screen.getByText(NO_SCAN)).toBeInTheDocument();
    });

    it("solo el QR apagado → sin aviso", () => {
      render(<BlocksPanel tipo="picking" template={setBlock(tpl("picking"), "ident", { fields: { qr: false } })} onChange={onChange} />);
      expect(screen.queryByText(NO_SCAN)).not.toBeInTheDocument();
    });

    it("despacho → nunca", () => {
      const t = setBlock(tpl("despacho"), "ident", { on: false, fields: { qr: false, barras: false } });
      render(<BlocksPanel tipo="despacho" template={t} onChange={onChange} />);
      expect(screen.queryByText(NO_SCAN)).not.toBeInTheDocument();
    });
  });

  describe("bloque que el catálogo no conoce (m5)", () => {
    const unknown = { id: "nuevo", on: true, fields: { algo: true } };
    /** picking con `nuevo` entre Encabezado e Identificación: [cab, nuevo, ident, cobro, …]. */
    const withUnknown = () => {
      const t = tpl("picking");
      const [cab, ...rest] = t.config.blocks;
      const u = withConfig(t, { blocks: [cab, unknown, ...rest] });
      lastTemplate = u;
      return u;
    };

    it("no se lista y las flechas de los extremos se calculan sobre los listados", () => {
      const t = withUnknown();
      const last = withConfig(t, { blocks: [...t.config.blocks, { id: "otro", on: true, fields: {} }] });
      render(<BlocksPanel tipo="picking" template={last} onChange={onChange} />);
      expect(screen.getAllByRole("switch")).toHaveLength(9);
      expect(screen.getByRole("button", { name: "Subir Encabezado" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Subir Identificación" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Bajar Campos propios" })).toBeDisabled();
    });

    it("subir salta el bloque oculto: el clic siempre se ve y el oculto se conserva", async () => {
      const t = withUnknown();
      render(<BlocksPanel tipo="picking" template={t} onChange={onChange} />);
      await userEvent.click(screen.getByRole("button", { name: "Subir Identificación" }));
      const moved = apply();
      expect(ids(moved).slice(0, 4)).toEqual(["ident", "cab", "nuevo", "cobro"]);
      expect(moved.config.blocks.find((b) => b.id === "nuevo")).toBe(unknown);
    });

    it("bajar salta el bloque oculto", async () => {
      const t = withUnknown();
      render(<BlocksPanel tipo="picking" template={t} onChange={onChange} />);
      await userEvent.click(screen.getByRole("button", { name: "Bajar Encabezado" }));
      expect(ids(apply()).slice(0, 4)).toEqual(["nuevo", "ident", "cab", "cobro"]);
    });

    it("sin vecino oculto, mueve con el índice real de config.blocks", async () => {
      const t = withUnknown();
      render(<BlocksPanel tipo="picking" template={t} onChange={onChange} />);
      await userEvent.click(screen.getByRole("button", { name: "Bajar Identificación" }));
      expect(ids(apply()).slice(0, 4)).toEqual(["cab", "nuevo", "cobro", "ident"]);
    });

    it("apagar otro bloque deja el oculto tal cual", async () => {
      const t = withUnknown();
      render(<BlocksPanel tipo="picking" template={t} onChange={onChange} />);
      await userEvent.click(screen.getByRole("switch", { name: "Mostrar Totales" }));
      const next = apply();
      expect(next.config.blocks[1]).toBe(unknown);
      expect(next.config.blocks.find((b) => b.id === "tot")!.on).toBe(false);
    });
  });

  it("botones con type=button (no envían el formulario de la pantalla)", async () => {
    render(<BlocksPanel tipo="despacho" template={tpl("despacho")} onChange={onChange} />);
    const row = screen.getByText("Destinatario").closest("[data-block]") as HTMLElement;
    await userEvent.click(within(row).getByRole("button", { name: "Campos y títulos de Destinatario" }));
    const buttons = [
      ...within(row).getAllByRole("button"),
      ...within(row).getAllByRole("checkbox"),
      within(row).getByRole("switch"),
    ];
    expect(buttons.length).toBeGreaterThan(5);
    for (const b of buttons) expect(b).toHaveAttribute("type", "button");
  });
});

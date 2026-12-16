/**
 * FEAT-40 F3 — panel «Contenido de la etiqueta» del editor: bloques (interruptor y orden con flechas), campos
 * de cada bloque y títulos que se imprimen. Interruptor y conteo siguen lo que se imprime (ruling R7a); el chip, lo
 * guardado en el campo como el mockup (`on = rq || b.f[k]`, auditoría #36), aviso sin QR ni código de barras en
 * picking (R1), bajada de «Campos propios» como el mockup, sin cuerpo (auditoría #35) y bloques que el catálogo del
 * frontend no conoce (m5).
 *
 * FEAT-40 F4 T3 — candado «requerido por el courier» en las variantes (`requiredBy`), foco que se queda en la flecha
 * del bloque movido y punto sólido del chip requerido (revisión final de F3).
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setBlock, withConfig } from "@/lib/order-labels/__tests__/fixtures";
import { labelTitle } from "@/lib/order-labels/titles";
import type { LabelTemplate, LabelTipo } from "@/lib/order-labels/types";
import { toggleRequired } from "../advancedEdits";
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
    expect(screen.getByText(/Datos de contacto y destino · 6\/7 campos/)).toBeInTheDocument();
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

  it("campos propios: sin desplegar, solo la bajada del mockup y sin cuerpo (el mockup nunca lo muestra)", () => {
    const { rerender } = render(<BlocksPanel tipo="picking" template={tpl("picking")} onChange={onChange} />);
    expect(screen.getByText("Campos propios")).toBeInTheDocument();
    expect(screen.getByText("Textos fijos que agrega el negocio")).toBeInTheDocument();
    expect(screen.queryByText(/Textos fijos que agrega el negocio ·/)).not.toBeInTheDocument();
    expect(screen.queryByText(/campo\(s\)/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Campos y títulos de Campos propios" })).not.toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Mostrar Campos propios" })).toBeChecked();

    const custom = [
      { type: "text", text: "FRÁGIL", style: "box", align: "center", cond: "all" },
      { type: "data", field: "cobrar", style: "", align: "center", cond: "cod" },
    ] as const;
    const withCustom = withConfig(tpl("despacho"), { custom: [...custom] });
    rerender(<BlocksPanel tipo="despacho" template={withCustom} onChange={onChange} />);
    expect(screen.getByText("Textos fijos que agrega el negocio")).toBeInTheDocument();
    expect(screen.queryByText(/campo\(s\)/)).not.toBeInTheDocument();
    expect(screen.queryByText(/se editan abajo/)).not.toBeInTheDocument();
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

  it("con el bloque apagado cada chip muestra su propio estado y tocarlo cambia solo ese campo (mockup `togF`)", async () => {
    const off = setBlock(tpl("despacho"), "dest", { on: false, fields: { telefono: false } });
    render(<BlocksPanel tipo="despacho" template={off} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Campos y títulos de Destinatario" }));
    // El bloque se sigue viendo apagado: fondo gris, interruptor sin marcar y 0 campos que se imprimen.
    const row = screen.getByRole("switch", { name: "Mostrar Destinatario" }).closest("[data-block]");
    expect(row).toHaveClass("bg-muted/40");
    expect(screen.getByRole("switch", { name: "Mostrar Destinatario" })).not.toBeChecked();
    expect(screen.getByText("Quién recibe · 0/6 campos")).toBeInTheDocument();
    // Los chips muestran lo guardado en cada campo (`on = rq || b.f[k]`).
    expect(screen.getByRole("checkbox", { name: "Nombre" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("checkbox", { name: "Teléfono" })).toHaveAttribute("aria-checked", "false");

    // Apagar uno encendido: solo ese campo; el bloque sigue apagado.
    await userEvent.click(screen.getByRole("checkbox", { name: "Nombre" }));
    const apagado = apply(off).config.blocks.find((b) => b.id === "dest")!;
    expect(apagado.on).toBe(false);
    expect(apagado.fields).toEqual({ ...off.config.blocks.find((b) => b.id === "dest")!.fields, nombre: false });

    // Encender uno apagado: ese campo y el bloque; los demás quedan como estaban.
    await userEvent.click(screen.getByRole("checkbox", { name: "Teléfono" }));
    const encendido = apply(off).config.blocks.find((b) => b.id === "dest")!;
    expect(encendido.on).toBe(true);
    expect(encendido.fields).toEqual({ ...off.config.blocks.find((b) => b.id === "dest")!.fields, telefono: true });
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
      "Destinatario", "DNI", "Teléfono", "Agencia", "Ref",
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
    expect(screen.getByText("Quién recibe · 1/6 campos")).toBeInTheDocument();
    const sw = screen.getByRole("switch", { name: "Mostrar Destinatario" });
    expect(sw).toBeChecked();
    expect(sw).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "Campos y títulos de Destinatario" }));
    const dni = screen.getByRole("checkbox", { name: "DNI" });
    expect(dni).toHaveAttribute("aria-checked", "true");
    expect(dni).toHaveAttribute("aria-disabled", "true");
    // El resto de los chips muestran lo guardado (mockup `on = rq || b.f[k]`), aunque con el bloque apagado no se imprimen.
    expect(screen.getByRole("checkbox", { name: "Nombre" })).toHaveAttribute("aria-checked", "true");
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

  describe("candado de campo requerido (F4 T3)", () => {
    const LOCK = "Marcar como requerido por el courier";
    const UNLOCK = "Quitar requerido";
    const dest = (t: LabelTemplate) => t.config.blocks.find((b) => b.id === "dest")!;
    const openDest = () => userEvent.click(screen.getByRole("button", { name: "Campos y títulos de Destinatario" }));

    it("en una variante, cerrar el candado fuerza el campo y bloquea el bloque", async () => {
      const v = tpl("despacho", { courier_id: "c-shalom" });
      const { rerender } = render(<BlocksPanel tipo="despacho" template={v} onChange={onChange} requiredBy="Shalom" />);
      expect(screen.getByText(/requeridos por Shalom/)).toBeInTheDocument();
      await openDest();
      await userEvent.click(screen.getByRole("button", { name: "Marcar como requerido por el courier: DNI" }));
      const locked = apply(v);
      expect(locked.config.required).toEqual({ dest: ["dni"] });
      rerender(<BlocksPanel tipo="despacho" template={locked} onChange={onChange} requiredBy="Shalom" />);
      const dni = screen.getByRole("checkbox", { name: "DNI" });
      expect(dni).toHaveAttribute("aria-disabled", "true");
      expect(dni.closest("[title]")).toHaveAttribute("title", "Requerido por Shalom");
      onChange.mockClear();
      await userEvent.click(dni);
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByRole("switch", { name: "Mostrar Destinatario" })).toBeDisabled();
      expect(screen.getByText("Requerido")).toBeInTheDocument();
    });

    it("al quitar el último requerido, el interruptor vuelve a habilitarse", async () => {
      const v = tpl("despacho", { courier_id: "c-shalom" });
      const unlocked = toggleRequired(toggleRequired(v, "dest", "dni"), "dest", "dni");
      render(<BlocksPanel tipo="despacho" template={unlocked} onChange={onChange} requiredBy="Shalom" />);
      const sw = screen.getByRole("switch", { name: "Mostrar Destinatario" });
      expect(sw).toBeEnabled();
      expect(sw).toBeChecked();
      expect(screen.queryByText("Requerido")).not.toBeInTheDocument();
      await openDest();
      expect(screen.getByRole("checkbox", { name: "DNI" })).not.toHaveAttribute("aria-disabled");
    });

    it("abrir el candado desde la pantalla quita el requerido y deja el bloque encendido y habilitado", async () => {
      const v = toggleRequired(setBlock(tpl("despacho", { courier_id: "c-shalom" }), "dest", { on: false }), "dest", "dni");
      const { rerender } = render(<BlocksPanel tipo="despacho" template={v} onChange={onChange} requiredBy="Shalom" />);
      await openDest();
      await userEvent.click(screen.getByRole("button", { name: `${UNLOCK}: DNI` }));
      const opened = apply(v);
      expect(opened.config.required).toEqual({});
      expect(dest(opened).on).toBe(true);
      rerender(<BlocksPanel tipo="despacho" template={opened} onChange={onChange} requiredBy="Shalom" />);
      expect(screen.getByRole("switch", { name: "Mostrar Destinatario" })).toBeEnabled();
      expect(screen.getByRole("switch", { name: "Mostrar Destinatario" })).toBeChecked();
      expect(screen.getByRole("button", { name: `${LOCK}: DNI` })).toBeInTheDocument();
      onChange.mockClear();
      await userEvent.click(screen.getByRole("checkbox", { name: "DNI" }));
      expect(dest(apply(opened)).fields.dni).toBe(false);
    });

    it("en picking y en la General no hay candados, nota ni chip «Requerido»", async () => {
      const { rerender } = render(<BlocksPanel tipo="picking" template={tpl("picking")} onChange={onChange} />);
      await userEvent.click(screen.getByRole("button", { name: "Campos y títulos de Cliente" }));
      expect(screen.queryByRole("button", { name: /requerido/ })).not.toBeInTheDocument();
      expect(screen.queryByText(/requeridos por/)).not.toBeInTheDocument();

      rerender(<BlocksPanel tipo="despacho" template={tpl("despacho")} onChange={onChange} requiredBy={null} />);
      await openDest();
      expect(screen.queryByRole("button", { name: /requerido/ })).not.toBeInTheDocument();
      expect(screen.queryByText(/requeridos por/)).not.toBeInTheDocument();
    });

    it("sin requiredBy, un requerido que llegó igual se ve como en F3: encendido, sin título ni chip", async () => {
      const t = toggleRequired(tpl("despacho"), "dest", "dni");
      render(<BlocksPanel tipo="despacho" template={t} onChange={onChange} />);
      await openDest();
      const dni = screen.getByRole("checkbox", { name: "DNI" });
      expect(dni).toHaveAttribute("aria-disabled", "true");
      expect(dni).not.toHaveAttribute("title");
      expect(screen.queryByText("Requerido")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /requerido/ })).not.toBeInTheDocument();
    });

    it("cada chip lleva su candado: abierto o cerrado, con título, nombre accesible y sin anidar botones", async () => {
      const v = toggleRequired(tpl("despacho", { courier_id: "c-shalom" }), "dest", "dni");
      render(<BlocksPanel tipo="despacho" template={v} onChange={onChange} requiredBy="Shalom" />);
      await openDest();
      const names = ["Nombre", "DNI", "Teléfono", "Dirección o agencia", "Referencia", "Distrito / provincia / depto."];
      expect(screen.getAllByRole("checkbox").map((c) => c.textContent)).toEqual(names);
      for (const name of names) {
        const closed = name === "DNI";
        const lock = screen.getByRole("button", { name: `${closed ? UNLOCK : LOCK}: ${name}` });
        expect(lock).toHaveAttribute("title", closed ? UNLOCK : LOCK);
        expect(lock).toHaveAttribute("type", "button");
        const field = screen.getByRole("checkbox", { name });
        // Hermanos dentro del chip: ningún botón dentro de otro.
        expect(lock.parentElement).toBe(field.parentElement);
        expect(field.contains(lock)).toBe(false);
        expect(lock.contains(field)).toBe(false);
      }
    });

    it("la nota morada lleva el nombre del courier y el chip «Requerido» solo está en el bloque con requeridos", async () => {
      const v = toggleRequired(tpl("despacho", { courier_id: "c-shalom" }), "dest", "dni");
      render(<BlocksPanel tipo="despacho" template={v} onChange={onChange} requiredBy="Shalom" />);
      const NOTE =
        "Los campos en morado son requeridos por Shalom: no se pueden desactivar en esta variante. Marca o desmarca un campo como requerido con el candado.";
      // El texto completo del mockup, en el `div` más interno de la nota (el externo trae además el ícono).
      expect(screen.getByText((_, el) => el?.tagName === "DIV" && !el.querySelector("div") && el.textContent === NOTE)).toBeInTheDocument();
      expect(screen.getByText("requeridos por Shalom").tagName).toBe("B");
      const chips = screen.getAllByText("Requerido");
      expect(chips).toHaveLength(1);
      expect(chips[0].closest("[data-block]")).toHaveAttribute("data-block", "dest");
    });

    it("el conteo de campos incluye los requeridos aunque el bloque esté apagado", () => {
      const v = toggleRequired(setBlock(tpl("despacho", { courier_id: "c-shalom" }), "dest", { on: false }), "dest", "dni");
      // `toggleRequired` enciende el bloque: se vuelve a apagar para ver que el requerido sigue contando.
      const off = setBlock(v, "dest", { on: false });
      render(<BlocksPanel tipo="despacho" template={off} onChange={onChange} requiredBy="Shalom" />);
      expect(screen.getByText("Quién recibe · 1/6 campos")).toBeInTheDocument();
      expect(screen.getByRole("switch", { name: "Mostrar Destinatario" })).toBeDisabled();
    });

    it("cerrar el candado de un campo apagado en un bloque apagado enciende campo y bloque", async () => {
      const v = setBlock(tpl("despacho", { courier_id: "c-shalom" }), "dest", { on: false, fields: { telefono: false } });
      render(<BlocksPanel tipo="despacho" template={v} onChange={onChange} requiredBy="Shalom" />);
      await openDest();
      await userEvent.click(screen.getByRole("button", { name: `${LOCK}: Teléfono` }));
      const next = apply(v);
      expect(dest(next).on).toBe(true);
      expect(dest(next).fields.telefono).toBe(true);
      expect(next.config.required).toEqual({ dest: ["telefono"] });
    });

    it("el punto del chip requerido es sólido; el centro blanco queda solo para encendido sin requerir", async () => {
      const v = toggleRequired(setBlock(tpl("despacho", { courier_id: "c-shalom" }), "dest", { fields: { telefono: false } }), "dest", "dni");
      render(<BlocksPanel tipo="despacho" template={v} onChange={onChange} requiredBy="Shalom" />);
      await openDest();
      const dot = (name: string) => screen.getByRole("checkbox", { name }).querySelector('[aria-hidden="true"]') as HTMLElement;
      expect(dot("DNI")).toBeEmptyDOMElement();                       // requerido: sólido
      expect(dot("DNI")).toHaveClass("bg-purple-700");
      expect(dot("Nombre")).not.toBeEmptyDOMElement();                // encendido: con centro blanco
      expect(dot("Teléfono")).toBeEmptyDOMElement();                  // apagado: vacío
    });
  });

  describe("el foco se queda en las flechas del bloque que se mueve (revisión final de F3)", () => {
    const name = "Destinatario";
    const arrow = (dir: "Subir" | "Bajar", block: string) => screen.getByRole("button", { name: `${dir} ${block}` });
    // Al reordenar, React mueve nodos del DOM y los navegadores sueltan el foco del que se movió (jsdom no).
    const browserDropsFocus = () => (document.activeElement as HTMLElement).blur();

    it("«Bajar» con el clic: tras el cambio de orden, el foco sigue en «Bajar» del mismo bloque", async () => {
      const t = tpl("despacho");
      const { rerender } = render(<BlocksPanel tipo="despacho" template={t} onChange={onChange} />);
      await userEvent.click(arrow("Bajar", name));
      expect(arrow("Bajar", name)).toHaveFocus();
      const moved = apply(t);
      expect(ids(moved).slice(0, 4)).toEqual(["rem", "cour", "cobro", "dest"]);
      browserDropsFocus();
      rerender(<BlocksPanel tipo="despacho" template={moved} onChange={onChange} />);
      expect(document.activeElement).toBe(arrow("Bajar", name));
    });

    it("«Subir» con el teclado: el foco sigue en «Subir» del mismo bloque", async () => {
      const t = tpl("despacho");
      const { rerender } = render(<BlocksPanel tipo="despacho" template={t} onChange={onChange} />);
      arrow("Subir", name).focus();
      await userEvent.keyboard("{Enter}");
      const moved = apply(t);
      expect(ids(moved).slice(0, 3)).toEqual(["rem", "dest", "cour"]);
      browserDropsFocus();
      rerender(<BlocksPanel tipo="despacho" template={moved} onChange={onChange} />);
      expect(document.activeElement).toBe(arrow("Subir", name));
    });

    it("varias bajadas seguidas con el teclado siguen al mismo bloque", async () => {
      const t = tpl("despacho");
      const { rerender } = render(<BlocksPanel tipo="despacho" template={t} onChange={onChange} />);
      arrow("Bajar", name).focus();
      await userEvent.keyboard("{Enter}");
      const once = apply(t);
      browserDropsFocus();
      rerender(<BlocksPanel tipo="despacho" template={once} onChange={onChange} />);
      await userEvent.keyboard("{Enter}");
      const twice = apply(once);
      expect(ids(twice).slice(0, 5)).toEqual(["rem", "cour", "cobro", "ident", "dest"]);
      browserDropsFocus();
      rerender(<BlocksPanel tipo="despacho" template={twice} onChange={onChange} />);
      expect(document.activeElement).toBe(arrow("Bajar", name));
    });

    it("si «Bajar» queda deshabilitada (llegó al final), el foco pasa a «Subir» del mismo bloque", async () => {
      const t = tpl("despacho");
      const { rerender } = render(<BlocksPanel tipo="despacho" template={t} onChange={onChange} />);
      await userEvent.click(arrow("Bajar", "Pie"));
      const moved = apply(t);
      expect(ids(moved).slice(-2)).toEqual(["custom", "pie"]);
      rerender(<BlocksPanel tipo="despacho" template={moved} onChange={onChange} />);
      expect(arrow("Bajar", "Pie")).toBeDisabled();
      expect(document.activeElement).toBe(arrow("Subir", "Pie"));
    });

    it("si «Subir» queda deshabilitada (llegó arriba), el foco pasa a «Bajar» del mismo bloque", async () => {
      const t = tpl("despacho");
      const { rerender } = render(<BlocksPanel tipo="despacho" template={t} onChange={onChange} />);
      await userEvent.click(arrow("Subir", "Courier y zona"));
      const moved = apply(t);
      expect(ids(moved)[0]).toBe("cour");
      rerender(<BlocksPanel tipo="despacho" template={moved} onChange={onChange} />);
      expect(arrow("Subir", "Courier y zona")).toBeDisabled();
      expect(document.activeElement).toBe(arrow("Bajar", "Courier y zona"));
    });

    it("una edición que no se aplicó no arrastra el foco a otra pestaña (picking ↔ despacho)", async () => {
      const { rerender } = render(<BlocksPanel tipo="despacho" template={tpl("despacho")} onChange={onChange} />);
      await userEvent.click(arrow("Subir", "Cobro"));   // lugar 3 en despacho; no se aplica
      rerender(<BlocksPanel tipo="picking" template={tpl("picking")} onChange={onChange} />);   // Cobro es el lugar 2
      expect(document.body).toHaveFocus();
    });

    it("si la edición no se aplica, un render posterior no le quita el foco a otro control", async () => {
      const t = tpl("despacho");
      const { rerender } = render(<BlocksPanel tipo="despacho" template={t} onChange={onChange} />);
      await userEvent.click(arrow("Bajar", name));
      const other = screen.getByRole("switch", { name: "Mostrar Remitente" });
      other.focus();
      rerender(<BlocksPanel tipo="despacho" template={{ ...t }} onChange={onChange} />);
      expect(document.activeElement).toBe(other);
    });

    it("después de devolver el foco a la flecha, un render posterior no se lo quita a otro control", async () => {
      const t = tpl("despacho");
      const { rerender } = render(<BlocksPanel tipo="despacho" template={t} onChange={onChange} />);
      await userEvent.click(arrow("Bajar", name));
      const moved = apply(t);
      browserDropsFocus();
      rerender(<BlocksPanel tipo="despacho" template={moved} onChange={onChange} />);
      expect(document.activeElement).toBe(arrow("Bajar", name));

      // El usuario pasa a otro control; un render con una plantilla nueva (equivalente) no lo manda de vuelta a la flecha.
      const other = screen.getByRole("switch", { name: "Mostrar Remitente" });
      other.focus();
      rerender(<BlocksPanel tipo="despacho" template={{ ...moved, config: { ...moved.config } }} onChange={onChange} />);
      expect(document.activeElement).toBe(other);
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

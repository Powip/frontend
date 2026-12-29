import { LABEL_BLOCK_CATALOG, BUILTIN_SIZE_OPTIONS } from "@/lib/order-labels/catalog";
import { DEFAULT_TITLES } from "@/lib/order-labels/titles";
import type { LabelTemplate, LabelTipo } from "@/lib/order-labels/types";
import {
  editorStateFrom, toTemplateInput, isDirty, templateOf, withTemplate, allTemplates, replaceSize, deepEqual, sameTemplate,
} from "../editorState";
import {
  toggleBlock, toggleField, moveBlock, setTitle, restoredTemplate, isRequired, blockHasRequired,
  setPaperSize, setA4PerSheet, setHeaderMode, setOpt,
} from "../templateEdits";
import { labelTemplateFixture as tpl, templatesResponseFixture } from "./fixtures";

beforeEach(() => jest.clearAllMocks());

const stores = [{ id: "s-kunca", name: "KUNCA", logo_url: "https://cdn.test/k.png" }, { id: "s-livii", name: "LIVII" }];
const seed = () => editorStateFrom(templatesResponseFixture({ variants: [tpl("despacho", { id: "v1", courier_id: "c-shalom" })] }), stores);
const block = (t: ReturnType<typeof tpl>, id: string) => t.config.blocks.find((b) => b.id === id)!;
const P = { tab: "picking" } as const;
const TIPOS: LabelTipo[] = ["picking", "despacho"];
const withRequired = (t: LabelTemplate, required: Record<string, string[]>): LabelTemplate => ({ ...t, config: { ...t.config, required } });
/** Bloque de un backend más nuevo que el frontend: el catálogo no lo conoce. */
const NUEVO = { id: "zz-nuevo", on: true, fields: { algo: true } };
const withUnknown = (t: LabelTemplate): LabelTemplate =>
  ({ ...t, config: { ...t.config, blocks: [...t.config.blocks.slice(0, 2), NUEVO, ...t.config.blocks.slice(2)] } });

describe("catálogo", () => {
  it("bloques y campos de contratos §2 en su orden", () => {
    expect(Object.keys(LABEL_BLOCK_CATALOG.picking)).toEqual(["cab", "ident", "cobro", "cliente", "envio", "prod", "tot", "nota", "custom"]);
    expect(Object.keys(LABEL_BLOCK_CATALOG.despacho)).toEqual(["rem", "cour", "dest", "cobro", "ident", "pie", "custom"]);
    expect(LABEL_BLOCK_CATALOG.picking.envio.fields.map((f) => f.key)).toEqual(["courier", "modalidad", "almacen", "tracking", "oficina", "codigo", "clave"]);
    expect(LABEL_BLOCK_CATALOG.picking.prod.fields.at(-1)).toEqual({ key: "series", name: "IMEI / serie" });
    expect(LABEL_BLOCK_CATALOG.despacho.ident.fields.map((f) => f.key)).toEqual(["qr", "barras", "numero", "guia", "items", "tracking", "tracking_grande"]);
    expect(LABEL_BLOCK_CATALOG.despacho.custom).toEqual({ name: "Campos propios", description: "Textos fijos que agrega el negocio", fields: [] });
    expect(BUILTIN_SIZE_OPTIONS.map((s) => s.key)).toEqual(["10x10", "10x15", "t80", "a4"]);
  });
  it("nombres y bajadas del mockup", () => {
    expect(LABEL_BLOCK_CATALOG.picking.cab).toEqual({
      name: "Encabezado", description: "Logo y nombre de la tienda del pedido",
      fields: [{ key: "logo", name: "Logo" }, { key: "nombre", name: "Nombre" }, { key: "razon", name: "Razón social y RUC" }],
    });
    expect(LABEL_BLOCK_CATALOG.despacho.cour.fields.map((f) => f.name)).toEqual(["Courier", "Modalidad", "Zona (Lima / Provincias)", "Oficina", "Código de envío", "Clave de retiro"]);
    expect(LABEL_BLOCK_CATALOG.despacho.cobro.description).toBe("Visible para el courier y para quien vea el paquete");
    expect(BUILTIN_SIZE_OPTIONS).toEqual([
      { key: "10x10", hint: "Térmica cuadrada" },
      { key: "10x15", hint: "Térmica estándar courier" },
      { key: "t80", hint: "Impresora de tickets" },
      { key: "a4", hint: "Impresora normal, varias por hoja" },
    ]);
  });
  it("coincide bloque a bloque y campo a campo con las plantillas de prueba", () => {
    for (const tipo of TIPOS) {
      const t = tpl(tipo);
      expect(t.config.blocks.map((b) => b.id)).toEqual(Object.keys(LABEL_BLOCK_CATALOG[tipo]));
      for (const b of t.config.blocks) expect(Object.keys(b.fields)).toEqual(LABEL_BLOCK_CATALOG[tipo][b.id].fields.map((f) => f.key));
    }
  });
  it("cada título editable es de un bloque del catálogo", () => {
    for (const tipo of TIPOS) {
      for (const key of Object.keys(DEFAULT_TITLES[tipo])) expect(LABEL_BLOCK_CATALOG[tipo][key.split(".")[0]]).toBeDefined();
    }
  });
  it("un id que el catálogo no conoce no tiene nombre, aunque se llame como algo de Object", () => {
    expect(LABEL_BLOCK_CATALOG.picking["zz-nuevo"]).toBeUndefined();
    expect(LABEL_BLOCK_CATALOG.despacho["constructor"]).toBeUndefined();
    expect(LABEL_BLOCK_CATALOG.picking["toString"]).toBeUndefined();
  });
});

describe("editorStateFrom", () => {
  it("variantes por courier y logos de las tiendas", () => {
    const s = seed();
    expect(s.variants["c-shalom"].id).toBe("v1");
    expect(s.logos).toEqual({ "s-kunca": "https://cdn.test/k.png", "s-livii": null });
    expect(templateOf(s, { tab: "despacho", courierId: "c-olva" })).toBeNull();
    expect(withTemplate(s, { tab: "despacho", courierId: "c-olva" }, (t) => toggleBlock(t, "rem"))).toBe(s);
  });
  it("picking, General, medidas y a qué plantilla apunta cada destino", () => {
    const sizes = [{ id: "u1", nombre: "Rollo", ancho_mm: 50, alto_mm: null }];
    const s = editorStateFrom(templatesResponseFixture({ paper_sizes: sizes }), []);
    expect(s).toMatchObject({ picking: { id: "t-picking" }, general: { id: "t-despacho" }, variants: {}, paperSizes: sizes, logos: {} });
    expect(templateOf(s, P)).toBe(s.picking);
    expect(templateOf(s, { tab: "despacho", courierId: null })).toBe(s.general);
    expect(templateOf(s, { tab: "despacho", courierId: "constructor" })).toBeNull();
    expect(withTemplate(s, P, (t) => t)).toBe(s);
  });
  it("allTemplates: picking, General y variantes", () => {
    expect(allTemplates(seed()).map((t) => t.id)).toEqual(["t-picking", "t-despacho", "v1"]);
  });
});

describe("toTemplateInput", () => {
  it("limpia títulos, ordena requeridos y deja en cada campo propio solo lo de su tipo", () => {
    const base = tpl("despacho");
    const input = toTemplateInput({ ...base, config: { ...base.config,
      labels: { "dest.nombre": "  Para ", "dest.dni": "   " },
      required: { dest: ["telefono", "dni"], ident: [] },
      custom: [{ type: "text", text: "Hola", img_url: "data:image/png;base64,AA", field: "cobrar", style: "box", align: "center", cond: "all" }],
    } });
    expect(input.config.labels).toEqual({ "dest.nombre": "Para" });
    expect(input.config.required).toEqual({ dest: ["dni", "telefono"] });
    expect(input.config.custom).toEqual([{ type: "text", text: "Hola", style: "box", align: "center", cond: "all" }]);
    expect(Object.keys(input).sort()).toEqual(["a4_por_hoja", "config", "header_mode", "size"]);
  });
  it("imagen sin subir viaja sin img_url (ms-courier rechaza ''); un dato con título vacío lo conserva", () => {
    const base = tpl("picking");
    const input = toTemplateInput({ ...base, config: { ...base.config, custom: [
      { type: "img", img_url: "", img_size: "m", text: "x", label: "y", style: "", align: "left", cond: "cod" },
      { type: "data", field: "cobrar", label: "", text: "x", style: "dest", align: "center", cond: "paid" },
    ] } });
    expect(input.config.custom).toEqual([
      { type: "img", img_size: "m", style: "", align: "left", cond: "cod" },
      { type: "data", field: "cobrar", label: "", style: "dest", align: "center", cond: "paid" },
    ]);
    expect(Object.keys(input.config.custom[0]).sort()).toEqual(["align", "cond", "img_size", "style", "type"]);
  });
  it("bloques solo con id, on y fields; conserva los que el catálogo no conoce", () => {
    const base = withUnknown(tpl("picking"));
    const extra = { ...base, config: { ...base.config, blocks: base.config.blocks.map((b) => ({ ...b, name: "x" })) } };
    const blocks = toTemplateInput(extra).config.blocks;
    expect(blocks.every((b) => deepEqual(Object.keys(b).sort(), ["fields", "id", "on"]))).toBe(true);
    expect(blocks).toContainEqual(NUEVO);
  });
});

describe("deepEqual y sameTemplate", () => {
  it("objetos sin importar el orden de claves; arreglos en orden", () => {
    expect(deepEqual({ a: 1, b: [1, { c: null }] }, { b: [1, { c: null }], a: 1 })).toBe(true);
    expect(deepEqual([1, 2], [2, 1])).toBe(false);
    expect(deepEqual({ a: [] }, { a: {} })).toBe(false);
    expect(deepEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(deepEqual(null, {})).toBe(false);
  });
  it("sameTemplate compara lo que se guarda, no la identidad", () => {
    const other = tpl("despacho", { id: "otro", courier_id: "c-olva", is_default: false, updated_at: "2026-12-15T00:00:00Z" });
    expect(sameTemplate(tpl("despacho"), other)).toBe(true);
    expect(sameTemplate(tpl("despacho"), tpl("despacho", { size: "a4" }))).toBe(false);
  });
});

describe("isDirty", () => {
  it("prender y volver a apagar no es un cambio", () => {
    const saved = seed();
    const draft = withTemplate(saved, P, (t) => toggleField(t, "cliente", "dni"));
    expect(isDirty(draft, saved)).toBe(true);
    expect(isDirty(withTemplate(draft, P, (t) => toggleField(t, "cliente", "dni")), saved)).toBe(false);
  });
  it("título escrito y borrado, solo espacios u otro orden de claves no son cambios", () => {
    const saved = seed();
    expect(isDirty(withTemplate(saved, P, (t) => setTitle(setTitle(t, "cliente.nombre", "Para"), "cliente.nombre", "")), saved)).toBe(false);
    expect(isDirty(withTemplate(saved, P, (t) => setTitle(t, "cliente.nombre", "   ")), saved)).toBe(false);
    const reordered = withTemplate(saved, P, (t) => ({ ...t, config: { ...t.config, blocks: t.config.blocks.map((b) => ({ ...b, fields: Object.fromEntries(Object.entries(b.fields).reverse()) })) } }));
    expect(isDirty(reordered, saved)).toBe(false);
  });
  it("variante nueva, medida nueva o logo preparado son cambios", () => {
    const saved = seed();
    expect(isDirty({ ...saved, variants: { ...saved.variants, "c-olva": tpl("despacho", { courier_id: "c-olva" }) } }, saved)).toBe(true);
    expect(isDirty({ ...saved, paperSizes: [{ id: "nuevo-1", nombre: "Rollo", ancho_mm: 50, alto_mm: null }] }, saved)).toBe(true);
    expect(isDirty({ ...saved, logos: { ...saved.logos, "s-livii": "data:image/png;base64,AA" } }, saved)).toBe(true);
  });
  it("medidas en otro orden no son cambio; una medida editada o una variante quitada sí", () => {
    const a = { id: "u1", nombre: "A", ancho_mm: 50, alto_mm: 80 };
    const b = { id: "u2", nombre: "B", ancho_mm: 60, alto_mm: null };
    const saved = editorStateFrom(templatesResponseFixture({ paper_sizes: [a, b], variants: [tpl("despacho", { id: "v1", courier_id: "c-shalom" })] }), stores);
    expect(isDirty({ ...saved, paperSizes: [b, a] }, saved)).toBe(false);
    expect(isDirty({ ...saved, paperSizes: [a, { ...b, alto_mm: 90 }] }, saved)).toBe(true);
    expect(isDirty({ ...saved, variants: {} }, saved)).toBe(true);
    expect(isDirty(withTemplate(saved, { tab: "despacho", courierId: "c-shalom" }, (t) => setHeaderMode(t, "razon")), saved)).toBe(true);
  });
});

describe("replaceSize", () => {
  it("cambia la medida en cada plantilla que la usa y deja las demás", () => {
    let s = seed();
    s = withTemplate(s, P, (t) => setPaperSize(t, "nuevo-1"));
    s = withTemplate(s, { tab: "despacho", courierId: "c-shalom" }, (t) => setPaperSize(t, "nuevo-1"));
    const r = replaceSize(s, "nuevo-1", "uuid-1");
    expect(allTemplates(r).map((t) => t.size)).toEqual(["uuid-1", "10x15", "uuid-1"]);
    expect(r.general).toBe(s.general);
    expect(allTemplates(s).map((t) => t.size)).toEqual(["nuevo-1", "10x15", "nuevo-1"]);
    expect(replaceSize(r, "nuevo-9", "10x15")).toBe(r);
  });
});

describe("requeridos", () => {
  it("isRequired y blockHasRequired leen config.required", () => {
    const v = withRequired(tpl("despacho"), { dest: ["dni"], ident: [] });
    expect(isRequired(v, "dest", "dni")).toBe(true);
    expect(isRequired(v, "dest", "nombre")).toBe(false);
    expect(blockHasRequired(v, "dest")).toBe(true);
    expect(blockHasRequired(v, "ident")).toBe(false);
    expect(blockHasRequired(v, "constructor")).toBe(false);
  });
  it("un bloque con requeridos se imprime aunque esté apagado: el interruptor no lo cambia", () => {
    const v = withRequired(tpl("despacho"), { cobro: ["monto"] });   // cobro apagado por defecto
    expect(toggleBlock(v, "cobro")).toBe(v);
  });
});

describe("ediciones", () => {
  it("encender un campo enciende su bloque; no muta el original", () => {
    const off = toggleBlock(tpl("picking"), "cliente");
    const on = toggleField(off, "cliente", "dni");
    expect(block(on, "cliente")).toMatchObject({ on: true, fields: expect.objectContaining({ dni: true }) });
    expect(block(off, "cliente").on).toBe(false);
  });
  it("con el bloque apagado, tocar un campo encendido lo apaga y el bloque sigue apagado (mockup `togF`)", () => {
    const off = toggleBlock(tpl("picking"), "cliente");               // nombre sigue en true pero no se imprime
    const next = toggleField(off, "cliente", "nombre");
    expect(block(next, "cliente")).toEqual({ ...block(off, "cliente"), fields: { ...block(off, "cliente").fields, nombre: false } });
  });
  it("con el bloque apagado, encender un campo enciende el bloque y deja los demás campos como estaban", () => {
    const off = toggleBlock(tpl("picking"), "cliente");
    const next = toggleField(off, "cliente", "dni");
    expect(block(next, "cliente")).toEqual({ ...block(off, "cliente"), on: true, fields: { ...block(off, "cliente").fields, dni: true } });
  });
  it("no apaga un campo requerido ni un bloque con requeridos", () => {
    const base = tpl("despacho");
    const v = { ...base, config: { ...base.config, required: { dest: ["dni"] } } };
    expect(toggleField(v, "dest", "dni")).toBe(v);
    expect(toggleBlock(v, "dest")).toBe(v);
  });
  it("bloque que la plantilla no trae: sin cambio", () => {
    const t = tpl("picking");
    expect(toggleBlock(t, "zz")).toBe(t);
    expect(toggleField(t, "zz", "x")).toBe(t);
  });
  it("mueve bloques sin salirse", () => {
    const t = tpl("picking");
    expect(moveBlock(t, 0, -1)).toBe(t);
    expect(moveBlock(t, 0, 1).config.blocks.slice(0, 2).map((b) => b.id)).toEqual(["ident", "cab"]);
    expect(moveBlock(t, t.config.blocks.length - 1, 1)).toBe(t);
  });
  it("papel, hoja, encabezado, título y reglas sin mutar el original", () => {
    const t = tpl("picking");
    expect(setPaperSize(t, "a4").size).toBe("a4");
    expect(setA4PerSheet(t, 2).a4_por_hoja).toBe(2);
    expect(setHeaderMode(t, "ambos").header_mode).toBe("ambos");
    expect(setTitle(t, "nota.nota", " Obs ").config.labels).toEqual({ "nota.nota": " Obs " });
    expect(setOpt(t, "loc", "dpr").config.opts).toEqual({ hideZero: true, hideEmpty: true, loc: "dpr" });
    expect(t).toEqual(tpl("picking"));
  });
  it("un bloque que el catálogo no conoce se conserva con cada edición", () => {
    const t = withUnknown(tpl("picking"));
    const edits = [toggleBlock(t, "cab"), toggleField(t, "cliente", "dni"), moveBlock(t, 0, 1), setTitle(t, "nota.nota", "Obs"),
      setOpt(t, "hideZero", false), setPaperSize(t, "a4"), setA4PerSheet(t, 1), setHeaderMode(t, "razon")];
    for (const e of edits) expect(e.config.blocks).toContainEqual(NUEVO);
  });
  it("restaurar toma papel, hoja, encabezado y config del default; conserva identidad y requeridos forzados", () => {
    const base = tpl("despacho", { id: "v1", courier_id: "c-shalom", size: "a4", header_mode: "ambos" });
    const current = { ...base, config: { ...base.config, required: { cobro: ["monto"] } } };
    const defaults = toTemplateInput(tpl("despacho"));
    const r = restoredTemplate(current, defaults);
    expect(r).toMatchObject({ id: "v1", courier_id: "c-shalom", tipo: "despacho", size: "10x15", header_mode: "tienda" });
    expect(r.config.required).toEqual({ cobro: ["monto"] });
    expect(block(r, "cobro")).toMatchObject({ on: true, fields: expect.objectContaining({ monto: true }) });
  });
  it("restaurar borra títulos y campos propios y no comparte nada con el default", () => {
    const base = tpl("picking", { a4_por_hoja: 2, updated_at: "2026-12-01T00:00:00Z", is_default: false });
    const current = { ...base, config: { ...base.config, labels: { "nota.nota": "Obs" }, custom: [{ type: "text" as const, text: "Hola", style: "" as const, align: "left" as const, cond: "all" as const }] } };
    const defaults = toTemplateInput(tpl("picking"));
    const r = restoredTemplate(current, defaults);
    expect(r).toMatchObject({ a4_por_hoja: 4, updated_at: "2026-12-01T00:00:00Z", is_default: false });
    expect(r.config.labels).toEqual({});
    expect(r.config.custom).toEqual([]);
    expect(r.config.blocks).toEqual(defaults.config.blocks);
    expect(r.config.blocks[0]).not.toBe(defaults.config.blocks[0]);
    expect(r.config.blocks[0].fields).not.toBe(defaults.config.blocks[0].fields);
    expect(r.config.opts).not.toBe(defaults.config.opts);
  });
});

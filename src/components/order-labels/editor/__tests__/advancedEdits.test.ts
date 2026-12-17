import type { LabelTemplate } from "@/lib/order-labels/types";
import { editorStateFrom, withTemplate, toTemplateInput } from "../editorState";
import * as templateEdits from "../templateEdits";
import {
  makeVariant, setVariant, isRequired, blockHasRequired, toggleRequired,
  MAX_CUSTOM_FIELDS, CUSTOM_TEXT_MAX, newCustomField, addCustomField, updateCustomField, changeCustomFieldType, removeCustomField, insertVariable,
  paperSizeProblem, paperSizeProblemField, paperSizeInput, addPaperSize, updatePaperSize, removePaperSize, templatesUsingSize,
} from "../advancedEdits";
import * as advancedEdits from "../advancedEdits";
import { labelTemplateFixture as tpl, templatesResponseFixture } from "./fixtures";

beforeEach(() => jest.clearAllMocks());

const block = (t: LabelTemplate, id: string) => t.config.blocks.find((b) => b.id === id)!;
const G = { tab: "despacho", courierId: null } as const;
const seed = () => editorStateFrom(templatesResponseFixture(), []);

describe("variantes", () => {
  it("la variante es una copia del momento: editar la General después no la cambia", () => {
    let s = editorStateFrom(templatesResponseFixture(), []);
    s = withTemplate(s, G, (t) => ({ ...t, header_mode: "ambos" }));
    s = setVariant(s, "c-shalom", makeVariant(s.general, "c-shalom"));
    expect(s.variants["c-shalom"]).toMatchObject({ id: null, courier_id: "c-shalom", header_mode: "ambos", is_default: false });
    expect(s.variants["c-shalom"].config.required).toEqual({});
    s = withTemplate(s, G, (t) => ({ ...t, config: { ...t.config, blocks: t.config.blocks.map((b) => b.id === "rem" ? { ...b, on: false } : b) } }));
    expect(block(s.variants["c-shalom"], "rem").on).toBe(true);
    expect(setVariant(s, "c-shalom", null).variants).toEqual({});
  });
  it("makeVariant no comparte nada con la General, ni siquiera los requeridos, y no toca la original", () => {
    const general = { ...tpl("despacho", { updated_at: "2026-12-01T10:00:00Z" }), size: "nuevo-1" };
    const before = JSON.stringify(general);
    const v = makeVariant(general, "c-olva");
    expect(JSON.stringify(general)).toBe(before);
    expect(v).toMatchObject({ id: null, tipo: "despacho", courier_id: "c-olva", size: "nuevo-1", updated_at: null, is_default: false });
    expect(v.config).not.toBe(general.config);
    expect(v.config.blocks).not.toBe(general.config.blocks);
    expect(v.config.blocks[0]).not.toBe(general.config.blocks[0]);
    expect(v.config.blocks[0].fields).not.toBe(general.config.blocks[0].fields);
    expect(v.config.opts).not.toBe(general.config.opts);
    expect(makeVariant(withRequiredOn(general), "c-olva").config.required).toEqual({});
  });
  it("setVariant: quitar una que no existe, o poner la misma, devuelve el mismo estado; no toca a las demás", () => {
    const s = seed();
    expect(setVariant(s, "c-shalom", null)).toBe(s);
    const v = makeVariant(s.general, "c-shalom");
    const withOne = setVariant(s, "c-shalom", v);
    expect(setVariant(withOne, "c-shalom", v)).toBe(withOne);
    const two = setVariant(withOne, "c-olva", makeVariant(s.general, "c-olva"));
    expect(Object.keys(setVariant(two, "c-shalom", null).variants)).toEqual(["c-olva"]);
    expect(Object.keys(two.variants)).toEqual(["c-shalom", "c-olva"]);
    expect(s.variants).toEqual({});
  });
});

/** Marca `dest.telefono` como requerido a mano (sin pasar por el helper que se prueba). */
function withRequiredOn(t: LabelTemplate): LabelTemplate {
  return { ...t, config: { ...t.config, required: { dest: ["telefono"] } } };
}

describe("requeridos", () => {
  it("cerrar el candado fuerza campo y bloque; abrirlo deja el bloque encendido", () => {
    const off = tpl("despacho", { courier_id: "c-shalom" });            // cobro apagado y metodo apagado por defecto
    const locked = toggleRequired(off, "cobro", "metodo");
    expect(locked.config.required).toEqual({ cobro: ["metodo"] });
    expect(block(locked, "cobro")).toMatchObject({ on: true, fields: expect.objectContaining({ metodo: true }) });
    expect(blockHasRequired(locked, "cobro")).toBe(true);
    const unlocked = toggleRequired(locked, "cobro", "metodo");
    expect(unlocked.config.required).toEqual({});
    expect(block(unlocked, "cobro").on).toBe(true);
    expect(isRequired(unlocked, "cobro", "metodo")).toBe(false);
  });
  it("los requeridos quedan ordenados", () => {
    const t = toggleRequired(toggleRequired(tpl("despacho"), "dest", "telefono"), "dest", "dni");
    expect(t.config.required.dest).toEqual(["dni", "telefono"]);
  });
  it("abrir uno de dos deja el otro; no toca los otros bloques ni la plantilla de origen", () => {
    const base = toggleRequired(toggleRequired(toggleRequired(tpl("despacho"), "dest", "dni"), "dest", "telefono"), "cobro", "metodo");
    const before = JSON.stringify(base);
    const t = toggleRequired(base, "dest", "dni");
    expect(t.config.required).toEqual({ dest: ["telefono"], cobro: ["metodo"] });
    expect(block(t, "dest").fields.dni).toBe(true);   // el campo queda como estaba: el bloque no se toca al abrir
    expect(JSON.stringify(base)).toBe(before);
  });
  it("un bloque que la plantilla no trae no se puede cerrar; sí se puede quitar un requerido suelto", () => {
    const t = tpl("despacho");
    expect(toggleRequired(t, "no-existe", "x")).toBe(t);
    const stale = { ...t, config: { ...t.config, required: { "no-existe": ["x"] } } };
    expect(toggleRequired(stale, "no-existe", "x").config.required).toEqual({});
  });
  it("re-exporta isRequired y blockHasRequired de F3: una sola regla", () => {
    expect(advancedEdits.isRequired).toBe(templateEdits.isRequired);
    expect(advancedEdits.blockHasRequired).toBe(templateEdits.blockHasRequired);
  });
});

describe("campos propios", () => {
  it("agrega hasta 10", () => {
    let t = tpl("picking");
    for (let i = 0; i < 10; i++) t = addCustomField(t, "text");
    expect(t.config.custom).toHaveLength(10);
    expect(MAX_CUSTOM_FIELDS).toBe(10);
    expect(addCustomField(t, "img")).toBe(t);
  });
  it("valores iniciales y cambio de tipo que conserva lo escrito", () => {
    expect(newCustomField("data")).toEqual({ type: "data", field: "cobrar", style: "box", align: "center", cond: "all" });
    let t = addCustomField(tpl("picking"), "text");
    t = updateCustomField(t, 0, { text: "FRÁGIL" });
    t = changeCustomFieldType(changeCustomFieldType(t, 0, "img"), 0, "text");
    expect(t.config.custom[0]).toMatchObject({ type: "text", text: "FRÁGIL", img_size: "m" });
    expect(toTemplateInput(t).config.custom[0]).toEqual({ type: "text", text: "FRÁGIL", style: "box", align: "center", cond: "all" });
    expect(removeCustomField(t, 0).config.custom).toEqual([]);
  });
  it("los tres tipos nacen con lo suyo y nada más", () => {
    expect(newCustomField("text")).toEqual({ type: "text", text: "", style: "box", align: "center", cond: "all" });
    expect(newCustomField("img")).toEqual({ type: "img", img_size: "m", style: "box", align: "center", cond: "all" });
  });
  it("cambiar a dato completa el campo solo si falta; a imagen, el tamaño solo si falta", () => {
    let t = addCustomField(tpl("picking"), "text");
    t = changeCustomFieldType(t, 0, "data");
    expect(t.config.custom[0]).toMatchObject({ type: "data", field: "cobrar" });
    t = updateCustomField(t, 0, { field: "cliente", label: "Para" });
    t = changeCustomFieldType(changeCustomFieldType(t, 0, "text"), 0, "data");
    expect(t.config.custom[0]).toMatchObject({ field: "cliente", label: "Para" });
    t = updateCustomField(t, 0, { img_size: "l" });
    expect(changeCustomFieldType(t, 0, "img").config.custom[0].img_size).toBe("l");
  });
  it("sin cambio real, misma plantilla: mismo tipo, mismos valores o índice fuera de rango", () => {
    const t = addCustomField(addCustomField(tpl("picking"), "text"), "data");
    expect(changeCustomFieldType(t, 1, "data")).toBe(t);
    expect(updateCustomField(t, 1, { field: "cobrar", align: "center" })).toBe(t);
    for (const i of [-1, 2, 0.5, NaN]) {
      expect(updateCustomField(t, i, { text: "x" })).toBe(t);
      expect(changeCustomFieldType(t, i, "img")).toBe(t);
      expect(removeCustomField(t, i)).toBe(t);
    }
  });
  it("editar un campo no toca a los otros ni a la plantilla de origen", () => {
    const base = addCustomField(addCustomField(tpl("picking"), "text"), "img");
    const before = JSON.stringify(base);
    const t = updateCustomField(base, 1, { img_url: "https://cdn.test/a.png", img_size: "s" });
    expect(t.config.custom[0]).toBe(base.config.custom[0]);
    expect(t.config.custom[1]).toMatchObject({ img_url: "https://cdn.test/a.png", img_size: "s" });
    expect(removeCustomField(t, 0).config.custom).toEqual([t.config.custom[1]]);
    expect(JSON.stringify(base)).toBe(before);
  });
  it("insertar dato: en el cursor, reemplazando la selección, al final sin foco y nunca más de 120", () => {
    expect(insertVariable("Cobrar  con Yape", "cobrar", 7, 7)).toEqual({ text: "Cobrar {cobrar} con Yape", caret: 15 });
    expect(insertVariable("Cobrar XX", "cobrar", 7, 9)).toEqual({ text: "Cobrar {cobrar}", caret: 15 });
    expect(insertVariable("Hola ", "cliente", null, null)).toEqual({ text: "Hola {cliente}", caret: 14 });
    expect(insertVariable("x".repeat(115), "cobrar", null, null)).toBeNull();
  });
  it("insertar dato: el límite es 120 inclusive, la selección libera lugar y el cursor fuera de rango se acota", () => {
    expect(CUSTOM_TEXT_MAX).toBe(120);
    expect(insertVariable("x".repeat(112), "cobrar", null, null)?.text).toHaveLength(120);          // 112 + 8 = 120
    expect(insertVariable("x".repeat(113), "cobrar", null, null)).toBeNull();                       // 121
    expect(insertVariable("x".repeat(120), "cobrar", 0, 120)).toEqual({ text: "{cobrar}", caret: 8 });
    expect(insertVariable("abc", "dni", 99, 120)).toEqual({ text: "abc{dni}", caret: 8 });
    expect(insertVariable("abc", "dni", -4, -1)).toEqual({ text: "{dni}abc", caret: 5 });
    expect(insertVariable("", "dni", null, null)).toEqual({ text: "{dni}", caret: 5 });
    expect(insertVariable("abc", "dni", 1, null)).toEqual({ text: "a{dni}bc", caret: 6 });
  });
});

describe("medidas propias", () => {
  const form = (patch: Partial<Parameters<typeof paperSizeProblem>[0]>) => ({ nombre: "", ancho: "100", alto: "120", auto: false, ...patch });
  // Textos del mockup (`saveSize`); «Usa milímetros enteros.» cuando el valor está en rango pero no es entero (contratos §6.2).
  const ANCHO = "El ancho debe estar entre 40 y 210 mm.";
  const ALTO = "El alto debe estar entre 30 y 297 mm, o marca “Alto automático”.";
  const ENTEROS = "Usa milímetros enteros.";
  it.each([
    [{ nombre: "", ancho: "39", alto: "120", auto: false }, "El ancho debe estar entre 40 y 210 mm."],
    [{ nombre: "", ancho: "100.5", alto: "120", auto: false }, "Usa milímetros enteros."],
    [{ nombre: "", ancho: "100", alto: "", auto: false }, "El alto debe estar entre 30 y 297 mm, o marca “Alto automático”."],
    [{ nombre: "", ancho: "100", alto: "120.5", auto: false }, "Usa milímetros enteros."],
    [{ nombre: "", ancho: "100", alto: "", auto: true }, null],
    [{ nombre: "", ancho: "210", alto: "297", auto: false }, null],
  ])("%j → %p", (f, expected) => expect(paperSizeProblem(f)).toBe(expected));
  it("fuera de rango (o sin número) avisa el rango; en rango pero sin ser un entero escrito con dígitos, «Usa milímetros enteros.»", () => {
    for (const ancho of ["", " ", "abc", "-100", "100,5", "39", "211", "0", "39.5", "210.5", "99999999999999999999"]) {
      expect([ancho, paperSizeProblem(form({ ancho })), paperSizeProblemField(form({ ancho }))]).toEqual([ancho, ANCHO, "ancho"]);
    }
    for (const ancho of ["40.5", "100.5", "100.0", "1e2", "+100", "0x64"]) {
      expect([ancho, paperSizeProblem(form({ ancho })), paperSizeProblemField(form({ ancho }))]).toEqual([ancho, ENTEROS, "ancho"]);
    }
    for (const alto of ["", "29", "298", "-50", "12,5", "x", "29.5"]) {
      expect([alto, paperSizeProblem(form({ alto })), paperSizeProblemField(form({ alto }))]).toEqual([alto, ALTO, "alto"]);
    }
    for (const alto of ["120.0", "120.5", "1e2"]) {
      expect([alto, paperSizeProblem(form({ alto })), paperSizeProblemField(form({ alto }))]).toEqual([alto, ENTEROS, "alto"]);
    }
    for (const ancho of ["40", "210", " 100 ", "0100"]) expect([ancho, paperSizeProblem(form({ ancho }))]).toEqual([ancho, null]);
    for (const alto of ["30", "297", " 120 "]) expect([alto, paperSizeProblem(form({ alto }))]).toEqual([alto, null]);
  });
  it("el ancho se revisa entero antes que el alto", () => {
    expect(paperSizeProblem(form({ ancho: "100.5", alto: "5" }))).toBe(ENTEROS);
    expect(paperSizeProblemField(form({ ancho: "100.5", alto: "5" }))).toBe("ancho");
  });
  it("con «Alto automático» el alto escrito no cuenta; el ancho se revisa primero", () => {
    expect(paperSizeProblem(form({ auto: true, alto: "abc" }))).toBeNull();
    expect(paperSizeProblem(form({ ancho: "5", alto: "5" }))).toBe(ANCHO);
  });
  it("el nombre se recorta y no pasa de 60 caracteres (contratos §6.2)", () => {
    expect(paperSizeProblem(form({ nombre: "a".repeat(60) }))).toBeNull();
    expect(paperSizeProblem(form({ nombre: `  ${"a".repeat(60)}  ` }))).toBeNull();
    expect(paperSizeProblem(form({ nombre: "a".repeat(61) }))).toBe("El nombre no puede tener más de 60 caracteres.");
  });
  it("paperSizeProblemField dice qué campo tiene el primer problema (el mismo que cuenta paperSizeProblem)", () => {
    expect(paperSizeProblemField(form({}))).toBeNull();
    expect(paperSizeProblemField(form({ ancho: "39" }))).toBe("ancho");
    expect(paperSizeProblemField(form({ alto: "" }))).toBe("alto");
    expect(paperSizeProblemField(form({ auto: true, alto: "abc" }))).toBeNull();
    expect(paperSizeProblemField(form({ nombre: "a".repeat(61) }))).toBe("nombre");
    // El ancho se revisa primero, luego el alto y al final el nombre.
    expect(paperSizeProblemField(form({ ancho: "5", alto: "5", nombre: "a".repeat(61) }))).toBe("ancho");
    expect(paperSizeProblemField(form({ alto: "5", nombre: "a".repeat(61) }))).toBe("alto");
  });
  it("nombre por defecto", () => {
    expect(paperSizeInput({ nombre: " ", ancho: "100", alto: "120", auto: false })).toEqual({ nombre: "10 × 12 cm", ancho_mm: 100, alto_mm: 120 });
    expect(paperSizeInput({ nombre: "", ancho: "50", alto: "80", auto: true })).toEqual({ nombre: "5 × continuo", ancho_mm: 50, alto_mm: null });
  });
  it("la medida sale en números, recortada y con el nombre que escribió el usuario", () => {
    expect(paperSizeInput({ nombre: "  Olva grande ", ancho: " 105 ", alto: " 45 ", auto: false })).toEqual({ nombre: "Olva grande", ancho_mm: 105, alto_mm: 45 });
    expect(paperSizeInput({ nombre: "", ancho: "105", alto: "45", auto: false }).nombre).toBe("10.5 × 4.5 cm");
    expect(paperSizeInput({ nombre: "Rollo", ancho: "80", alto: "abc", auto: true })).toEqual({ nombre: "Rollo", ancho_mm: 80, alto_mm: null });
  });
  it("agregar la elige; borrar pasa a 10x15 todo lo que la usaba", () => {
    let s = editorStateFrom(templatesResponseFixture({ variants: [tpl("despacho", { courier_id: "c-shalom" })] }), []);
    const added = addPaperSize(s, { nombre: "Olva", ancho_mm: 100, alto_mm: 120 }, { tab: "picking" });
    expect(added.id).toBe("nuevo-1");
    s = withTemplate(added.state, { tab: "despacho", courierId: "c-shalom" }, (t) => ({ ...t, size: added.id }));
    expect(s.picking.size).toBe("nuevo-1");
    expect(templatesUsingSize(s, "nuevo-1")).toBe(2);
    expect(addPaperSize(s, { nombre: "Otra", ancho_mm: 60, alto_mm: null }, { tab: "picking" }).id).toBe("nuevo-2");
    const removed = removePaperSize(s, "nuevo-1");
    expect([removed.picking.size, removed.variants["c-shalom"].size]).toEqual(["10x15", "10x15"]);
    expect(removed.paperSizes).toEqual([]);
  });
  it("agregar: la lista guarda id + datos, elige la medida en el destino pedido y no toca el resto", () => {
    const s = editorStateFrom(templatesResponseFixture({ variants: [tpl("despacho", { courier_id: "c-shalom" })] }), []);
    const before = JSON.stringify(s);
    const a = addPaperSize(s, { nombre: "Olva", ancho_mm: 100, alto_mm: 120 }, { tab: "despacho", courierId: "c-shalom" });
    expect(a.state.paperSizes).toEqual([{ id: "nuevo-1", nombre: "Olva", ancho_mm: 100, alto_mm: 120 }]);
    expect(a.state.variants["c-shalom"].size).toBe("nuevo-1");
    expect(a.state.picking).toBe(s.picking);
    expect(a.state.general).toBe(s.general);
    const g = addPaperSize(s, { nombre: "G", ancho_mm: 60, alto_mm: null }, { tab: "despacho", courierId: null });
    expect(g.state.general.size).toBe("nuevo-1");
    expect(g.state.variants["c-shalom"]).toBe(s.variants["c-shalom"]);
    expect(JSON.stringify(s)).toBe(before);
  });
  it("agregar: un `id` suelto en la medida no pisa el id provisorio", () => {
    const s = seed();
    const stray = { id: "intruso", nombre: "Olva", ancho_mm: 100, alto_mm: 120 } as Parameters<typeof addPaperSize>[1];
    const a = addPaperSize(s, stray, { tab: "picking" });
    expect(a.id).toBe("nuevo-1");
    expect(a.state.paperSizes).toEqual([{ id: "nuevo-1", nombre: "Olva", ancho_mm: 100, alto_mm: 120 }]);
    expect(a.state.picking.size).toBe("nuevo-1");
  });
  it("editar: un `id` suelto en la medida no cambia el id de la que se edita", () => {
    const s = editorStateFrom(templatesResponseFixture({ paper_sizes: [{ id: "m1", nombre: "Uno", ancho_mm: 100, alto_mm: 100 }] }), []);
    const stray = { id: "intruso", nombre: "Uno B", ancho_mm: 110, alto_mm: null } as Parameters<typeof updatePaperSize>[2];
    expect(updatePaperSize(s, "m1", stray).paperSizes).toEqual([{ id: "m1", nombre: "Uno B", ancho_mm: 110, alto_mm: null }]);
  });
  it("agregar para un courier sin variante agrega la medida y no inventa la variante", () => {
    const s = seed();
    const a = addPaperSize(s, { nombre: "Olva", ancho_mm: 100, alto_mm: 120 }, { tab: "despacho", courierId: "c-olva" });
    expect(a.state.paperSizes).toHaveLength(1);
    expect(a.state.variants).toEqual({});
  });
  it("el número del id sigue al mayor usado, ignora medidas reales y no se repite", () => {
    const sizes = [
      { id: "nuevo-3", nombre: "A", ancho_mm: 100, alto_mm: 100 },
      { id: "6f1c-uuid", nombre: "Real", ancho_mm: 100, alto_mm: 100 },
      { id: "nuevo-x", nombre: "Rara", ancho_mm: 100, alto_mm: 100 },
      { id: "nuevo-1", nombre: "B", ancho_mm: 100, alto_mm: 100 },
    ];
    const s = editorStateFrom(templatesResponseFixture({ paper_sizes: sizes }), []);
    const a = addPaperSize(s, { nombre: "C", ancho_mm: 60, alto_mm: null }, { tab: "picking" });
    expect(a.id).toBe("nuevo-4");
    expect(a.state.paperSizes.map((p) => p.id)).toEqual(["nuevo-3", "6f1c-uuid", "nuevo-x", "nuevo-1", "nuevo-4"]);
    expect(addPaperSize(editorStateFrom(templatesResponseFixture({ paper_sizes: sizes.slice(1, 3) }), []), sizes[0], { tab: "picking" }).id).toBe("nuevo-1");
  });
  it("editar cambia solo esa medida (mismo id); sin cambio real o con un id que no existe, el mismo estado", () => {
    let s = editorStateFrom(templatesResponseFixture({ paper_sizes: [
      { id: "m1", nombre: "Uno", ancho_mm: 100, alto_mm: 100 }, { id: "m2", nombre: "Dos", ancho_mm: 80, alto_mm: null },
    ] }), []);
    s = withTemplate(s, { tab: "picking" }, (t) => ({ ...t, size: "m1" }));
    const u = updatePaperSize(s, "m1", { nombre: "Uno B", ancho_mm: 110, alto_mm: null });
    expect(u.paperSizes).toEqual([{ id: "m1", nombre: "Uno B", ancho_mm: 110, alto_mm: null }, s.paperSizes[1]]);
    expect(u.paperSizes[1]).toBe(s.paperSizes[1]);
    expect(u.picking.size).toBe("m1");
    expect(s.paperSizes[0].nombre).toBe("Uno");
    expect(updatePaperSize(s, "m1", { nombre: "Uno", ancho_mm: 100, alto_mm: 100 })).toBe(s);
    expect(updatePaperSize(s, "zzz", { nombre: "X", ancho_mm: 100, alto_mm: 100 })).toBe(s);
  });
  it("borrar una medida que nadie usa solo la saca de la lista; una que no es propia no toca nada", () => {
    let s = editorStateFrom(templatesResponseFixture({ paper_sizes: [
      { id: "m1", nombre: "Uno", ancho_mm: 100, alto_mm: 100 }, { id: "m2", nombre: "Dos", ancho_mm: 80, alto_mm: null },
    ] }), []);
    s = withTemplate(s, { tab: "picking" }, (t) => ({ ...t, size: "m2" }));
    expect(templatesUsingSize(s, "m1")).toBe(0);
    const r = removePaperSize(s, "m1");
    expect(r.paperSizes.map((p) => p.id)).toEqual(["m2"]);
    expect(r.picking).toBe(s.picking);
    expect(r.general).toBe(s.general);
    expect(removePaperSize(s, "zzz")).toBe(s);
    expect(removePaperSize(withTemplate(s, { tab: "picking" }, (t) => ({ ...t, size: "10x10" })), "10x10").picking.size).toBe("10x10");
  });
});

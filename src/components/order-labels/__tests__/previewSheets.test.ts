/**
 * FEAT-40 F3 — `previewSheets`: las hojas de la vista previa (mockup `preview` + `a4Wrap`) con el documento de F2.
 */
import { labelDocument } from "@/lib/order-labels/document";
import type { LabelSize } from "@/lib/order-labels/sizes";
import { numberSheets, previewSheets, type PreviewSheet } from "../previewSheets";

jest.mock("@/lib/order-labels/document", () => ({
  labelDocument: jest.fn((labels: string[]) => `<html>${labels.join("")}</html>`),
}));

const size: LabelSize = { w_mm: 100, h_mm: 150, font_pt: 8.2, pad_mm: 4 };

beforeEach(() => jest.clearAllMocks());

it("A4 de 4 por hoja con 5 etiquetas → 2 hojas", () => {
  const r = previewSheets({ size: "a4", a4_por_hoja: 4 }, size, ["a", "b", "c", "d", "e"], "t");
  expect(r.sheets.map((s) => s.caption)).toEqual(["Hoja A4 1 · 4 por hoja", "Hoja A4 2 · 4 por hoja"]);
  expect(r.sheets[1].html).toBe("<html>e</html>");
  expect(r.sheetMm).toEqual({ w: 210, h: 297 });
});

it("A4: un documento de F2 por hoja, con la plantilla, la medida y el título", () => {
  const template = { size: "a4", a4_por_hoja: 2 } as const;
  const r = previewSheets(template, size, ["a", "b", "c"], "Vista previa · ORD-1");
  expect(r.sheets).toEqual([
    { html: "<html>ab</html>", caption: "Hoja A4 1 · 2 por hoja" },
    { html: "<html>c</html>", caption: "Hoja A4 2 · 2 por hoja" },
  ]);
  expect(labelDocument).toHaveBeenNthCalledWith(1, ["a", "b"], template, size, "Vista previa · ORD-1");
  expect(labelDocument).toHaveBeenNthCalledWith(2, ["c"], template, size, "Vista previa · ORD-1");
});

it("térmica: una hoja por etiqueta, leyenda solo con continuación", () => {
  expect(previewSheets({ size: "10x15", a4_por_hoja: 4 }, size, ["a"], "t").sheets).toEqual([{ html: "<html>a</html>", caption: null }]);
  expect(previewSheets({ size: "10x15", a4_por_hoja: 4 }, size, ["a", "b"], "t").sheets.map((s) => s.caption)).toEqual(["Etiqueta 1/2", "Etiqueta 2/2"]);
  expect(previewSheets({ size: "t80", a4_por_hoja: 4 }, { ...size, w_mm: 72, h_mm: null }, ["a"], "t").sheetMm).toEqual({ w: 72, h: null });
});

it("medida propia: la hoja mide lo que la etiqueta", () => {
  const r = previewSheets({ size: "ps-1", a4_por_hoja: 4 }, { ...size, w_mm: 50, h_mm: 80 }, ["a"], "t");
  expect(r.sheetMm).toEqual({ w: 50, h: 80 });
  expect(labelDocument).toHaveBeenCalledWith(["a"], { size: "ps-1", a4_por_hoja: 4 }, { ...size, w_mm: 50, h_mm: 80 }, "t");
});

it("numberSheets (modal de impresión, mockup `${i+1} de ${all.length}`): «i de N» sobre las hojas de todos los lotes, también con una sola", () => {
  const sheet = (html: string, caption: string | null): PreviewSheet => ({ html, caption });
  const captions = (batches: PreviewSheet[][]) => batches.map((b) => b.map((s) => s.caption));
  expect(captions(numberSheets([[sheet("a", null)]]))).toEqual([["1 de 1"]]);
  const batches = [[sheet("a", "Etiqueta 1/2"), sheet("b", "Etiqueta 2/2")], [sheet("c", "Hoja A4 1 · 4 por hoja")]];
  const numbered = numberSheets(batches);
  expect(captions(numbered)).toEqual([["1 de 3", "2 de 3"], ["3 de 3"]]);
  // El documento de cada hoja no cambia, y las hojas de entrada tampoco.
  expect(numbered.flat().map((s) => s.html)).toEqual(["a", "b", "c"]);
  expect(batches[0][0].caption).toBe("Etiqueta 1/2");
  expect(numberSheets([])).toEqual([]);
});

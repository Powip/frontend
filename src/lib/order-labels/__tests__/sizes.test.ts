import { effectiveSize, labelSize, sizeGroupKey, sizeLabel, sizeName } from "@/lib/order-labels/sizes";
import type { LabelPaperSize } from "@/lib/order-labels/types";

const custom: LabelPaperSize[] = [
  { id: "ps-100x120", nombre: "Rollo 10 × 12", ancho_mm: 100, alto_mm: 120 },
  { id: "ps-50x80", nombre: "Rollo 5 × 8", ancho_mm: 50, alto_mm: 80 },
  { id: "ps-210", nombre: "Continuo A4", ancho_mm: 210, alto_mm: null },
];
const t = (size: string, a4_por_hoja: 1 | 2 | 4 = 4) => ({ size, a4_por_hoja });

it.each([
  ["10x10", 4, { w_mm: 100, h_mm: 100, font_pt: 7.4, pad_mm: 3.2 }],
  ["10x15", 4, { w_mm: 100, h_mm: 150, font_pt: 8.2, pad_mm: 4 }],
  ["t80", 4, { w_mm: 72, h_mm: null, font_pt: 8, pad_mm: 2 }],
  ["a4", 1, { w_mm: 190, h_mm: 277, font_pt: 11, pad_mm: 6 }],
  ["a4", 2, { w_mm: 190, h_mm: 138.5, font_pt: 9.4, pad_mm: 5 }],
  ["a4", 4, { w_mm: 95, h_mm: 138.5, font_pt: 7.8, pad_mm: 3.5 }],
  ["ps-100x120", 4, { w_mm: 100, h_mm: 120, font_pt: 8.2, pad_mm: 3.5 }],
  ["ps-50x80", 4, { w_mm: 50, h_mm: 80, font_pt: 5.5, pad_mm: 1.8 }],
  ["ps-210", 4, { w_mm: 210, h_mm: null, font_pt: 11, pad_mm: 6 }],
])("labelSize(%p, %p)", (size, n, expected) => expect(labelSize(t(size, n as 1 | 2 | 4), custom)).toEqual(expected));

it("una medida borrada vuelve a 10 × 15 (doc §10.3)", () => {
  expect(labelSize(t("ps-borrada"), custom)).toEqual(labelSize(t("10x15"), custom));
  expect(sizeName("ps-borrada", custom)).toBe("10 × 15 cm");
});
it("claves y nombres de grupo", () => {
  expect([sizeGroupKey(t("10x15")), sizeGroupKey(t("a4", 2)), sizeGroupKey(t("ps-50x80", 2))]).toEqual(["10x15", "a4:2", "ps-50x80"]);
  expect(["10x10", "10x15", "t80", "a4", "ps-50x80"].map((s) => sizeName(s, custom))).toEqual(["10 × 10 cm", "10 × 15 cm", "Ticket 80 mm", "A4", "Rollo 5 × 8"]);
  expect(sizeLabel(t("a4", 4), custom)).toBe("A4 · 4 por hoja");
  expect(sizeLabel(t("10x15"), custom)).toBe("10 × 15 cm");
});

describe("effectiveSize (ruling del preflight F2 #5)", () => {
  it.each(["10x10", "10x15", "t80", "a4"])("una medida de POWIP (%s) queda igual", (s) => {
    expect(effectiveSize(s, custom)).toBe(s);
    expect(effectiveSize(s, [])).toBe(s);
  });
  it("el id de una medida propia que existe queda igual", () => {
    expect(effectiveSize("ps-50x80", custom)).toBe("ps-50x80");
  });
  it("el id de una medida borrada (o con la lista vacía) vuelve a 10x15", () => {
    expect(effectiveSize("ps-borrada", custom)).toBe("10x15");
    expect(effectiveSize("ps-50x80", [])).toBe("10x15");
    expect(effectiveSize("", custom)).toBe("10x15");
  });
  it("una medida borrada y un 10x15 de verdad comparten grupo y nombre (un solo botón en F5)", () => {
    const borrada = { ...t("ps-borrada"), size: effectiveSize("ps-borrada", custom) };
    expect(sizeGroupKey(borrada)).toBe(sizeGroupKey(t("10x15")));
    expect(sizeName(borrada.size, custom)).toBe(sizeName("10x15", custom));
  });
});

describe("casos borde", () => {
  it("sizeLabel de A4 muestra las etiquetas por hoja de cada opción", () => {
    expect([1, 2, 4].map((n) => sizeLabel(t("a4", n as 1 | 2 | 4), custom))).toEqual(["A4 · 1 por hoja", "A4 · 2 por hoja", "A4 · 4 por hoja"]);
  });
  it("sizeLabel de una medida propia o borrada no menciona la hoja", () => {
    expect(sizeLabel(t("ps-100x120", 2), custom)).toBe("Rollo 10 × 12");
    expect(sizeLabel(t("ps-borrada", 2), custom)).toBe("10 × 15 cm");
  });
  it("a4_por_hoja solo cambia la clave y la medida de A4", () => {
    expect(sizeGroupKey(t("a4", 1))).toBe("a4:1");
    expect(sizeGroupKey(t("a4", 4))).toBe("a4:4");
    expect(sizeGroupKey(t("t80", 2))).toBe("t80");
    expect(labelSize(t("10x15", 1), custom)).toEqual(labelSize(t("10x15", 4), custom));
  });
  it("un a4_por_hoja inválido en runtime se trata como 1 (no rompe)", () => {
    const raro = { size: "a4", a4_por_hoja: 3 as unknown as 1 };
    expect(labelSize(raro, [])).toEqual(labelSize(t("a4", 1), []));
    expect(sizeGroupKey(raro)).toBe("a4:1");
    expect(sizeLabel(raro, [])).toBe("A4 · 1 por hoja");
  });
  it("un nombre heredado de Object («constructor», «toString») no cuenta como medida", () => {
    for (const s of ["constructor", "toString", "__proto__"]) {
      expect(effectiveSize(s, custom)).toBe("10x15");
      expect(labelSize(t(s), custom)).toEqual(labelSize(t("10x15"), custom));
      expect(sizeName(s, custom)).toBe("10 × 15 cm");
    }
  });
  it("devuelve objetos nuevos: mutar uno no cambia el siguiente", () => {
    const a = labelSize(t("10x15"), custom);
    a.font_pt = 99;
    expect(labelSize(t("10x15"), custom).font_pt).toBe(8.2);
  });
  it("medida propia: la letra sale del lado menor y se acota entre 5,5 y 11 pt; el margen entre 1,8 y 6 mm", () => {
    const m = (ancho_mm: number, alto_mm: number | null) => labelSize(t("x"), [{ id: "x", nombre: "x", ancho_mm, alto_mm }]);
    expect(m(40, 30)).toEqual({ w_mm: 40, h_mm: 30, font_pt: 5.5, pad_mm: 1.8 });      // piso de ambos
    expect(m(210, 297)).toEqual({ w_mm: 210, h_mm: 297, font_pt: 11, pad_mm: 6 });     // techo de ambos
    expect(m(120, 90)).toEqual({ w_mm: 120, h_mm: 90, font_pt: 7.38, pad_mm: 4.2 });   // lado menor = alto, 2 decimales
    expect(m(100, null)).toEqual({ w_mm: 100, h_mm: null, font_pt: 8.2, pad_mm: 3.5 }); // sin alto: usa el ancho
  });
});

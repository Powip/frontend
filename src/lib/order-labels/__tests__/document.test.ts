import { LABEL_CSS, labelDocument } from "@/lib/order-labels/document";
import { fullPart, renderLabel } from "@/lib/order-labels/renderer";
import { labelSize } from "@/lib/order-labels/sizes";
import { ORD_158663, defaultTemplate, parse, renderOrder } from "./fixtures";

const L = (n: string) => `<div class="lbl">${n}</div>`;
const doc = (labels: string[], size: string, a4_por_hoja: 1 | 2 | 4 = 4, paper = [{ id: "ps-100x120", nombre: "R", ancho_mm: 100, alto_mm: 120 }], title = "Etiquetas <de> picking") =>
  labelDocument(labels, { size, a4_por_hoja }, labelSize({ size, a4_por_hoja }, paper), title);

it("10 × 15: una página por etiqueta y @page exacto", () => {
  const html = doc([L("1"), L("2")], "10x15");
  expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
  expect(html).toContain("@page { size: 100mm 150mm; margin: 0; }");
  expect(parse(html).querySelectorAll("body > .pg")).toHaveLength(2);
  expect(html).toContain(".pg { width: 100mm; height: 150mm; }");
  expect(parse(html).title).toBe("Etiquetas <de> picking");
});
it("medida propia de 100 × 120 mm genera páginas de 100 × 120 mm (doc §10.2)", () => expect(doc([L("1")], "ps-100x120")).toContain("@page { size: 100mm 120mm; margin: 0; }"));
it("ticket y alto automático: sin size (lo decide el driver del rollo)", () => {
  const html = doc([L("1")], "t80");
  expect(html).toContain("@page { margin: 0; }");
  expect(html).not.toMatch(/size:\s*72mm/);
  expect(html).not.toMatch(/\.pg \{/);
  expect(parse(html).querySelectorAll("body > .pg")).toHaveLength(1);
});
it.each([[4, 2, 2, 2], [2, 1, 2, 3], [1, 1, 1, 5]])("A4 × %p: columnas %p, filas %p, %p hojas con 5 etiquetas", (n, cols, rows, sheets) => {
  const html = doc([1, 2, 3, 4, 5].map(String).map(L), "a4", n as 1 | 2 | 4);
  expect(html).toContain("@page { size: A4; margin: 0; }");
  const pages = parse(html).querySelectorAll("body > .pg.a4page");
  expect(pages).toHaveLength(sheets);
  expect(pages[0].getAttribute("style")).toBe(`grid-template-columns:repeat(${cols},1fr);grid-template-rows:repeat(${rows},1fr)`);
  expect(pages[sheets - 1].querySelectorAll(".slot")).toHaveLength(n);
});
it("CSS de etiqueta: sin px, sin margen en pantalla, con colores de impresión exactos, Arial y medidas fijas de imágenes", () => {
  expect(LABEL_CSS).not.toMatch(/\d(\.\d+)?px/);
  expect(LABEL_CSS).not.toContain("@media screen");
  for (const rule of ["html,body{margin:0;padding:0;background:#fff}", "print-color-adjust:exact", "-webkit-print-color-adjust:exact", "font-family:Arial,Helvetica,sans-serif", "box-sizing:border-box", "overflow-wrap:anywhere", ".lbl .lg{width:9mm;height:9mm", ".pg{break-after:page;page-break-after:always", ".pg:last-child{break-after:auto;page-break-after:auto}"]) {
    expect(LABEL_CSS).toContain(rule);
  }
});

describe("hojas A4", () => {
  it("las etiquetas van en orden, una por celda, y las celdas que sobran quedan vacías", () => {
    const pages = parse(doc([1, 2, 3, 4, 5].map(String).map(L), "a4", 4)).querySelectorAll("body > .pg.a4page");
    const slots = (i: number) => Array.from(pages[i].querySelectorAll(":scope > .slot")).map((s) => s.textContent);
    expect(slots(0)).toEqual(["1", "2", "3", "4"]);
    expect(slots(1)).toEqual(["5", "", "", ""]);
  });
  it("sin etiquetas no hay hojas", () => {
    expect(parse(doc([], "a4", 2)).querySelectorAll("body > .pg")).toHaveLength(0);
    expect(parse(doc([], "10x15")).querySelectorAll("body > .pg")).toHaveLength(0);
  });
  it("a4_por_hoja corrupto cuenta como 1 por hoja, igual que labelSize", () => {
    const html = labelDocument([L("1"), L("2")], { size: "a4", a4_por_hoja: 3 as never }, labelSize({ size: "a4", a4_por_hoja: 3 as never }, []), "t");
    const pages = parse(html).querySelectorAll("body > .pg.a4page");
    expect(pages).toHaveLength(2);
    expect(pages[0].getAttribute("style")).toBe("grid-template-columns:repeat(1,1fr);grid-template-rows:repeat(1,1fr)");
  });
  it("la hoja mide 210 × 297 mm con 10 mm de margen y la celda se marca en negro (no en gris)", () => {
    expect(LABEL_CSS).toContain(".a4page{background:#fff;box-sizing:border-box;padding:10mm;width:210mm;height:297mm;display:grid;gap:0}");
    expect(LABEL_CSS).toContain(".a4page .slot{outline:.2mm dashed #000;");
    expect(LABEL_CSS).not.toMatch(/#bbb/i);
  });
  it("las páginas A4 no llevan la regla .pg de ancho y alto del resto", () => {
    expect(doc([L("1")], "a4", 4)).not.toMatch(/\.pg \{/);
  });
});

describe("medidas", () => {
  it("decimales de una medida propia salen cortos y sin ceros", () => {
    const html = doc([L("1")], "ps-x", 4, [{ id: "ps-x", nombre: "X", ancho_mm: 57.5, alto_mm: 30.25 }]);
    expect(html).toContain("@page { size: 57.5mm 30.25mm; margin: 0; }");
    expect(html).toContain(".pg { width: 57.5mm; height: 30.25mm; }");
  });
  it("medida borrada: se imprime como 10 × 15 (la misma que labelSize)", () => {
    expect(doc([L("1")], "ps-borrada", 4, [])).toContain("@page { size: 100mm 150mm; margin: 0; }");
  });
  it("10 × 10 y A4 por hoja no se mezclan: cada documento trae un solo @page", () => {
    expect(doc([L("1")], "10x10").match(/@page/g)).toHaveLength(1);
    expect(doc([L("1")], "a4").match(/@page/g)).toHaveLength(1);
  });
});

describe("título", () => {
  it("se escapa: no puede cerrar el <title> ni inyectar nada", () => {
    const html = doc([L("1")], "10x15", 4, [], 'Pedidos </title><script>alert("x")</script> & "co"');
    const parsed = parse(html);
    expect(parsed.title).toBe('Pedidos </title><script>alert("x")</script> & "co"');
    expect(parsed.querySelectorAll("script")).toHaveLength(0);
    expect(html).not.toContain("<script>");
  });
});

describe("CSS de la etiqueta", () => {
  it("el documento lleva el CSS de etiqueta dentro de <style> y sin hojas externas", () => {
    const parsed = parse(doc([L("1")], "10x15"));
    expect(parsed.querySelector("head > style")?.textContent).toContain(LABEL_CSS);
    expect(parsed.querySelectorAll("link, script")).toHaveLength(0);
    expect(parsed.querySelector('meta[charset="utf-8"]')).not.toBeNull();
  });
  it("el Code128 va a la izquierda como en el mockup (la zona de silencio va dentro del SVG)", () => {
    expect(LABEL_CSS).toContain(".lbl .bc svg{display:block;max-width:100%}");
    expect(LABEL_CSS).not.toContain(".lbl .bc svg{display:block;margin:0 auto");
  });
  it("despacho: reglas del marco, grande, medio, dos columnas y pie del mockup", () => {
    for (const rule of [
      ".lbl.desp .frame{border:.6mm solid #000;border-radius:3mm;padding:1.6mm 2.6mm;display:flex;flex-direction:column;height:100%}",
      ".lbl.desp .b{border-bottom:.35mm solid #000}",
      ".lbl.desp .frame>.b:last-child{margin-top:auto;border-top:.35mm solid #000}",
      ".lbl.desp .big{font-size:1.65em;font-weight:700;line-height:1.1",
      ".lbl.desp .mid{font-size:1.2em;font-weight:700}",
      ".lbl.desp .grid2{display:grid;grid-template-columns:1fr 1fr}",
      ".lbl.desp .grid2>div+div{border-left:.35mm solid #000;padding-left:2mm}",
      ".lbl .ft{display:flex;justify-content:space-between;font-size:.74em;font-weight:700}",
    ]) expect(LABEL_CSS).toContain(rule);
  });
  it("nombres, direcciones, SKU e IMEI largos y sin espacios se parten dentro de la etiqueta", () => {
    // `.big` (nombre del destinatario), `.t2` (dirección), `.in` (producto y SKU), `.sr` (series/IMEI) y `.bt` (número bajo las barras)
    expect(LABEL_CSS).toContain(".lbl .big,.lbl .t2,.lbl .in,.lbl .sr,.lbl .bt{overflow-wrap:anywhere}");
    expect(LABEL_CSS).toContain(".lbl .sr{font-size:.78em}");
    // `.in` es hijo flex: sin min-width:0 el texto largo ensancharía la fila en vez de partirse
    expect(LABEL_CSS).toContain(".lbl .in{flex:1;min-width:0}");
  });
  it("logos e imágenes: en escala de grises y nunca más grandes que su caja", () => {
    expect(LABEL_CSS).toContain(".lbl .lg img{width:100%;height:100%;object-fit:contain;filter:grayscale(1) contrast(1.4)}");
    expect(LABEL_CSS).toMatch(/\.lbl img\{[^}]*max-width:100%[^}]*filter:grayscale\(1\)/);
  });
  it("el número de código de barras usa Arial, no una fuente que no se carga", () => {
    expect(LABEL_CSS).toContain(".lbl .bc .bt{font-family:Arial,Helvetica,sans-serif;font-size:.8em;margin-top:.3mm}");
    expect(LABEL_CSS).not.toMatch(/IBM Plex|monospace/i);
  });
  it("blanco y negro: ni un color que no sea blanco, negro o el gris punteado de las filas", () => {
    const colors = new Set(LABEL_CSS.match(/#[0-9a-f]{3,6}\b/gi)?.map((c) => c.toLowerCase()));
    expect([...colors].sort()).toEqual(["#000", "#888", "#fff"]);
  });
});

describe("etiquetas reales del renderer dentro del documento", () => {
  const size = labelSize({ size: "10x15", a4_por_hoja: 4 }, []);
  const classesOf = (tipo: "picking" | "despacho") => {
    const order = renderOrder(ORD_158663);
    const label = renderLabel(tipo, defaultTemplate(tipo), order, size, fullPart(order));
    const parsed = parse(labelDocument([label], { size: "10x15", a4_por_hoja: 4 }, size, "t"));
    expect(parsed.querySelectorAll("body > .pg > .lbl")).toHaveLength(1);
    const used = new Set<string>();
    parsed.querySelectorAll("body [class]").forEach((el) => el.classList.forEach((c) => used.add(c)));
    return used;
  };
  it.each(["picking", "despacho"] as const)("toda clase que usa la etiqueta de %s tiene regla en LABEL_CSS", (tipo) => {
    const used = classesOf(tipo);
    expect(used.size).toBeGreaterThan(8);
    const missing = [...used].filter((cls) => !new RegExp(`\\.${cls}(?![\\w-])`).test(LABEL_CSS));
    expect(missing).toEqual([]);
  });
});

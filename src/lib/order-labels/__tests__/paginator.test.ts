import { MAX_PAGES, paginateLabel } from "@/lib/order-labels/paginator";
import { fullPart, renderLabel } from "@/lib/order-labels/renderer";
import { labelSize } from "@/lib/order-labels/sizes";
import { ORD_155373, ORD_158663, ORD_158962, defaultTemplate, fakeMeasurer, parse, renderOrder, text } from "./fixtures";

const s = (size: string) => labelSize({ size, a4_por_hoja: 4 }, []);
const pick = defaultTemplate("picking");
const items = (n: number) => Array.from({ length: n }, (_, i) => ({ ...ORD_158663.items[0], nombre: `Producto ${i + 1}` }));

it("ORD-158663 en 10 × 15 entra en 1 etiqueta con una sola medición", () => {
  const m = fakeMeasurer(20);
  const r = paginateLabel("picking", pick, renderOrder(ORD_158663), s("10x15"), m);
  expect([r.pages.length, r.overflow, m.calls]).toEqual([1, false, 1]);
});
it("ORD-155373: 2 etiquetas (1/2 y 2/2) con totales en la 2 (doc §10.1)", () => {
  const r = paginateLabel("picking", pick, renderOrder(ORD_155373), s("10x15"), fakeMeasurer(6));
  expect(r.overflow).toBe(false);
  const [p1, p2] = r.pages.map(parse);
  expect(r.pages).toHaveLength(2);
  expect([p1.querySelectorAll(".it").length, p2.querySelectorAll(".it").length]).toEqual([5, 1]);
  expect(text(p1.querySelector(".cont"))).toBe("Continúa en etiqueta 2/2");
  expect(p1.querySelector('[data-blk="tot"]')).toBeNull();
  expect(p2.querySelector('[data-blk="tot"]')).not.toBeNull();
});
it("25 ítems en 10 × 10: más de 2 etiquetas, n/N en cada continuación y menos de 40 mediciones (doc §10.3)", () => {
  const m = fakeMeasurer(10);
  const r = paginateLabel("picking", pick, renderOrder({ ...ORD_158663, items: items(25), unidades: 25 }), s("10x10"), m);
  expect(r.pages).toHaveLength(4);
  expect(r.pages.slice(1).map((p) => text(parse(p).querySelector('[data-blk="cont-head"] .k')))).toEqual(["Continuación 2/4", "Continuación 3/4", "Continuación 4/4"]);
  expect(r.pages.map((p) => parse(p).querySelectorAll(".it").length).reduce((a, b) => a + b)).toBe(25);
  expect(m.calls).toBeLessThan(40);
});
it("si no entra ni en 6 etiquetas: una sola etiqueta marcada como «no entra»", () => {
  const r = paginateLabel("picking", pick, renderOrder({ ...ORD_158663, items: items(100) }), s("10x15"), fakeMeasurer(5));
  expect([r.pages.length, r.overflow]).toEqual([1, true]);
});
it("ticket de 80 mm con muchos ítems: no pagina ni mide (doc §10.3)", () => {
  const m = fakeMeasurer(1);
  const r = paginateLabel("picking", pick, renderOrder({ ...ORD_158663, items: items(40) }), s("t80"), m);
  expect([r.pages.length, r.overflow, m.calls]).toEqual([1, false, 0]);
});
it("despacho no se pagina pero avisa si no entra; sin alto no mide", () => {
  const desp = defaultTemplate("despacho");
  expect(paginateLabel("despacho", desp, renderOrder(ORD_158663), s("10x15"), { overflows: () => true })).toEqual({ pages: [expect.any(String)], overflow: true });
  const m = fakeMeasurer(0);
  expect(paginateLabel("despacho", desp, renderOrder(ORD_158663), s("t80"), m).overflow).toBe(false);
  expect(m.calls).toBe(0);
});
it("pedido sin ítems: 1 etiqueta", () =>
  expect(paginateLabel("picking", pick, renderOrder({ ...ORD_158663, items: [], unidades: 0 }), s("10x15"), fakeMeasurer(20)).pages).toHaveLength(1));

/* ---------- Casos borde agregados ---------- */

it("cada etiqueta es el renderLabel de su parte (el paginador no arma HTML)", () => {
  const order = renderOrder(ORD_155373);
  const size = s("10x15");
  const r = paginateLabel("picking", pick, order, size, fakeMeasurer(6));
  expect(r.pages).toEqual([
    renderLabel("picking", pick, order, size, { from: 0, to: 5, page: 1, pages: 2, last: false }),
    renderLabel("picking", pick, order, size, { from: 5, to: 6, page: 2, pages: 2, last: true }),
  ]);
});
it("lo que no entra sale como la etiqueta entera (todos los ítems), nunca recortada a una parte", () => {
  const order = renderOrder({ ...ORD_158663, items: items(100) });
  const r = paginateLabel("picking", pick, order, s("10x15"), fakeMeasurer(5));
  expect(r.pages).toEqual([renderLabel("picking", pick, order, s("10x15"), fullPart(order))]);
  expect(parse(r.pages[0]).querySelectorAll(".it")).toHaveLength(100);
});
it("un ítem que no entra ni solo en una continuación: «no entra», sin perder ítems ni colgarse", () => {
  const list = items(5).map((it, i) => (i === 2 ? { ...it, nombre: "Producto gigante" } : it));
  const base = fakeMeasurer(10);
  let calls = 0;
  const m = { overflows: (html: string) => { calls += 1; return html.includes("Producto gigante") || base.overflows(html); } };
  const r = paginateLabel("picking", pick, renderOrder({ ...ORD_158663, items: list, unidades: 5 }), s("10x15"), m);
  expect([r.pages.length, r.overflow]).toEqual([1, true]);
  expect(Array.from(parse(r.pages[0]).querySelectorAll(".it b")).map((b) => text(b))).toEqual(list.map((it) => it.nombre));
  expect(calls).toBeLessThan(60);
});
it("si la etiqueta 1 no entra ni sin productos: «no entra» en vez de cortarla en silencio", () => {
  const m = { overflows: (html: string) => html.includes('data-blk="cab"') };
  const r = paginateLabel("picking", pick, renderOrder(ORD_158962), s("10x15"), m);
  expect([r.pages.length, r.overflow]).toEqual([1, true]);
  expect(parse(r.pages[0]).querySelectorAll(".it")).toHaveLength(1);
});
it("la etiqueta 1 puede quedar solo con los datos del pedido si entra sin productos", () => {
  // Etiqueta 1: sin lugar para productos (ya con 1 desborda); la 2 lleva todo lo demás.
  const m = { overflows: (html: string) => (html.includes('data-blk="cab"') && html.includes('class="it"')) || html.split('class="it"').length - 1 > 3 };
  const r = paginateLabel("picking", pick, renderOrder(ORD_158663), s("10x15"), m);
  expect(r.overflow).toBe(false);
  expect(r.pages.map((p) => parse(p).querySelectorAll(".it").length)).toEqual([0, 3]);
  expect(text(parse(r.pages[0]).querySelector(".cont"))).toBe("Continúa en etiqueta 2/2");
});

it("MAX_PAGES se exporta para el aviso del modal: 6 etiquetas por pedido", () => {
  expect(MAX_PAGES).toBe(6);
});

import { fullPart, renderLabel } from "@/lib/order-labels/renderer";
import { labelSize } from "@/lib/order-labels/sizes";
import type { LabelTemplate, LabelTipo } from "@/lib/order-labels/types";
import { ORD_158663, ORD_155373, defaultTemplate, parse, renderOrder } from "./fixtures";

const size = labelSize({ size: "10x15", a4_por_hoja: 4 }, []);
const withSize = (t: LabelTemplate, id: string, s: "l" | "xl" | undefined): LabelTemplate => ({
  ...t, config: { ...t.config, blocks: t.config.blocks.map((b) => (b.id === id ? (s ? { ...b, size: s } : b) : b)) },
});
const html = (tipo: LabelTipo, t: LabelTemplate, o = ORD_158663) => { const ro = renderOrder(o); return renderLabel(tipo, t, ro, size, fullPart(ro)); };
const blockEl = (h: string, id: string) => parse(h).querySelector<HTMLElement>(`[data-blk="${id}"]`);

it("sin size: el HTML es el de siempre (sin data-sz)", () => {
  expect(html("despacho", defaultTemplate("despacho"))).not.toContain("data-sz");
  expect(html("picking", defaultTemplate("picking"))).not.toContain("data-sz");
});
it("despacho: Grande y Muy grande multiplican el tamaño del bloque (tracking y guía crecen)", () => {
  const base = html("despacho", defaultTemplate("despacho"));
  const l = html("despacho", withSize(defaultTemplate("despacho"), "ident", "l"));
  const xl = html("despacho", withSize(defaultTemplate("despacho"), "ident", "xl"));
  expect(blockEl(base, "ident")?.getAttribute("style")).toBeNull();
  expect(blockEl(l, "ident")?.getAttribute("style")).toBe("font-size:1.25em");
  expect(blockEl(l, "ident")?.getAttribute("data-sz")).toBe("l");
  expect(blockEl(xl, "ident")?.getAttribute("style")).toBe("font-size:1.5em");
  // el tracking sigue siendo un .t2 dentro del bloque: hereda el aumento
  const t2 = Array.from(blockEl(xl, "ident")?.querySelectorAll(".t2") ?? []).map((e) => e.textContent);
  expect(t2.some((x) => x?.includes("Tracking SH-998877"))).toBe(true);
  // los demás bloques no cambian
  expect(blockEl(xl, "dest")?.outerHTML).toBe(blockEl(base, "dest")?.outerHTML);
});
it("picking: bloques con font-size propio lo multiplican en vez de pisarlo", () => {
  const t = withSize(withSize(defaultTemplate("picking"), "cliente", "l"), "envio", "xl");
  const h = html("picking", t, ORD_155373);
  expect(blockEl(h, "cliente")?.getAttribute("style")).toBe("font-size:1.13em");
  expect(blockEl(h, "envio")?.getAttribute("style")).toBe("font-size:1.29em");
  expect(blockEl(h, "prod")?.getAttribute("data-sz")).toBeNull();
});
it("un size inválido o desconocido se ignora; un bloque apagado no sale", () => {
  const t = defaultTemplate("despacho");
  const bad = { ...t, config: { ...t.config, blocks: t.config.blocks.map((b) => (b.id === "ident" ? { ...b, size: "xxl" as never } : b)) } };
  expect(html("despacho", bad)).toBe(html("despacho", t));
  const off = { ...withSize(t, "cobro", "xl") };
  expect(html("despacho", off)).not.toContain("data-sz");
});

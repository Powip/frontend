import { buildLabelGroups } from "@/lib/order-labels/build";
import { labelSize } from "@/lib/order-labels/sizes";
import { ORD_155373, ORD_158663, ORD_158962, defaultTemplate, fakeMeasurer, renderOrder, shalomVariant, templatesResponse, withConfig } from "./fixtures";

const data = templatesResponse({ despacho: { general: defaultTemplate("despacho"), variants: [shalomVariant()] } });
const orders = [ORD_158663, ORD_155373, ORD_158962].map((o) => renderOrder(o));

/** requestAnimationFrame que responde al instante (jsdom lo trae); se restaura con `mockRestore()`. */
const instantRaf = () => jest.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { cb(0); return 0; });
const manyOrders = (n: number) => Array.from({ length: n }, (_, i) => renderOrder({ ...ORD_158663, id: `o-${i}` }));

describe("buildLabelGroups (FEAT-40 F2, contratos §8, doc §10.3)", () => {
  it("despacho con tamaños mixtos: un grupo por tamaño en orden de aparición", async () => {
    const groups = await buildLabelGroups("despacho", orders, data, fakeMeasurer(50));
    expect(groups.map((g) => [g.key, g.name, g.orderIds, g.labels.length])).toEqual([
      ["10x10", "10 × 10 cm", ["o-158663", "o-158962"], 2],
      ["10x15", "10 × 15 cm", ["o-155373"], 1],
    ]);
  });

  it("los pedidos que no entran quedan en overflowOrderIds", async () => {
    const groups = await buildLabelGroups("despacho", orders, data, { overflows: () => true });
    expect(groups.flatMap((g) => g.overflowOrderIds)).toEqual(["o-158663", "o-158962", "o-155373"]);
  });

  it("picking pagina dentro del grupo: las continuaciones suman etiquetas, no pedidos", async () => {
    const [g] = await buildLabelGroups("picking", [renderOrder(ORD_155373)], data, fakeMeasurer(6));
    expect([g.orderIds, g.labels.length]).toEqual([["o-155373"], 2]);
  });

  it("lote de 100 pedidos: cede el hilo cada 20 y avisa el progreso (doc §10.3)", async () => {
    const raf = instantRaf();
    const progress = jest.fn();
    await buildLabelGroups("picking", manyOrders(100), data, fakeMeasurer(50), progress);
    expect(raf).toHaveBeenCalledTimes(4);
    expect(progress.mock.calls).toEqual([[20, 100], [40, 100], [60, 100], [80, 100], [100, 100]]);
    raf.mockRestore();
  });

  /* ---------- Casos borde agregados ---------- */

  describe("agrupación", () => {
    it("dentro de cada grupo los pedidos siguen el orden de entrada; los grupos, el de primera aparición", async () => {
      const reversed = [ORD_158962, ORD_155373, ORD_158663].map((o) => renderOrder(o));
      const groups = await buildLabelGroups("despacho", reversed, data, fakeMeasurer(50));
      expect(groups.map((g) => [g.key, g.orderIds])).toEqual([
        ["10x10", ["o-158962", "o-158663"]],
        ["10x15", ["o-155373"]],
      ]);
    });

    it("cada grupo trae la primera plantilla del grupo y la medida de labelSize", async () => {
      const [g10, g15] = await buildLabelGroups("despacho", orders, data, fakeMeasurer(50));
      expect(g10.template).toBe(data.despacho.variants[0]);
      expect(g10.size).toEqual(labelSize(data.despacho.variants[0], data.paper_sizes));
      expect(g15.template).toBe(data.despacho.general);
      expect(g15.size).toEqual({ w_mm: 100, h_mm: 150, font_pt: 8.2, pad_mm: 4 });
    });

    it("cada pedido se imprime con SU plantilla aunque comparta grupo (group.template no manda)", async () => {
      const shalom10x15 = withConfig(shalomVariant({ size: "10x15" }), { labels: { "rem.tag": "SHALOM" } });
      const sameSize = templatesResponse({ despacho: { general: defaultTemplate("despacho"), variants: [shalom10x15] } });
      const groups = await buildLabelGroups("despacho", orders, sameSize, fakeMeasurer(50));
      expect(groups).toHaveLength(1);
      expect(groups[0].template).toBe(shalom10x15); // el primero es de Shalom: si se usara group.template, la General saldría con «SHALOM»
      expect(groups[0].orderIds).toEqual(["o-158663", "o-155373", "o-158962"]);
      expect(groups[0].labels.map((html) => html.includes("SHALOM"))).toEqual([true, false, true]);
    });

    it("picking: una sola plantilla, un solo grupo con todos los pedidos", async () => {
      const groups = await buildLabelGroups("picking", orders, data, fakeMeasurer(50));
      expect(groups.map((g) => [g.key, g.orderIds, g.labels.length])).toEqual([["10x15", ["o-158663", "o-155373", "o-158962"], 3]]);
    });

    it("medida propia borrada: cae en el grupo de 10 × 15 con los demás, no en un grupo aparte (ruling #5)", async () => {
      const dead = shalomVariant({ size: "ps-borrada" });
      const withDead = templatesResponse({ despacho: { general: defaultTemplate("despacho"), variants: [dead] } });
      const groups = await buildLabelGroups("despacho", orders, withDead, fakeMeasurer(50));
      expect(groups.map((g) => [g.key, g.name, g.orderIds])).toEqual([["10x15", "10 × 15 cm", ["o-158663", "o-155373", "o-158962"]]]);
      expect(groups[0].size).toEqual({ w_mm: 100, h_mm: 150, font_pt: 8.2, pad_mm: 4 });
    });

    it("medida propia que existe: grupo propio con su nombre y su medida", async () => {
      const own = shalomVariant({ size: "ps-100x120" });
      const withOwn = templatesResponse({ despacho: { general: defaultTemplate("despacho"), variants: [own] } });
      const groups = await buildLabelGroups("despacho", orders, withOwn, fakeMeasurer(50));
      expect(groups.map((g) => [g.key, g.name, g.size.h_mm, g.orderIds])).toEqual([
        ["ps-100x120", "Rollo 10 × 12", 120, ["o-158663", "o-158962"]],
        ["10x15", "10 × 15 cm", 150, ["o-155373"]],
      ]);
    });

    it("A4 con distinto «por hoja» forma grupos distintos, con el nombre «A4 · N por hoja»", async () => {
      const a4x2 = shalomVariant({ size: "a4", a4_por_hoja: 2 });
      const a4x4 = defaultTemplate("despacho", { size: "a4", a4_por_hoja: 4 });
      const a4 = templatesResponse({ despacho: { general: a4x4, variants: [a4x2] } });
      const groups = await buildLabelGroups("despacho", orders, a4, fakeMeasurer(50));
      expect(groups.map((g) => [g.key, g.name, g.orderIds])).toEqual([
        ["a4:2", "A4 · 2 por hoja", ["o-158663", "o-158962"]],
        ["a4:4", "A4 · 4 por hoja", ["o-155373"]],
      ]);
    });

    it("sin pedidos: ningún grupo y el progreso cierra en 0 de 0", async () => {
      const progress = jest.fn();
      expect(await buildLabelGroups("despacho", [], data, fakeMeasurer(50), progress)).toEqual([]);
      expect(progress.mock.calls).toEqual([[0, 0]]);
    });
  });

  describe("pedidos que no entran", () => {
    it("siguen en su grupo (orderIds y labels) y además figuran en overflowOrderIds", async () => {
      const measurer = { overflows: (html: string) => html.includes("ORD-155373") };
      const groups = await buildLabelGroups("despacho", orders, data, measurer);
      expect(groups.map((g) => [g.key, g.orderIds, g.overflowOrderIds, g.labels.length])).toEqual([
        ["10x10", ["o-158663", "o-158962"], [], 2],
        ["10x15", ["o-155373"], ["o-155373"], 1],
      ]);
    });

    it("picking que no entra ni en 6 etiquetas: una sola etiqueta marcada, nunca se pierde el pedido", async () => {
      const [g] = await buildLabelGroups("picking", [renderOrder(ORD_155373)], data, fakeMeasurer(0));
      expect([g.orderIds, g.overflowOrderIds, g.labels.length]).toEqual([["o-155373"], ["o-155373"], 1]);
    });
  });

  describe("medidor y progreso", () => {
    it("usa el medidor que recibe y no lo desecha (no lo creó)", async () => {
      const dispose = jest.fn();
      const measurer = Object.assign(fakeMeasurer(50), { dispose });
      await buildLabelGroups("picking", orders, data, measurer);
      expect(measurer.calls).toBe(3); // una medición por pedido que entra entero
      expect(dispose).not.toHaveBeenCalled();
    });

    it("lote de 20 o menos: no cede el hilo y avisa solo al final", async () => {
      const raf = instantRaf();
      const progress = jest.fn();
      await buildLabelGroups("picking", manyOrders(20), data, fakeMeasurer(50), progress);
      expect(raf).not.toHaveBeenCalled();
      expect(progress.mock.calls).toEqual([[20, 20]]);
      raf.mockRestore();
    });

    it("lote de 21: cede una vez, tras los primeros 20", async () => {
      const raf = instantRaf();
      const progress = jest.fn();
      await buildLabelGroups("picking", manyOrders(21), data, fakeMeasurer(50), progress);
      expect(raf).toHaveBeenCalledTimes(1);
      expect(progress.mock.calls).toEqual([[20, 21], [21, 21]]);
      raf.mockRestore();
    });

    it("sin requestAnimationFrame cede el hilo con setTimeout(0)", async () => {
      const original = Object.getOwnPropertyDescriptor(window, "requestAnimationFrame");
      Object.defineProperty(window, "requestAnimationFrame", { value: undefined, configurable: true, writable: true });
      const timeout = jest.spyOn(window, "setTimeout");
      try {
        const groups = await buildLabelGroups("picking", manyOrders(41), data, fakeMeasurer(50));
        expect(groups[0].orderIds).toHaveLength(41);
        expect(timeout.mock.calls.filter(([, ms]) => ms === 0)).toHaveLength(2);
      } finally {
        timeout.mockRestore();
        if (original) Object.defineProperty(window, "requestAnimationFrame", original);
        else delete (window as { requestAnimationFrame?: unknown }).requestAnimationFrame;
      }
    });

    it("el orden de los pedidos se conserva al ceder el hilo", async () => {
      const raf = instantRaf();
      const many = manyOrders(45);
      const [g] = await buildLabelGroups("picking", many, data, fakeMeasurer(50));
      expect(g.orderIds).toEqual(many.map((o) => o.id));
      raf.mockRestore();
    });
  });
});

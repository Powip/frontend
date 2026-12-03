import {
  costInputValue,
  costSourceText,
  editedCarrierCosts,
  effectiveCostCents,
  guideCostTotals,
  invalidCostOrderIds,
  parseSoles,
} from "../guideCostForm";
import type { GuideEstimate, GuideOrderEstimate } from "@/features/shipping/types";

const est = (orderId: string, patch: Partial<GuideOrderEstimate> = {}): GuideOrderEstimate => ({
  orderId, status: "OK", cents: 800, source: "TARIFA", label: "Lima S/ 8.00", tariffId: "t1", operatorCents: null, chargedCents: 1000, ...patch,
});
const selected = (orders: GuideOrderEstimate[]): GuideEstimate["selected"] => ({
  courierId: "c1", tariff: null, needsTripAmount: false, tripCents: null, orders, served: orders.length, total: orders.length,
  totals: { estimatedCents: 0, operatorCents: 0, chargedCents: 0, marginCents: 0, missing: 0 },
});

/** FEAT-39 T2 — costo por pedido en «Generar guía»: estimado de la ficha, editable, y totales con margen. */
describe("guideCostForm", () => {
  it("parseSoles: vacío, montos con coma o punto y hasta 2 decimales", () => {
    expect(parseSoles("")).toBeNull();
    expect(parseSoles(" 8,5 ")).toBe(8.5);
    expect(parseSoles("12.34")).toBe(12.34);
    expect(parseSoles("12.345")).toBe("invalid");
    expect(parseSoles("-1")).toBe("invalid");
    expect(parseSoles("abc")).toBe("invalid");
  });

  it("el input muestra lo escrito o el estimado; solo lo editado viaja en el pedido", () => {
    const edited = { o2: "9.90", o3: "" };
    expect(costInputValue(edited, est("o1"), "o1")).toBe("8.00");
    expect(costInputValue(edited, est("o2"), "o2")).toBe("9.90");
    expect(costInputValue({}, est("o4", { status: "SIN_TARIFA", cents: null, source: null }), "o4")).toBe("");
    expect(editedCarrierCosts(edited, ["o1", "o2", "o3"])).toEqual({ o2: 9.9 });
    expect(invalidCostOrderIds({ o1: "1.234" }, ["o1"])).toEqual(["o1"]);
    // Vaciado: vuelve al estimado (se ve vacío con el estimado de placeholder) y no viaja.
    expect(costInputValue(edited, est("o3"), "o3")).toBe("");
    expect(effectiveCostCents(edited, est("o3"), "o3")).toBe(800);
    expect(costSourceText(edited, est("o3"), "o3")).toBe("Tarifa · Lima S/ 8.00");
  });

  it("totales: cobrado, costo (escrito ?? estimado), operador, margen y pedidos sin costo", () => {
    const sel = selected([est("o1", { operatorCents: 250 }), est("o2"), est("o3", { status: "NO_ATIENDE", cents: null, source: null, chargedCents: 2000 })]);
    expect(guideCostTotals({ o2: "12" }, sel, ["o1", "o2", "o3"])).toEqual({
      chargedCents: 4000, costCents: 2000, operatorCents: 250, marginCents: 1750, missing: 1,
    });
    expect(guideCostTotals({}, null, ["o1"])).toEqual({ chargedCents: 0, costCents: 0, operatorCents: 0, marginCents: 0, missing: 1 });
  });

  it("texto de la fuente", () => {
    expect(costSourceText({}, est("o1"), "o1")).toBe("Tarifa · Lima S/ 8.00");
    expect(costSourceText({ o1: "5" }, est("o1"), "o1")).toBe("Escrito a mano");
    expect(costSourceText({}, est("o1", { status: "NO_ATIENDE", cents: null, source: null, label: "Fuera de zonas" }), "o1")).toBe(
      "Fuera de zonas: escríbelo a mano",
    );
    expect(costSourceText({}, est("o1", { status: "POR_VIAJE", cents: null, source: null }), "o1")).toBe("Escribe el monto del viaje");
    expect(costSourceText({}, undefined, "o1")).toBe("Escribe el costo");
  });
});

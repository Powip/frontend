import { COST_MAX_VALUE, costDifference, costText, parseCostInput, pendingCostChanges } from "../purchaseCosts";
import type { PurchaseCostLine } from "@/services/purchasesService";

const line = (over: Partial<PurchaseCostLine> = {}): PurchaseCostLine => ({
  purchaseItemId: "a",
  purchaseId: "p",
  purchaseNumber: "COM-0001",
  origin: "direct",
  receptionNumbers: [],
  supplierName: null,
  receivedAt: null,
  variantId: "v",
  sku: "S",
  productName: "iPad",
  attributes: null,
  receivedQuantity: 4,
  returnedQuantity: 1,
  entryCost: 100,
  unitPrice: 100,
  pricesIncludeIgv: false,
  changes: 0,
  editable: true,
  blockedReason: null,
  ...over,
});

describe("parseCostInput", () => {
  it("vacío no es error", () => expect(parseCostInput("  ")).toEqual({ kind: "empty" }));
  it("acepta coma decimal y hasta 4 decimales", () => {
    expect(parseCostInput("45,5")).toEqual({ kind: "ok", value: 45.5 });
    expect(parseCostInput("0.0001")).toEqual({ kind: "ok", value: 0.0001 });
    expect(parseCostInput("10.5000")).toEqual({ kind: "ok", value: 10.5 });
  });
  it.each([
    ["0", "mayor que 0"],
    ["0.00", "mayor que 0"],
    ["-5", "negativo"],
    ["1.23456", "4 decimales"],
    ["abc", "solo números"],
    ["1e3", "solo números"],
    ["12.", "solo números"],
    [String(COST_MAX_VALUE + 1), "demasiado alto"],
  ])("rechaza %s", (raw, part) => {
    const result = parseCostInput(raw);
    expect(result.kind).toBe("error");
    expect((result as { message: string }).message).toContain(part);
  });
});

describe("pendingCostChanges", () => {
  it("solo toma líneas editables con costo válido y distinto", () => {
    const lines = [
      line({ purchaseItemId: "a" }),
      line({ purchaseItemId: "b" }),
      line({ purchaseItemId: "c" }),
      line({ purchaseItemId: "d", editable: false, blockedReason: "x" }),
      line({ purchaseItemId: "e", entryCost: null }),
    ];
    const edits = { a: "120", b: "100", c: "0", d: "50", e: "50" };
    expect(pendingCostChanges(lines, edits).map((c) => [c.line.purchaseItemId, c.newCost])).toEqual([["a", 120]]);
  });
});

describe("helpers", () => {
  it("costText y diferencia", () => {
    expect(costText(12.30001)).toBe("12.3");
    expect(costDifference(line(), 120.5)).toBe(20.5);
    expect(costDifference(line({ entryCost: null }), 5)).toBeNull();
  });
});

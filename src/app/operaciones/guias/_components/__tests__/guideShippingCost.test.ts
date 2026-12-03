import { guideShippingCost, orderShippingCost } from "../guideShippingCost";

const orders = new Map<string, { carrierShippingCost?: number | string | null; shippingCostReal?: number | string | null }>([
  ["o1", { carrierShippingCost: "12.50" }],
  ["o2", { carrierShippingCost: 10 }],
  ["o3", { carrierShippingCost: null }],
  ["r1", { carrierShippingCost: "8.00", shippingCostReal: "9.50" }],
  ["r2", { carrierShippingCost: 0, shippingCostReal: "0.00" }],
]);

it("usa quotedAmount (lo cotizado por el courier) si está, aunque venga como string", () => {
  expect(guideShippingCost({ quotedAmount: "30.00", orderIds: ["o1"] }, orders)).toEqual({ amount: 30, kind: "cotizado", missing: 0 });
});

it("sin quotedAmount suma el estimado de sus pedidos y cuenta los que no tienen costo", () => {
  expect(guideShippingCost({ quotedAmount: null, orderIds: ["o1", "o2"] }, orders)).toEqual({ amount: 22.5, kind: "estimado", missing: 0 });
  expect(guideShippingCost({ quotedAmount: "0.00", orderIds: ["o1", "o2", "o3", "o-no-cargado"] }, orders)).toEqual({
    amount: 22.5,
    kind: "parcial",
    missing: 2,
  });
});

it("FEAT-39 T2: el costo real (al liquidar) manda; todos con real → real, aunque haya cotización", () => {
  expect(guideShippingCost({ quotedAmount: "30.00", orderIds: ["r1", "r2"] }, orders)).toEqual({ amount: 9.5, kind: "real", missing: 0 });
  // Real de unos y estimado de otros: suma cada uno con lo que tiene.
  expect(guideShippingCost({ orderIds: ["r1", "o2"] }, orders)).toEqual({ amount: 19.5, kind: "estimado", missing: 0 });
});

it("sin costos devuelve sin_tarifa", () => {
  expect(guideShippingCost({ orderIds: ["o3"] }, orders)).toEqual({ amount: null, kind: "sin_tarifa", missing: 1 });
  expect(guideShippingCost({}, orders)).toEqual({ amount: null, kind: "sin_tarifa", missing: 0 });
});

it("redondea la suma a centavos", () => {
  const floaty = new Map([
    ["a", { carrierShippingCost: 0.1 }],
    ["b", { carrierShippingCost: 0.2 }],
  ]);
  expect(guideShippingCost({ orderIds: ["a", "b"] }, floaty).amount).toBe(0.3);
});

it("orderShippingCost: real ?? estimado (> 0), para el KPI del mes", () => {
  expect(orderShippingCost({ carrierShippingCost: "8", shippingCostReal: "9.5" })).toBe(9.5);
  expect(orderShippingCost({ carrierShippingCost: "8", shippingCostReal: null })).toBe(8);
  expect(orderShippingCost({ carrierShippingCost: "0" })).toBe(0);
  expect(orderShippingCost({ carrierShippingCost: "abc" })).toBe(0);
});

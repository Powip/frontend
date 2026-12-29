import {
  costInputValue,
  costSourceText,
  courierChangeNotice,
  editedCarrierCosts,
  effectiveCostCents,
  courierOfferable,
  guideCostTotals,
  guideDestination,
  invalidCostOrderIds,
  ordersSaleCourier,
  parseSoles,
  preloadCourier,
  saleAgencyLabel,
  type PreloadInput,
} from "../guideCostForm";
import type { GuideEstimate, GuideOrderEstimate, GuideSaleOrder } from "@/features/shipping/types";

const est = (orderId: string, patch: Partial<GuideOrderEstimate> = {}): GuideOrderEstimate => ({
  orderId, status: "OK", cents: 800, source: "TARIFA", label: "Lima S/ 8.00", tariffId: "t1", operatorCents: null, chargedCents: 1000, ...patch,
});
const selected = (orders: GuideOrderEstimate[]): GuideEstimate["selected"] => ({
  courierId: "c1", tariff: null, needsTripAmount: false, tripCents: null, orders, served: orders.length, total: orders.length,
  totals: { estimatedCents: 0, operatorCents: 0, chargedCents: 0, marginCents: 0, missing: 0, clienteCents: 0 },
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

  it("totales: cobrado (todos), costo (escrito ?? estimado), operador y margen solo de los pedidos con costo", () => {
    const sel = selected([est("o1", { operatorCents: 250 }), est("o2"), est("o3", { status: "NO_ATIENDE", cents: null, source: null, chargedCents: 2000 })]);
    // margen = (10 − 8 − 2.50) + (10 − 12); o3 no tiene costo y no entra (se marca «faltan 1»).
    expect(guideCostTotals({ o2: "12" }, sel, ["o1", "o2", "o3"])).toEqual({
      chargedCents: 4000, costCents: 2000, operatorCents: 250, marginCents: -250, missing: 1, clienteCents: 0,
    });
  });

  it("el margen total suma lo mismo que las filas: 2 pedidos de S/ 10, uno cuesta S/ 8 y el otro no atiende → S/ 2", () => {
    const sel = selected([est("o1"), est("o2", { status: "NO_ATIENDE", cents: null, source: null })]);
    expect(guideCostTotals({}, sel, ["o1", "o2"])).toMatchObject({ chargedCents: 2000, costCents: 800, marginCents: 200, missing: 1, clienteCents: 0 });
  });

  it("sin ningún costo (motorizado u otros sin escribir): costo y margen null, no S/ 0.00 ni todo lo cobrado", () => {
    expect(guideCostTotals({}, null, ["o1"])).toEqual({ chargedCents: 0, costCents: null, operatorCents: 0, marginCents: null, missing: 1, clienteCents: 0 });
    const sale = [saleOrder("a", { chargedCents: 1000 })];
    expect(guideCostTotals({}, null, ["a"], sale)).toEqual({ chargedCents: 1000, costCents: null, operatorCents: 0, marginCents: null, missing: 1, clienteCents: 0 });
    expect(guideCostTotals({ a: "0" }, null, ["a"], sale)).toEqual({ chargedCents: 1000, costCents: 0, operatorCents: 0, marginCents: 1000, missing: 0, clienteCents: 0 });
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

// ── FEAT-39 T6 (6.7, 6.8) ───────────────────────────────────────────────────

const saleOrder = (orderId: string, patch: Partial<GuideSaleOrder> = {}): GuideSaleOrder => ({
  orderId, saleCourierId: "shalom", saleCourierName: "Shalom", deliveryType: "PUNTO_EXTERNO", agencyName: null, agencyId: null,
  district: "Trujillo", region: "PROVINCIA", chargedCents: 1000, shippingRule: "Tarifa fija S/ 10.00", ...patch,
});

describe("saleAgencyLabel: la agencia de la venta sin el prefijo «Shalom — »", () => {
  it.each([
    ["Shalom — Trujillo Av. España", "Trujillo Av. España"],
    ["shalom - Chimbote Av. Pardo", "Chimbote Av. Pardo"],
    ["SHALOM – Virú Centro", "Virú Centro"],
    ["Agencia Olva Centro", "Agencia Olva Centro"],
    ["  Shalomtown  ", "Shalomtown"],
    ["Shalom — ", null],
    ["", null],
    [null, null],
    [undefined, null],
  ] as const)("%s → %s", (input, expected) => {
    expect(saleAgencyLabel(input)).toBe(expected);
  });
});

describe("ordersSaleCourier: el courier de la venta si todos los pedidos tienen el mismo", () => {
  it("mismo id → ese, aunque el nombre cambie", () => {
    expect(ordersSaleCourier([{ courierId: "a", courier: "Shalom" }, { courierId: "a", courier: "SHALOM" }])).toEqual({ kind: "same", courierId: "a", name: "Shalom" });
  });
  it("sin id en alguno → por nombre normalizado", () => {
    expect(ordersSaleCourier([{ courierId: "a", courier: "Olvá Courier" }, { courierId: null, courier: " olva  courier " }])).toEqual({ kind: "same", courierId: null, name: "Olvá Courier" });
    expect(ordersSaleCourier([{ courier: "Otros" }, { courier: "otros" }])).toEqual({ kind: "same", courierId: null, name: "Otros" });
  });
  it("couriers distintos → mixed", () => {
    expect(ordersSaleCourier([{ courierId: "a", courier: "Shalom" }, { courierId: "b", courier: "Olva" }])).toEqual({ kind: "mixed" });
    expect(ordersSaleCourier([{ courier: "Shalom" }, { courier: "Olva" }, { courier: null }])).toEqual({ kind: "mixed" });
  });
  it("sin pedidos o alguno sin courier (y el resto igual) → none", () => {
    expect(ordersSaleCourier([])).toEqual({ kind: "none" });
    expect(ordersSaleCourier([{ courierId: "a", courier: "Shalom" }, { courierId: null, courier: "  " }])).toEqual({ kind: "none" });
  });
});

describe("preloadCourier: solo cuando todos coinciden y el courier es ofrecible", () => {
  const couriers = [
    { id: "shalom", name: "Shalom" },
    { id: "olva", name: "Olva Courier" },
    { id: "falabella", name: "Falabella" },
    { id: "eva", name: "EVA" },
    { id: "dup1", name: "Moto" },
    { id: "dup2", name: "moto" },
  ];
  const coverage = new Map([
    ["shalom", { courierClass: "EMPRESA" as const }],
    ["olva", { courierClass: "EMPRESA" as const }],
    ["falabella", { courierClass: "MARKETPLACE" as const }],
    ["dup1", { courierClass: "INDEPENDIENTE" as const }],
    ["dup2", { courierClass: "INDEPENDIENTE" as const }],
  ]);
  const base: PreloadInput = { couriers, coverage, operatorIds: new Set(["eva"]), orders: [] };

  it("courierOfferable: de la empresa, no operador ni marketplace; sin cobertura no se sabe la clase", () => {
    const ctx = { couriers, coverage, operatorIds: new Set(["eva"]) };
    expect(courierOfferable("shalom", ctx)).toBe(true);
    expect(courierOfferable("falabella", ctx)).toBe(false);
    expect(courierOfferable("eva", ctx)).toBe(false);
    expect(courierOfferable("borrado", ctx)).toBe(false);
    // Inactivo: la cobertura solo trae los activos.
    expect(courierOfferable("dup1", { ...ctx, coverage: new Map([["shalom", { courierClass: "EMPRESA" as const }]]) })).toBe(false);
    expect(courierOfferable("falabella", { ...ctx, coverage: null })).toBe(true);
    expect(courierOfferable("OTROS", ctx)).toBe(true);
    expect(courierOfferable("MOTORIZADO_PROPIO", ctx)).toBe(true);
  });

  it("1) el courier de la venta que manda ms-courier (C2)", () => {
    expect(preloadCourier({ ...base, saleCourier: { courierId: "shalom", name: "Shalom" } })).toEqual({ value: "shalom", mixed: false });
  });
  it("mezcla → no precarga y avisa, aunque lleguen las props", () => {
    expect(preloadCourier({ ...base, saleCouriersMixed: true, defaultCourierId: "olva" })).toEqual({ value: null, mixed: true });
  });
  it("2) sin C2 → las props (id o nombre)", () => {
    expect(preloadCourier({ ...base, saleCourier: null, defaultCourierId: "olva" })).toEqual({ value: "olva", mixed: false });
    expect(preloadCourier({ ...base, defaultCourierName: "olva courier" })).toEqual({ value: "olva", mixed: false });
    expect(preloadCourier({ ...base, defaultCourierName: "Otros" })).toEqual({ value: "OTROS", mixed: false });
  });
  it("3) sin C2 ni props → los pedidos si todos coinciden", () => {
    expect(preloadCourier({ ...base, orders: [{ courierId: "olva", courier: "Olva Courier" }, { courierId: "olva", courier: "Olva Courier" }] })).toEqual({ value: "olva", mixed: false });
    expect(preloadCourier({ ...base, orders: [{ courier: "Shalom" }, { courier: "SHALOM" }] })).toEqual({ value: "shalom", mixed: false });
    expect(preloadCourier({ ...base, orders: [{ courier: "Motorizado Propio" }] })).toEqual({ value: "MOTORIZADO_PROPIO", mixed: false });
    expect(preloadCourier({ ...base, orders: [{ courier: "Otros" }, { courier: "otros" }] })).toEqual({ value: "OTROS", mixed: false });
  });
  it("pedidos con couriers distintos (sin C2) → no precarga y avisa", () => {
    expect(preloadCourier({ ...base, orders: [{ courierId: "shalom", courier: "Shalom" }, { courierId: "olva", courier: "Olva Courier" }] })).toEqual({ value: null, mixed: true });
  });
  it("no ofrecibles: marketplace, operador, inactivo (fuera de la cobertura) o nombre repetido", () => {
    expect(preloadCourier({ ...base, orders: [{ courierId: "falabella", courier: "Falabella" }] }).value).toBeNull();
    expect(preloadCourier({ ...base, orders: [{ courierId: "eva", courier: "EVA" }] }).value).toBeNull();
    expect(preloadCourier({ ...base, coverage: new Map([["olva", { courierClass: "EMPRESA" as const }]]), orders: [{ courierId: "shalom" }] }).value).toBeNull();
    expect(preloadCourier({ ...base, orders: [{ courier: "Moto" }] }).value).toBeNull();
    expect(preloadCourier({ ...base, orders: [{ courierId: "borrado", courier: "Shalom" }] }).value).toBeNull();
  });
  it("estimado no disponible (cobertura desconocida): precarga con la lista de couriers, sin operadores conocidos", () => {
    expect(preloadCourier({ ...base, coverage: null, operatorIds: new Set(), defaultCourierId: "falabella" })).toEqual({ value: "falabella", mixed: false });
    expect(preloadCourier({ ...base, coverage: null, operatorIds: new Set(), orders: [{ courierId: "shalom" }] })).toEqual({ value: "shalom", mixed: false });
  });
  it("C2 sin courier ofrecible: sigue con las props y los pedidos", () => {
    expect(preloadCourier({ ...base, saleCourier: { courierId: "otro", name: "Otro" }, orders: [{ courierId: "olva" }] })).toEqual({ value: "olva", mixed: false });
  });
  it("nada que precargar", () => {
    expect(preloadCourier(base)).toEqual({ value: null, mixed: false });
  });
});

describe("courierChangeNotice: aviso cuando el courier elegido no es el de la venta", () => {
  it("mismo courier (por id o por nombre) → sin aviso", () => {
    expect(courierChangeNotice({ saleCourierId: "shalom", saleCourierName: "Shalom", chosenValue: "shalom", chosenName: "Shalom", chargedCents: 1000 })).toBeNull();
    expect(courierChangeNotice({ saleCourierId: null, saleCourierName: "otros", chosenValue: "OTROS", chosenName: "Otros", chargedCents: 0 })).toBeNull();
    expect(courierChangeNotice({ saleCourierId: null, saleCourierName: "SHALOM", chosenValue: "shalom", chosenName: "Shalom", chargedCents: 0 })).toBeNull();
  });
  it("otro courier → «La venta registró X: el cobro se mantiene en S/ Y; el costo se recalcula con Z.»", () => {
    expect(courierChangeNotice({ saleCourierId: "shalom", saleCourierName: "Shalom", chosenValue: "olva", chosenName: "Olva Courier", chargedCents: 1000 })).toBe(
      "La venta registró Shalom: el cobro se mantiene en S/ 10.00; el costo se recalcula con Olva Courier.",
    );
    expect(courierChangeNotice({ saleCourierId: null, saleCourierName: "Shalom", chosenValue: "MOTORIZADO_PROPIO", chosenName: "Motorizado Propio", chargedCents: 0 })).toBe(
      "La venta registró Shalom: el cobro se mantiene en S/ 0.00; el costo se recalcula con Motorizado Propio.",
    );
  });
  it("sin el cobro (estimado caído) no inventa un monto", () => {
    expect(courierChangeNotice({ saleCourierId: "shalom", saleCourierName: "Shalom", chosenValue: "olva", chosenName: "Olva Courier", chargedCents: null })).toBe(
      "La venta registró Shalom: el cobro al cliente no cambia; el costo se recalcula con Olva Courier.",
    );
  });
  it("la venta sin courier o sin courier elegido → sin aviso", () => {
    expect(courierChangeNotice({ saleCourierId: null, saleCourierName: " ", chosenValue: "olva", chosenName: "Olva", chargedCents: 0 })).toBeNull();
    expect(courierChangeNotice({ saleCourierId: "shalom", saleCourierName: "Shalom", chosenValue: "", chosenName: null, chargedCents: 0 })).toBeNull();
  });
});

describe("guideDestination: columna «Destino» (agencia de solo lectura, V6)", () => {
  it("con agencia de la venta: sin el prefijo", () => {
    expect(guideDestination(saleOrder("o1", { agencyName: "Shalom — Trujillo Av. España" }), "Trujillo", true)).toEqual({ kind: "agency", label: "Trujillo Av. España" });
  });
  it("courier que entrega en agencia y el pedido no tiene → se elige en Shalom Pro", () => {
    expect(guideDestination(saleOrder("o1", { deliveryType: "DOMICILIO" }), "Trujillo", true)).toEqual({ kind: "missing-agency" });
  });
  it("a domicilio o recojo en agencia sin agencia de otro courier", () => {
    expect(guideDestination(saleOrder("o1", { deliveryType: "DOMICILIO", district: "Miraflores" }), "x", false)).toEqual({ kind: "home", label: "A domicilio · Miraflores" });
    expect(guideDestination(saleOrder("o1", { deliveryType: "PUNTO_EXTERNO", district: null }), "Huaral", false)).toEqual({ kind: "home", label: "Recojo en agencia · Huaral" });
  });
  it("sin datos de la venta (ms-courier viejo o caído): solo el distrito", () => {
    expect(guideDestination(undefined, "Surco", true)).toEqual({ kind: "unknown", label: "Surco" });
  });
});

describe("guideCostTotals con el cobro de la venta (C2) cuando no hay estimado del courier", () => {
  it("toma chargedCents de la venta para cobrado y margen", () => {
    const sale = [saleOrder("a", { chargedCents: 1000 }), saleOrder("b", { chargedCents: 1500 })];
    expect(guideCostTotals({ a: "8" }, null, ["a", "b"], sale)).toEqual({ chargedCents: 2500, costCents: 800, operatorCents: 0, marginCents: 200, missing: 1, clienteCents: 0 });
  });
});

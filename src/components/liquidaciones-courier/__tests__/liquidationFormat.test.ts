import {
  agencyReminderMessage,
  COST_ORIGIN_LABEL,
  costFieldLabel,
  costHistoryGroups,
  failedAttemptsLabel,
  isRejectedOrder,
  agencyTone,
  courierChargeMessage,
  daysBadge,
  distributeBatch,
  guideChargeMessage,
  isOverpaid,
  itemsLabel,
  methodsFor,
  miniChartBars,
  operationLabel,
  payableAmount,
  paymentDirection,
  planNetBatch,
  orderBucketInfo,
  pickupKeyMessage,
  pickupKeyReady,
  signedSoles,
  soles,
} from "../liquidationFormat";
import { presetRange } from "../LiquidacionesCourierView";
import { guidesSummaryPdfSpec, guideStatementPdfSpec, guidesWorkbookSpec } from "../liquidationExports";
import { courier, detail, guide, order } from "./fixtures";

describe("dirección del pago y métodos (spec §11.2)", () => {
  it("A con neto positivo: el courier rinde con métodos del negocio", () => {
    const g = guide({ chargeType: "A", neto: 92 });
    expect(paymentDirection(g)).toBe("courier");
    expect(methodsFor(g)).toContain("yape_negocio");
    expect(methodsFor(g)).not.toContain("yape_courier");
  });
  it("A con neto negativo y B: el negocio paga el flete con métodos del courier", () => {
    expect(paymentDirection(guide({ chargeType: "A", neto: -10, saldo: -10 }))).toBe("negocio");
    const b = guide({ chargeType: "B", neto: -30, saldo: -30 });
    expect(paymentDirection(b)).toBe("negocio");
    expect(methodsFor(b)).toEqual(["yape_courier", "efectivo_courier", "transferencia_courier"]);
  });
  it("una diferencia de más se devuelve: manda el saldo, no el neto", () => {
    const overpaid = guide({ chargeType: "A", neto: 85, cobrado: 100, saldo: -15 });
    expect(paymentDirection(overpaid)).toBe("negocio");
    expect(payableAmount(overpaid)).toBe(15);
    expect(isOverpaid(overpaid)).toBe(true);
    expect(isOverpaid(guide({ neto: -10, saldo: -10 }))).toBe(false);
    const freight = guide({ chargeType: "B", neto: -30, cobrado: -40, saldo: 10 });
    expect(paymentDirection(freight)).toBe("courier");
    expect(isOverpaid(freight)).toBe(true);
    expect(paymentDirection(guide({ chargeType: "B", neto: -30, cobrado: -30, saldo: 0 }))).toBe("negocio");
  });
  it("C no registra pagos", () => {
    const c = guide({ chargeType: "C" });
    expect(paymentDirection(c)).toBeNull();
    expect(methodsFor(c)).toEqual([]);
    expect(payableAmount(c)).toBe(0);
  });
});

describe("payableAmount", () => {
  it("descuenta los pagos por aprobar y nunca es negativo", () => {
    expect(payableAmount(guide({ saldo: 92, pendingPayments: 20 }))).toBe(72);
    expect(payableAmount(guide({ chargeType: "B", neto: -30, saldo: -30, pendingPayments: -10 }))).toBe(20);
    expect(payableAmount(guide({ saldo: 10, pendingPayments: 15 }))).toBe(0);
    expect(payableAmount(guide({ saldo: 0.1 + 0.2, pendingPayments: 0.1 }))).toBe(0.2);
  });
});

describe("distributeBatch (pago conjunto, D12)", () => {
  const g1 = guide({ guideId: "g1", createdAt: "2026-11-10T10:00:00.000Z", saldo: 50 });
  const g2 = guide({ guideId: "g2", createdAt: "2026-11-05T10:00:00.000Z", saldo: 30 });
  const g3 = guide({ guideId: "g3", createdAt: "2026-11-15T10:00:00.000Z", saldo: 40, pendingPayments: 10 });
  it("reparte de la guía más vieja a la más nueva con tope en lo pendiente", () => {
    expect(distributeBatch(70, [g1, g2, g3])).toEqual({
      allocations: [
        { guideId: "g2", amount: 30 },
        { guideId: "g1", amount: 40 },
      ],
      leftover: 0,
    });
  });
  it("informa lo que sobra cuando el total supera lo pendiente", () => {
    const plan = distributeBatch(125.5, [g1, g2, g3]);
    expect(plan.allocations.map((a) => a.amount)).toEqual([30, 50, 30]);
    expect(plan.leftover).toBe(15.5);
  });
});

describe("planNetBatch (pago conjunto neto: cobros − fletes)", () => {
  // Caso Dealer 30-dic: cobros 89 + 140, fletes 23 + 23 + 24 = 70.
  const dealer = [
    guide({ guideId: "c1", createdAt: "2026-12-30T10:00:00.000Z", neto: 89, saldo: 89 }),
    guide({ guideId: "c2", createdAt: "2026-12-30T10:05:00.000Z", neto: 140, saldo: 140 }),
    guide({ guideId: "f1", createdAt: "2026-12-30T10:10:00.000Z", neto: -23, saldo: -23 }),
    guide({ guideId: "f2", createdAt: "2026-12-30T10:15:00.000Z", neto: -23, saldo: -23 }),
    guide({ guideId: "f3", createdAt: "2026-12-30T10:20:00.000Z", neto: -24, saldo: -24 }),
  ];
  it("el neto es 159: el courier entrega 159 y las 5 guías quedan cubiertas", () => {
    const plan = planNetBatch(159, dealer);
    expect(plan).toMatchObject({ collections: 229, freight: 70, net: 159, direction: "courier", mixed: true, maxTotal: 159, leftover: 0, cash: 159 });
    const byId = Object.fromEntries(plan.allocations.map((a) => [a.guideId, a.amount]));
    expect(byId).toEqual({ c1: 89, c2: 140, f1: 23, f2: 23, f3: 24 });
    const signed = plan.allocations.reduce((s, a) => s + (a.kind === "cobro" ? a.amount : -a.amount), 0);
    expect(signed).toBeCloseTo(159);
  });
  it("pago parcial: los fletes se compensan completos y los cobros más viejos se cubren primero", () => {
    const plan = planNetBatch(100, dealer);
    expect(plan).toMatchObject({ cash: 100, leftover: 0 });
    expect(plan.allocations.filter((a) => a.kind === "flete").map((a) => a.amount)).toEqual([23, 23, 24]);
    expect(plan.allocations.filter((a) => a.kind === "cobro").map((a) => [a.guideId, a.amount])).toEqual([["c1", 89], ["c2", 81]]);
  });
  it("si el total pasa del neto, avisa lo que sobra", () => {
    expect(planNetBatch(200, dealer)).toMatchObject({ leftover: 41 });
  });
  it("neto a favor del courier: la dirección es «negocio» y los cobros se compensan", () => {
    const guides = [guide({ guideId: "c", neto: 30, saldo: 30 }), guide({ guideId: "f", createdAt: "2026-11-21T10:00:00.000Z", neto: -90, saldo: -90 })];
    const plan = planNetBatch(60, guides);
    expect(plan).toMatchObject({ net: -60, direction: "negocio", maxTotal: 60, cash: 60, leftover: 0 });
    expect(plan.allocations).toEqual([
      { guideId: "c", amount: 30, kind: "cobro" },
      { guideId: "f", amount: 90, kind: "flete" },
    ]);
  });
  it("neto 0: todo se compensa y no hay dinero que mover", () => {
    const guides = [guide({ guideId: "c", neto: 50, saldo: 50 }), guide({ guideId: "f", neto: -50, saldo: -50 })];
    expect(planNetBatch(0, guides)).toMatchObject({ net: 0, direction: null, mixed: true, cash: 0, leftover: 0, allocations: [{ guideId: "c", amount: 50 }, { guideId: "f", amount: 50 }] });
  });
  it("una sola dirección: igual que distributeBatch", () => {
    const guides = [guide({ guideId: "a", createdAt: "2026-11-10T10:00:00.000Z", saldo: 50 }), guide({ guideId: "b", createdAt: "2026-11-05T10:00:00.000Z", saldo: 30 })];
    const plan = planNetBatch(60, guides);
    expect(plan).toMatchObject({ mixed: false, direction: "courier", leftover: 0, cash: 60 });
    expect(plan.allocations.map((a) => [a.guideId, a.amount])).toEqual([["b", 30], ["a", 30]]);
  });
});

describe("columna Días y barra de agencia", () => {
  it("muestra días en agencia, vencidas en rojo y nada en las cerradas", () => {
    expect(daysBadge(guide({ status: "liquidado" }))).toEqual({ text: "—", tone: "muted" });
    expect(daysBadge(guide({ counts: { ...guide().counts, en_agencia: 1 }, maxAgencyDays: 12 }))).toEqual({ text: "12d/30d", tone: "blue" });
    expect(daysBadge(guide({ status: "vencido", daysSinceFirstDelivery: 6 }))).toEqual({ text: "6d", tone: "red" });
    expect(daysBadge(guide({ daysSinceFirstDelivery: 3 }))).toEqual({ text: "3d", tone: "amber" });
  });
  it("verde hasta 13 días, ámbar hasta 24, rojo desde 25", () => {
    expect([null, 13, 14, 24, 25].map(agencyTone)).toEqual(["green", "green", "amber", "amber", "red"]);
  });
});

it("mini gráfico: altura relativa a la semana más alta y marca las semanas con deuda", () => {
  const bars = miniChartBars([
    { semana: "S1", weekStart: "2026-10-05", due: 0, paid: 0 },
    { semana: "S2", weekStart: "2026-10-12", due: 100, paid: 100 },
    { semana: "S3", weekStart: "2026-10-19", due: 50, paid: 20 },
  ]);
  expect(bars.map((b) => b.heightPx)).toEqual([2, 36, 18]);
  expect(bars.map((b) => b.late)).toEqual([false, false, true]);
  expect(bars[2].paidPct).toBe(40);
  expect(bars[2].tooltip).toBe("S3: S/20/50");
});

describe("mensajes de WhatsApp (spec §11.3, formato de liqui.html)", () => {
  it("cobro al courier con el monto vencido y los días", () => {
    const text = courierChargeMessage(courier({ courierName: "Shalom", overdueAmount: 340, maxOverdueDays: 5 }), "Mi Tienda");
    expect(text).toBe(
      [
        "Hola equipo Shalom 👋",
        "",
        "Tienen un saldo pendiente de rendición con nosotros:",
        "",
        `💰 Monto pendiente: ${soles(340)}`,
        "📋 Detalles en el sistema Powip",
        "",
        "Por favor rindan el cobro a la brevedad. Ya llevan 5 días sin rendir este monto.",
        "",
        "Gracias — Mi Tienda",
      ].join("\n"),
    );
  });
  it("cobro de una guía usa el saldo en positivo y nombra la guía", () => {
    const text = guideChargeMessage(guide({ saldo: 92, overdueDays: 1 }), "Mi Tienda");
    expect(text).toContain(`💰 Monto pendiente: ${soles(92)}`);
    expect(text).toContain("📋 Guía GU-001");
    expect(text).toContain("Ya llevan 1 día sin rendir este monto.");
    expect(guideChargeMessage(guide({ saldo: 92, overdueDays: 0 }), "Mi Tienda")).toContain("Por favor rindan el cobro a la brevedad.\n");
  });
  it("recordatorio de agencia con productos, monto, fecha límite y días restantes", () => {
    const o = order({
      agencyName: "Shalom Arequipa",
      bucket: "en_agencia",
      total: 125.3,
      cobrar: 0, // todavía no se entregó: lo que falta cobrar viene en porCobrar
      porCobrar: 125.3,
      items: [{ name: "Crema ACLARI", quantity: 1 }],
      agency: { arrivedAt: null, days: 20, daysLeft: 10, deadline: "2026-12-07", expired: false },
    });
    expect(agencyReminderMessage(o, "Mi Tienda")).toBe(
      [
        "Hola Ana 👋",
        "",
        "Tu pedido ORD-1 está en la agencia Shalom Arequipa.",
        "",
        "📦 Producto: Crema ACLARI ×1",
        `💰 A pagar al recoger: ${soles(125.3)}`,
        "📅 Fecha límite: 07/12/2026 (10 días restantes)",
        "",
        "Por favor recógelo antes de esa fecha. Si no lo retiras, el pedido regresa y se generan costos adicionales.",
        "",
        "¿Dudas? Escríbenos. — Mi Tienda",
      ].join("\n"),
    );
    // Sin productos ni saldo: no inventa líneas.
    const paid = agencyReminderMessage({ ...o, items: undefined, porCobrar: 0, paidToBusiness: 125.3, agencyName: "Arequipa Centro" }, "Mi Tienda");
    expect(paid).not.toContain("📦");
    expect(paid).toContain("✅ Tu pedido ya está pagado");
    expect(paid).toContain("agencia Shalom Arequipa Centro.");
    // Guía prepagada con un saldo sin registrar: no afirma que está pagado ni pide plata.
    const unknown = agencyReminderMessage({ ...o, porCobrar: 0, paidToBusiness: 0 }, "Mi Tienda");
    expect(unknown).not.toContain("pagado");
    expect(unknown).not.toContain("A pagar");
  });
  it("clave de recojo con el primer nombre y sin repetir el courier", () => {
    const o = order({ agencyName: "Shalom Arequipa", shippingKey: "4821" });
    const text = pickupKeyMessage(o, "Mi Tienda");
    expect(text.startsWith("Hola Ana 👋")).toBe(true);
    expect(text).toContain("listo para recoger en Shalom Arequipa.");
    expect(text).toContain("🔑 Clave de recojo: 4821");
    expect(text).toContain("Sin esta clave Shalom no entrega el paquete. — Mi Tienda");
    expect(pickupKeyMessage({ ...o, agencyName: null, province: null, district: null, olvaStatus: "EN_AGENCIA" }, "Mi Tienda")).toContain("recoger en Olva.");
  });
  it("itemsLabel resume hasta 3 productos", () => {
    expect(itemsLabel([{ name: "A", quantity: 1 }, { name: null, quantity: 2 }])).toBe("A ×1, Producto ×2");
    expect(itemsLabel([1, 2, 3, 4, 5].map((n) => ({ name: `P${n}`, quantity: 1 })))).toBe("P1 ×1, P2 ×1, P3 ×1 y 2 más");
    expect(itemsLabel(undefined)).toBe("");
  });
});

it("signedSoles marca los negativos", () => {
  expect(signedSoles(-12.5)).toBe(`−${soles(12.5)}`);
  expect(signedSoles(0)).toBe(soles(0));
});

describe("presetRange (período de la vista)", () => {
  const custom = { from: "2026-11-01", to: "2026-11-10" };
  it("esta semana empieza el lunes", () => {
    expect(presetRange("semana", "2026-11-27", custom)).toEqual({ from: "2026-11-23", to: "2026-11-27" });
    expect(presetRange("semana", "2026-11-23", custom)).toEqual({ from: "2026-11-23", to: "2026-11-23" });
  });
  it("este mes, último mes y personalizado", () => {
    expect(presetRange("mes", "2026-11-27", custom)).toEqual({ from: "2026-11-01", to: "2026-11-27" });
    expect(presetRange("ultimo_mes", "2026-03-15", custom)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(presetRange("custom", "2026-11-27", custom)).toBe(custom);
  });
});

it("operationLabel no repite «Op.»", () => {
  expect(operationLabel("98765432")).toBe("Op. 98765432");
  expect(operationLabel("Op. 98765432")).toBe("Op. 98765432");
  expect(operationLabel("OP-778")).toBe("OP-778");
});

it("el estado de cuenta muestra lo que falta cobrar y la guía que liquida un pedido repetido", () => {
  const d = detail(guide(), {
    orders: [
      order({ orderId: "a", orderNumber: "ORD-A", bucket: "en_agencia", cobrar: 0, porCobrar: 80 }),
      order({ orderId: "b", orderNumber: "ORD-B", bucket: "otra_guia", otherGuide: "GE-9", cobrar: 0 }),
    ],
  });
  const rows = guideStatementPdfSpec(d).tables![0].rows;
  expect(rows[0][6]).toBe(soles(80));
  expect(String(rows[1][3])).toContain("GE-9");
});

it("pickupKeyReady: pagó todo al negocio, o todo menos el envío que cobra el courier", () => {
  const o = order({ bucket: "en_agencia", total: 100, paidToBusiness: 90, porCobrar: 10 });
  expect(pickupKeyReady(o, guide({ chargeType: "A", codSubtype: "envio" }))).toBe(true);
  expect(pickupKeyReady(o, guide({ chargeType: "A", codSubtype: "todo" }))).toBe(false);
  expect(pickupKeyReady({ ...o, paidToBusiness: 60 }, guide({ chargeType: "A", codSubtype: "envio" }))).toBe(false);
  expect(pickupKeyReady({ ...o, porCobrar: 0 }, guide({ chargeType: "C" }))).toBe(false);
  expect(pickupKeyReady({ ...o, porCobrar: 0, paidToBusiness: 100 }, guide({ chargeType: "B" }))).toBe(true);
});

it("el estado de cuenta no lleva emojis (el PDF no los dibuja), muestra los días de Lima y el tipo sin cortarse", () => {
  const d = detail(guide({ codSubtype: "todo" }), {
    payments: [
      {
        id: "p1", batchId: null, direction: "COURIER_TO_BUSINESS", amount: 10, method: "yape_negocio", reference: null, observations: null,
        paymentDate: "2026-11-26", status: "APROBADO", hasProof: false, proofName: null, createdBy: "u", createdAt: "2026-11-26T15:00:00.000Z",
        reviewedBy: null, reviewedAt: null, reviewNotes: null,
      },
    ],
    charges: [{ id: "c1", kind: "almacenaje", concept: "Semana 48", amount: 5, createdAt: "2026-11-27T02:00:00.000Z", createdBy: "u", voidedAt: null, voidedBy: null, voidNotes: null }],
  });
  const spec = guideStatementPdfSpec(d);
  const cells = JSON.stringify([spec.meta, spec.tables]);
  expect(cells).not.toMatch(/[✓⏳✕🔄⚡⚠]/u);
  expect(cells).toContain("Aprobado");
  expect(spec.tables!.find((t) => t.title === "Cargos manuales")!.rows[0][0]).toBe("26/11/2026");
  expect(Object.fromEntries(spec.meta!)["Tipo de cobro"]).toBe("Courier cobra · Cobra todo");
});

it("el PDF de la tabla aclara que incluye las abiertas de antes", () => {
  expect(guidesSummaryPdfSpec([guide()], [courier()], { from: "2026-11-30", to: "2026-11-30" }).note).toContain("60 días");
});

it("un pedido devuelto ya no dice «Retornando»", () => {
  expect(orderBucketInfo(order({ bucket: "retorno", returnStatus: "EN_RETORNO" })).label).toBe("Retornando");
  expect(orderBucketInfo(order({ bucket: "retorno", returnStatus: "DEVUELTO" })).label).toBe("Devuelto");
});

describe("FEAT-39 T5 — costo de envío por pedido", () => {
  it("intentos fallidos en singular y plural", () => {
    expect(failedAttemptsLabel(1)).toBe("1 intento fallido");
    expect(failedAttemptsLabel(3)).toBe("3 intentos fallidos");
  });
  it("un rechazado (fallido, reasignado o en retorno) no cobra; el resto sí", () => {
    expect(isRejectedOrder({ bucket: "fallido" })).toBe(true);
    expect(isRejectedOrder({ bucket: "reasignado" })).toBe(true);
    expect(isRejectedOrder({ bucket: "retorno" })).toBe(true);
    expect(isRejectedOrder({ bucket: "entregado" })).toBe(false);
    expect(isRejectedOrder({ bucket: "en_agencia" })).toBe(false);
  });
  it("rótulo de cada campo del historial", () => {
    expect(costFieldLabel("realCost")).toBe("Costo real");
    expect(costFieldLabel("estimatedCost")).toBe("Costo estimado");
    expect(costFieldLabel("operatorCost")).toBe("Costo de operador");
    expect(costFieldLabel("extraCost")).toBe("Fallidas y retorno");
    expect(costFieldLabel("otro")).toBe("Costo");
    expect(COST_ORIGIN_LABEL.LIQUIDACION).toBe("en Liquidaciones");
  });
  it("historial: agrupa por cambio y funde la fuente con el monto", () => {
    const at = "2026-12-04T15:30:00.000Z";
    const row = (over: Partial<Parameters<typeof costHistoryGroups>[0][number]>) => ({
      field: "estimatedCost", oldValue: null, newValue: null, source: null, oldSource: null, actorId: "u1", origin: "LIQUIDACION", createdAt: at, ...over,
    });
    const groups = costHistoryGroups([
      row({ oldValue: 8, newValue: 12, source: "MANUAL" }),
      row({ field: "source", source: "MANUAL", oldSource: "TARIFA" }),
      row({ field: "operatorCost", oldValue: 2, newValue: 2.5, createdAt: "2026-12-03T10:00:00.000Z" }),
      row({ field: "extraCost", oldValue: 0, newValue: 5, createdAt: "2026-12-03T10:00:00.000Z" }),
      row({ field: "source", source: "TARIFA", oldSource: null, createdAt: "2026-12-02T10:00:00.000Z", actorId: null, origin: "GUIA" }),
    ]);
    expect(groups.map((g) => g.lines)).toEqual([
      [`Costo estimado: ${soles(8)} → ${soles(12)} · Fuente: TARIFA → MANUAL`],
      [`Costo de operador: ${soles(2)} → ${soles(2.5)}`, `Fallidas y retorno: ${soles(0)} → ${soles(5)}`],
      ["Fuente: — → TARIFA"],
    ]);
    expect(groups[2]).toMatchObject({ actorId: null, origin: "GUIA" });
  });
  it("historial: estimado en 0 con la fuente de MANUAL a nada = vuelve al calculado", () => {
    const at = "2026-12-04T16:00:00.000Z";
    const groups = costHistoryGroups([
      { field: "estimatedCost", oldValue: 12, newValue: 0, source: null, oldSource: null, actorId: "u1", origin: "LIQUIDACION", createdAt: at },
      { field: "source", oldValue: null, newValue: null, source: null, oldSource: "MANUAL", actorId: "u1", origin: "LIQUIDACION", createdAt: at },
    ]);
    expect(groups.map((g) => g.lines)).toEqual([[`Costo estimado: ${soles(12)} → vuelve al calculado`]]);
    // Un 0 escrito a mano (la fuente queda MANUAL) es un 0.
    expect(
      costHistoryGroups([{ field: "estimatedCost", oldValue: 12, newValue: 0, source: "MANUAL", actorId: "u1", origin: "LIQUIDACION", createdAt: at }])[0].lines,
    ).toEqual([`Costo estimado: ${soles(12)} → ${soles(0)}`]);
  });
});

describe("FEAT-39 T5 — exportaciones con el envío por pedido", () => {
  const t5Guide = guide({ envioCobradoClientes: 18, margenEnvio: -3, newRejectionRules: true });
  const table = (spec: ReturnType<typeof guideStatementPdfSpec>) => spec.tables!.find((t) => t.title === "Pedidos")!;
  const foot = (spec: ReturnType<typeof guideStatementPdfSpec>) => Object.fromEntries(spec.foot ?? []);

  it("el estado de cuenta (va al courier) queda como antes: la suma de siempre, «Sin tarifa» y el retorno «(estimado)»", () => {
    const orders = [
      order({ deliveryCost: 8, commission: 1, courierCost: 20, courierCostKind: "estimado", shippingCharged: 8 }),
      order({ orderId: "o2", orderNumber: "ORD-2", deliveryCost: null, deliveryCostSource: "sin_tarifa", failedCost: 3, courierCost: null, courierCostKind: "sin_tarifa" }),
      order({ orderId: "o3", orderNumber: "ORD-3", deliveryCost: 6, returnCost: 8, returnCostEstimated: true, courierCost: 14, courierCostKind: "estimado" }),
    ];
    const spec = guideStatementPdfSpec(detail(t5Guide, { orders }));
    const pedidos = table(spec);
    expect(pedidos.head).toEqual(["Pedido", "Cliente", "Destino", "Estado", "Total", "Adelanto", "A cobrar", "Costo"]);
    expect(pedidos.rows.map((r) => r[7])).toEqual([soles(9), "Sin tarifa", `${soles(14)} (estimado)`]);
    expect(JSON.stringify(spec)).not.toMatch(/Margen|Cobrado al cliente|Envío cobrado/);
    expect(spec.landscape).toBeFalsy();
  });

  it("con un ms-courier anterior el costo es la suma de siempre", () => {
    const spec = guideStatementPdfSpec(detail(guide(), { orders: [order({ deliveryCost: 4, commission: 1 })] }));
    expect(table(spec).rows[0][7]).toBe(soles(5));
    expect(foot(spec)).not.toHaveProperty("Margen envío");
  });

  it("Excel: envío cobrado por guía y el margen solo con permiso", () => {
    const headers = (canSee: boolean) => guidesWorkbookSpec([t5Guide], [], "Tester", { canSeeShippingCosts: canSee }).sheets[0].columns.map((c) => c.header);
    expect(headers(true)).toEqual(expect.arrayContaining(["Envío cobrado a clientes", "Margen envío"]));
    expect(headers(false)).toContain("Envío cobrado a clientes");
    expect(headers(false)).not.toContain("Margen envío");
    const row = guidesWorkbookSpec([t5Guide, guide({ guideId: "g2", envioCobradoClientes: 5, margenEnvio: null })], [], "Tester", { canSeeShippingCosts: true }).sheets[0].rows;
    expect(row[0]).toMatchObject({ envio_cobrado: 18, margen_envio: -3 });
    expect(row[1]).toMatchObject({ envio_cobrado: 5, margen_envio: null });
    expect(guidesWorkbookSpec([guide()], [], "Tester", { canSeeShippingCosts: true }).sheets[0].columns.map((c) => c.header)).not.toContain("Envío cobrado a clientes");
  });
});

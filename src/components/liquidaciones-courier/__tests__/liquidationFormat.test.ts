import {
  agencyReminderMessage,
  agencyTone,
  courierChargeMessage,
  daysBadge,
  distributeBatch,
  guideChargeMessage,
  methodsFor,
  miniChartBars,
  payableAmount,
  paymentDirection,
  pickupKeyMessage,
  signedSoles,
  soles,
} from "../liquidationFormat";
import { presetRange } from "../LiquidacionesCourierView";
import { courier, guide, order } from "./fixtures";

describe("dirección del pago y métodos (spec §11.2)", () => {
  it("A con neto positivo: el courier rinde con métodos del negocio", () => {
    const g = guide({ chargeType: "A", neto: 92 });
    expect(paymentDirection(g)).toBe("courier");
    expect(methodsFor(g)).toContain("yape_negocio");
    expect(methodsFor(g)).not.toContain("yape_courier");
  });
  it("A con neto negativo y B: el negocio paga el flete con métodos del courier", () => {
    expect(paymentDirection(guide({ chargeType: "A", neto: -10 }))).toBe("negocio");
    const b = guide({ chargeType: "B", neto: -30 });
    expect(paymentDirection(b)).toBe("negocio");
    expect(methodsFor(b)).toEqual(["yape_courier", "efectivo_courier", "transferencia_courier"]);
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

describe("mensajes de WhatsApp (spec §11.3)", () => {
  it("cobro al courier con el monto vencido y los días", () => {
    const text = courierChargeMessage(courier({ courierName: "Shalom", overdueAmount: 340, maxOverdueDays: 5 }), "Mi Tienda");
    expect(text).toBe(`Hola equipo Shalom. Tienen un saldo de ${soles(340)} pendiente desde hace 5 días. Por favor rindan el cobro a la brevedad. — Mi Tienda`);
  });
  it("cobro de una guía usa el saldo en positivo", () => {
    expect(guideChargeMessage(guide({ saldo: 92, overdueDays: 1 }), "Mi Tienda")).toContain(`${soles(92)} pendiente desde hace 1 día por la guía GU-001`);
  });
  it("recordatorio de agencia y clave de recojo con el primer nombre", () => {
    const o = order({ agencyName: "Shalom Arequipa", shippingKey: "4821", agency: { arrivedAt: null, days: 20, daysLeft: 10, deadline: "2026-12-07", expired: false } });
    expect(agencyReminderMessage(o, "Mi Tienda")).toMatch(/^Hola Ana\. Tu pedido ORD-1 en agencia Shalom Arequipa vence el .+\. Recógelo antes de esa fecha\. — Mi Tienda$/);
    expect(pickupKeyMessage(o, "Mi Tienda")).toBe("Hola Ana. Tu pedido está listo para recoger en Shalom Arequipa. Tu clave de recojo es: 4821. — Mi Tienda");
    expect(pickupKeyMessage({ ...o, agencyName: "Arequipa Centro" }, "Mi Tienda")).toContain("recoger en Shalom Arequipa Centro.");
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
  it("este mes, último mes, 60 días y personalizado", () => {
    expect(presetRange("mes", "2026-11-27", custom)).toEqual({ from: "2026-11-01", to: "2026-11-27" });
    expect(presetRange("ultimo_mes", "2026-03-15", custom)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(presetRange("60d", "2026-11-27", custom)).toEqual({ from: "2026-09-29", to: "2026-11-27" });
    expect(presetRange("custom", "2026-11-27", custom)).toBe(custom);
  });
});

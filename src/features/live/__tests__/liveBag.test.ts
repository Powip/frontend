import {
  bagBadge,
  bagDeadline,
  bagDepositLine,
  bagIsActive,
  bagPayNow,
  bagPurchaseBadge,
  bagShippingLine,
} from "../liveBag";

const now = "2026-12-28T15:00:00.000Z"; // 10:00 en Lima

describe("bolsa (punto 18): plazo", () => {
  test("pasado el plazo avisa que hay que enviar", () => {
    expect(bagDeadline("2026-12-27T20:00:00.000Z", now)).toMatchObject({
      label: "Se pasó del plazo · enviar",
      tone: "late",
    });
  });
  test("hoy, mañana y en N días, contando días de Lima", () => {
    expect(bagDeadline("2026-12-29T04:00:00.000Z", now).label).toBe("Se envía hoy");
    expect(bagDeadline("2026-12-29T14:00:00.000Z", now).label).toBe("Se envía mañana");
    expect(bagDeadline("2027-01-03T14:00:00.000Z", now).label).toBe("Se envía en 6 días");
  });
});

describe("bolsa (punto 18): cuentas", () => {
  test("hoy se paga lo de la bolsa, no el total de la compra", () => {
    expect(bagPayNow({ total: 100, bag: { payNow: 30 } as never })).toBe(30);
    expect(bagPayNow({ total: 100 })).toBe(100);
  });
  test("el pie dice el adelanto y lo que falta antes del envío, solo si hay adelanto", () => {
    const money = (n: number) => `S/ ${n}`;
    const bag = { payMode: "DEPOSIT", depositPct: 30, balance: 70 } as never;
    expect(bagDepositLine({ total: 100, bag }, money)).toBe("Adelanto 30% de S/ 100 · falta S/ 70 antes del envío");
    expect(bagDepositLine({ total: 100, bag: { payMode: "FULL" } as never }, money)).toBeNull();
    expect(bagDepositLine({ total: 100 }, money)).toBeNull();
  });
  test("cada compra dice si fue adelanto o pago total", () => {
    expect(bagPurchaseBadge({ payMode: "DEPOSIT", payNow: 30 })).toBe("Adelanto");
    expect(bagPurchaseBadge({ payMode: "FULL", payNow: 100 })).toBe("Pago total");
  });
  test("badge: validando, con saldo o pagado", () => {
    expect(bagBadge({ due: 50, review: 20 }).label).toBe("Validando");
    expect(bagBadge({ due: 50, review: 0 }).label).toBe("Con saldo");
    expect(bagBadge({ due: 0, review: 0 }).label).toBe("Pagado");
  });
  test("solo abierta o cerrándose cuenta como bolsa activa", () => {
    expect(bagIsActive({ status: "OPEN" })).toBe(true);
    expect(bagIsActive({ status: "CLOSING" })).toBe(true);
    expect(bagIsActive({ status: "CLOSED" })).toBe(false);
    expect(bagIsActive(null)).toBe(false);
  });
  test("el envío se cobra al cerrar o ya está pagado", () => {
    const money = (n: number) => `S/ ${n}`;
    expect(bagShippingLine({ shipping: { amount: 10, when: "CLOSING" } }, money)).toBe("Envío S/ 10 al cerrar");
    expect(bagShippingLine({ shipping: { amount: 10, when: "PAID" } }, money)).toBe("Envío pagado");
    expect(bagShippingLine({ shipping: { amount: 0, when: "NONE" } }, money)).toBeNull();
  });
});

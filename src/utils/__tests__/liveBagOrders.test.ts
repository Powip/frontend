import { accumulatingAllows, accumulatingText, isAccumulating } from "../liveBagOrders";

const open = { status: "OPEN", expiresAt: "2026-12-31T15:00:00.000Z" };

describe("liveBagOrders (punto 18)", () => {
  it("solo OPEN y CLOSING cuentan como acumulando", () => {
    expect(isAccumulating(open)).toBe(true);
    expect(isAccumulating({ ...open, status: "CLOSING" })).toBe(true);
    expect(isAccumulating({ ...open, status: "CLOSED" })).toBe(false);
    expect(isAccumulating({ ...open, status: "CANCELLED" })).toBe(false);
    expect(isAccumulating(null)).toBe(false);
    expect(isAccumulating(undefined)).toBe(false);
  });

  it("mientras acumula no se puede pasar a Operaciones", () => {
    expect(accumulatingAllows(open, "PREPARADO", "PAGADO")).toBe(false);
    expect(accumulatingAllows(open, "DESPACHADO", "PAGADO")).toBe(false);
    expect(accumulatingAllows(open, "ANULADO", "PAGADO")).toBe(true);
    expect(accumulatingAllows(open, "PAGADO", "PENDIENTE")).toBe(true);
    expect(accumulatingAllows(open, "PENDIENTE", "PAGADO")).toBe(true);
  });

  it("deja el estado actual y no limita a pedidos sin bolsa abierta", () => {
    expect(accumulatingAllows(open, "PREPARADO", "PREPARADO")).toBe(true);
    expect(accumulatingAllows(null, "PREPARADO", "PAGADO")).toBe(true);
    expect(accumulatingAllows({ ...open, status: "CLOSED" }, "PREPARADO", "PAGADO")).toBe(true);
  });

  it("el texto dice la fecha de envío en hora de Lima o que ya pidió el envío", () => {
    expect(accumulatingText(open)).toBe("Se envía el 31 dic");
    expect(accumulatingText({ status: "OPEN", expiresAt: "2027-01-03T02:00:00.000Z" })).toBe("Se envía el 2 ene");
    expect(accumulatingText({ ...open, status: "CLOSING" })).toBe("Pidió su envío");
  });
});

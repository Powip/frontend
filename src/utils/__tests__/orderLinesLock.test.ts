import { linesSignature, orderLinesLockReason } from "../orderLinesLock";

describe("orderLinesLockReason", () => {
  it.each(["PENDIENTE", "PREPARADO", "LLAMADO", "ASIGNADO_A_GUIA"])(
    "does not lock %s",
    (status) => {
      expect(orderLinesLockReason({ status, guideNumber: "GE-1" })).toBeNull();
    },
  );

  it("En camino with a guide: release it first", () => {
    expect(orderLinesLockReason({ status: "EN_ENVIO", guideNumber: "GE-1" })).toContain(
      "“Liberar de guía actual”",
    );
  });

  it("En camino without a guide or registered in Shalom: does not offer a release that cannot happen", () => {
    expect(orderLinesLockReason({ status: "EN_ENVIO" })).not.toContain("Liberar");
    expect(
      orderLinesLockReason({ status: "EN_ENVIO", guideNumber: "GE-1", shalomStatus: "REGISTRADO" }),
    ).not.toContain("Liberar");
    expect(
      orderLinesLockReason({ status: "EN_ENVIO", guideNumber: "GE-1", shalomStatus: "FALLIDO" }),
    ).toContain("Liberar");
  });

  it("dispatched, delivered and cancelled orders point to a new sale or an exchange", () => {
    expect(orderLinesLockReason({ status: "DESPACHADO" })).toContain("venta nueva");
    expect(
      orderLinesLockReason({ status: "EN_ENVIO", stockState: "dispatched", guideNumber: "GE-1" }),
    ).toContain("venta nueva");
    expect(orderLinesLockReason({ status: "ENTREGADO" })).toContain("«Cambiar producto»");
    expect(orderLinesLockReason({ status: "ANULADO" })).toContain("venta nueva");
  });

  it("the cart signature ignores prices and line order, not quantities or garments", () => {
    const lines = [
      { variantId: "a", quantity: 1, price: 10 },
      { variantId: "b", quantity: 2, price: 5 },
    ];
    expect(linesSignature([...lines].reverse())).toBe(linesSignature(lines));
    expect(linesSignature(lines.map((line) => ({ ...line, price: 1 })))).toBe(
      linesSignature(lines),
    );
    expect(linesSignature([...lines, { variantId: "a", quantity: 1 }])).not.toBe(
      linesSignature(lines),
    );
  });
});

import {
  lineDiscountError,
  quotationLineDiscounts,
  quotationVolumeDiscounts,
  requestedLineDiscount,
} from "../quotationFormPricing";

const line = (over: Record<string, unknown> = {}) => ({
  id: "a",
  name: "Polo",
  quantity: 1,
  unitPrice: 100,
  ...over,
});

describe("descuento por línea en cotizaciones", () => {
  it("2 productos: 10% y S/ 5 c/u dan 20 + 10 de descuento", () => {
    const lines = [
      line({ id: "a", unitPrice: 100, quantity: 1, discountMode: "pct", discountValue: 10 }),
      line({ id: "b", name: "Gorra", unitPrice: 50, quantity: 2, discountMode: "amt", discountValue: 5 }),
    ];
    const result = quotationLineDiscounts(lines, []);
    expect(result.map((d) => d.amount)).toEqual([10, 10]);
    expect(result[0].promoId).toBe("LINE:a");
    expect(result[1].lineIds).toEqual(["b"]);
  });

  it("no descuenta en regalos ni con valor 0", () => {
    const result = quotationLineDiscounts(
      [
        line({ id: "a", isGift: true, discountMode: "pct", discountValue: 50 }),
        line({ id: "b", discountMode: "pct", discountValue: 0 }),
        line({ id: "c" }),
      ],
      [],
    );
    expect(result).toEqual([]);
  });

  it("valida % entre 0 y 100 y S/ no mayor al precio", () => {
    expect(lineDiscountError("pct", 101, 100)).toMatch(/0 y 100/);
    expect(lineDiscountError("pct", -1, 100)).not.toBeNull();
    expect(lineDiscountError("pct", 100, 100)).toBeNull();
    expect(lineDiscountError("amt", 100.01, 100)).not.toBeNull();
    expect(lineDiscountError("amt", 100, 100)).toBeNull();
  });

  it("pack + descuento: se suman sin dejar la línea bajo 0", () => {
    const lines = [line({ id: "a", unitPrice: 99, quantity: 2, packId: "p" })];
    const packs = quotationVolumeDiscounts(lines, [
      { id: "p", name: "2x159", minQty: 2, packPrice: 159 },
    ]);
    expect(packs[0].amount).toBe(39);
    const withLine = quotationLineDiscounts(
      [{ ...lines[0], discountMode: "pct" as const, discountValue: 10 }],
      packs,
    );
    expect(withLine[0].amount).toBe(19.8);
    const capped = quotationLineDiscounts(
      [{ ...lines[0], discountMode: "pct" as const, discountValue: 100 }],
      packs,
    );
    expect(capped[0].amount).toBe(159);
  });

  it("requestedLineDiscount: % sobre el importe y S/ por unidad", () => {
    expect(
      requestedLineDiscount(line({ quantity: 3, unitPrice: 40, discountMode: "pct", discountValue: 25 })),
    ).toBe(30);
    expect(
      requestedLineDiscount(line({ quantity: 3, unitPrice: 40, discountMode: "amt", discountValue: 5 })),
    ).toBe(15);
  });
});

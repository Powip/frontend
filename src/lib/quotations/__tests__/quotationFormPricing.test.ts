import { quotationTab } from "@/components/quotations/quotationHelpers";
import type { QuotationCatalogItem } from "@/types/quotations";
import {
  findVariant,
  giftAmountProgress,
  groupCatalog,
  groupSummary,
  optionStock,
  quotationVolumeDiscounts,
} from "../quotationFormPricing";

const item = (
  id: string,
  attributes: Record<string, string>,
  stockAvailable: number,
  unitPrice = 99,
): QuotationCatalogItem => ({
  productVariantId: id,
  productId: "jean",
  name: "Jean Slim",
  unitPrice,
  stockAvailable,
  attributes,
});

describe("quotationVolumeDiscounts (mismo cálculo que ms-ventas)", () => {
  const pack = { id: "pack-2", name: "Pack 2 Jean Slim", minQty: 2, packPrice: 159 };

  it("keeps each line price and returns the pack as a separate discount line (caso AMELIA)", () => {
    const lines = [{ id: "a", quantity: 2, unitPrice: 99, packId: "pack-2" }];
    expect(quotationVolumeDiscounts(lines, [pack])).toEqual([
      { promoId: "pack-2", label: "Pack 2 Jean Slim (1 × 2)", amount: 39, lineIds: ["a"] },
    ]);
    // El precio de la línea no cambia: 2 × 99 − 39 = 159 en detalle, link, PDF y venta.
    expect(lines[0].unitPrice).toBe(99);
  });

  it("uses the N most expensive units and leaves the rest at full price", () => {
    const lines = [
      { id: "cara", quantity: 1, unitPrice: 120, packId: "pack-2" },
      { id: "barata", quantity: 2, unitPrice: 80, packId: "pack-2" },
    ];
    const [discount] = quotationVolumeDiscounts(lines, [pack]);
    expect(discount.amount).toBe(41); // 120 + 80 − 159
    expect(discount.lineIds).toEqual(["cara", "barata"]);
  });

  it("skips gifts, incomplete packs and packs that would raise the price", () => {
    expect(
      quotationVolumeDiscounts([{ id: "a", quantity: 1, unitPrice: 99, packId: "pack-2" }], [pack]),
    ).toEqual([]);
    expect(
      quotationVolumeDiscounts(
        [{ id: "a", quantity: 2, unitPrice: 99, packId: "pack-2", isGift: true }],
        [pack],
      ),
    ).toEqual([]);
    expect(
      quotationVolumeDiscounts([{ id: "a", quantity: 2, unitPrice: 50, packId: "pack-2" }], [pack]),
    ).toEqual([]);
  });
});

describe("búsqueda agrupada", () => {
  const items = [
    item("v1", { Color: "Azul", Talla: "28" }, 3),
    item("v2", { Color: "Azul", Talla: "30" }, 0),
    item("v3", { Color: "Negro", Talla: "28" }, 2, 109),
  ];

  it("groups variants under the parent with options in the product order", () => {
    const [group] = groupCatalog(items);
    expect(group.variants).toHaveLength(3);
    expect(group.options).toEqual([
      { name: "Color", values: ["Azul", "Negro"] },
      { name: "Talla", values: ["28", "30"] },
    ]);
    expect(groupSummary(group)).toBe("2 colores · 2 tallas");
    expect(group.stockTotal).toBe(5);
    expect([group.minPrice, group.maxPrice]).toEqual([99, 109]);
  });

  it("marks a value without stock and finds the exact variant", () => {
    const [group] = groupCatalog(items);
    expect(optionStock(group, { Color: "Azul" }, "Talla", "30")).toBe(0);
    expect(optionStock(group, { Color: "Azul" }, "Talla", "28")).toBe(3);
    expect(optionStock(group, { Color: "Negro" }, "Talla", "30")).toBe(0);
    expect(findVariant(group, { Color: "Negro" })).toBeNull();
    expect(findVariant(group, { Color: "Negro", Talla: "28" })?.productVariantId).toBe("v3");
  });
});

describe("regalo por monto", () => {
  const promo = {
    id: "g1",
    name: "Polo de regalo",
    type: "GIFT",
    isActive: true,
    status: "ACTIVE",
    giftCondition: "AMOUNT",
    minAmount: 200,
    storeIds: ["store-1"],
    channels: [],
  };

  it("shows how much is missing and applies at the minimum", () => {
    expect(giftAmountProgress([promo], 150, "store-1")).toEqual([
      { id: "g1", name: "Polo de regalo", minAmount: 200, missing: 50 },
    ]);
    expect(giftAmountProgress([promo], 200, "store-1")[0].missing).toBe(0);
  });

  it("ignores other stores, channel-only and inactive promos", () => {
    expect(giftAmountProgress([promo], 150, "store-2")).toEqual([]);
    expect(giftAmountProgress([{ ...promo, channels: ["LIVE"] }], 150, "store-1")).toEqual([]);
    expect(giftAmountProgress([{ ...promo, isActive: false }], 150, "store-1")).toEqual([]);
  });
});

describe("vigencia y pestañas", () => {
  const past = new Date(Date.now() - 86_400_000).toISOString();
  const future = new Date(Date.now() + 86_400_000).toISOString();

  it("an unconfirmed PREVENTA past its date expires", () => {
    expect(quotationTab({ status: "PREVENTA", expiresAt: past })).toBe("VENCIDAS");
    expect(quotationTab({ status: "PREVENTA", expiresAt: future })).toBe("PENDIENTES");
  });

  it("a quotation confirmed by the client never expires and waits in Por convertir", () => {
    expect(quotationTab({ status: "PREVENTA", expiresAt: past, customerConfirmed: true })).toBe(
      "POR_CONVERTIR",
    );
  });

  it("converted ones go to Convertidas even if their date passed", () => {
    expect(quotationTab({ status: "CONVERTIDA", expiresAt: past })).toBe("CONVERTIDAS");
  });
});

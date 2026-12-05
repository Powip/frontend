import { describe, expect, it } from "vitest";
import { toOlvaStandardSize } from "@/features/olva/olva-catalog/mappers/to-olva-standard-size";
import { buildOlvaStandardSizesResponse } from "@/features/olva/olva-catalog/test-utils/olva-catalog.fixtures";
import {
  isOlvaPackageAtDefault,
  olvaDefaultsFromCard,
  pickOlvaCardHeadquarter,
  toOlvaCourierByOrder,
} from "../utils/olva-card-defaults";

// Sobre (sin medidas, 0.5 kg) · XXS 20×15×10 hasta 0.5 kg · S 30×20×15 hasta 2 kg · M 40×30×20 hasta 5 kg
const SIZES = buildOlvaStandardSizesResponse().map(toOlvaStandardSize);
const HEADQUARTERS = [{ id: "12" }, { id: "13" }];

describe("olvaDefaultsFromCard", () => {
  it("without a card there is nothing to preload", () => {
    expect(olvaDefaultsFromCard(null, SIZES, HEADQUARTERS)).toBeNull();
    expect(olvaDefaultsFromCard(undefined, SIZES, HEADQUARTERS)).toBeNull();
  });

  it("takes the weight and the smallest size that holds the card's measures and weight", () => {
    expect(
      olvaDefaultsFromCard(
        { weightKg: 1.5, lengthCm: 25, widthCm: 18, heightCm: 12 },
        SIZES,
        HEADQUARTERS,
      ),
    ).toEqual({ weightKg: 1.5, sizeId: "small", headquarterId: undefined });
  });

  it("compares the measures sorted, whatever side each one is on", () => {
    expect(
      olvaDefaultsFromCard({ weightKg: 1, lengthCm: 12, widthCm: 25, heightCm: 18 }, SIZES, [])
        ?.sizeId,
    ).toBe("small");
  });

  it("skips a size that holds the measures but not the weight", () => {
    expect(
      olvaDefaultsFromCard({ weightKg: 3, lengthCm: 25, widthCm: 18, heightCm: 12 }, SIZES, [])
        ?.sizeId,
    ).toBe("middle");
  });

  it("without a weight on the card, checks the size against the weight the row starts with (1 kg)", () => {
    // XXS holds 10×10×5 but only up to 0.5 kg
    expect(
      olvaDefaultsFromCard({ lengthCm: 10, widthCm: 10, heightCm: 5 }, SIZES, [])?.sizeId,
    ).toBe("small");
  });

  it("leaves the size empty when no size holds the package", () => {
    expect(
      olvaDefaultsFromCard({ weightKg: 1, lengthCm: 50, widthCm: 10, heightCm: 10 }, SIZES, [])
        ?.sizeId,
    ).toBe("");
    expect(
      olvaDefaultsFromCard({ weightKg: 9, lengthCm: 10, widthCm: 10, heightCm: 10 }, SIZES, [])
        ?.sizeId,
    ).toBe("");
  });

  it("without all three measures it does not pick a size (Olva picks it by weight)", () => {
    expect(olvaDefaultsFromCard({ weightKg: 2, lengthCm: 25, widthCm: 18 }, SIZES, [])).toEqual({
      weightKg: 2,
      sizeId: undefined,
      headquarterId: undefined,
    });
  });

  it("without the size catalog it does not pick a size", () => {
    expect(
      olvaDefaultsFromCard({ weightKg: 1, lengthCm: 25, widthCm: 18, heightCm: 12 }, [], [])
        ?.sizeId,
    ).toBeUndefined();
  });

  it("ignores a zero or missing weight", () => {
    expect(olvaDefaultsFromCard({ weightKg: 0 }, SIZES, [])?.weightKg).toBeUndefined();
  });

  it("takes the origin only if it is one of Olva's headquarters", () => {
    expect(olvaDefaultsFromCard({ originHeadquarterId: "13" }, SIZES, HEADQUARTERS)).toEqual({
      weightKg: undefined,
      sizeId: undefined,
      headquarterId: "13",
    });
    expect(
      olvaDefaultsFromCard({ originHeadquarterId: "99" }, SIZES, HEADQUARTERS)?.headquarterId,
    ).toBeUndefined();
  });

  it("does not carry anything about the delivery type (V13: it is not taken from the sale)", () => {
    expect(Object.keys(olvaDefaultsFromCard({ weightKg: 1 }, SIZES, []) ?? {}).sort()).toEqual([
      "headquarterId",
      "sizeId",
      "weightKg",
    ]);
  });
});

describe("isOlvaPackageAtDefault", () => {
  it("is the row as it starts: the default weight and no size", () => {
    expect(isOlvaPackageAtDefault({ weightKg: "1", sizeId: "" })).toBe(true);
    expect(isOlvaPackageAtDefault({ weightKg: "2", sizeId: "" })).toBe(false);
    expect(isOlvaPackageAtDefault({ weightKg: "1", sizeId: "small" })).toBe(false);
  });
});

describe("pickOlvaCardHeadquarter", () => {
  it("is the card's headquarter when every card that has one agrees", () => {
    expect(pickOlvaCardHeadquarter(["13", undefined, "13"])).toBe("13");
    expect(pickOlvaCardHeadquarter(["12", "13"])).toBeUndefined();
    expect(pickOlvaCardHeadquarter([undefined])).toBeUndefined();
  });
});

describe("toOlvaCourierByOrder", () => {
  it("gives each order the courier of its guide and skips guides without one", () => {
    const guideIdByOrder = new Map([
      ["o1", "g1"],
      ["o2", "g2"],
      ["o3", "g3"],
    ]);

    expect(
      toOlvaCourierByOrder(
        [
          { id: "g1", courierId: "c1" },
          { id: "g2", courierId: null },
          { id: "g3", courierId: "c2" },
        ],
        guideIdByOrder,
      ),
    ).toEqual(
      new Map([
        ["o1", "c1"],
        ["o3", "c2"],
      ]),
    );
  });
});

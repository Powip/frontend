import type { OlvaHeadquarter } from "@/features/olva/olva-catalog/models/olva-headquarter";
import type { OlvaStandardSize } from "@/features/olva/olva-catalog/models/olva-standard-size";
import { getOlvaSizeVolume } from "@/features/olva/olva-catalog/utils/get-olva-size-volume";
import type { ProDefaults } from "@/features/shipping/types";
import { SEND_TO_OLVA_DEFAULT_WEIGHT_KG } from "../constants/send-to-olva.constants";

/**
 * FEAT-39 T6 (6.12) — what the Olva courier card preloads in «Registrar en Olva». The delivery type is not here on
 * purpose: it is not taken from the sale (V13), home delivery forces online payment.
 */
export interface OlvaCardDefaults {
  weightKg?: number;
  /** A standard size that holds the card's package; "" when none does; undefined without measures or catalog. */
  sizeId?: string;
  headquarterId?: string;
}

const positive = (n: unknown) =>
  typeof n === "number" && Number.isFinite(n) && n > 0 ? n : undefined;

const descending = (values: readonly number[]) => [...values].sort((a, b) => b - a);

/** The smallest standard size whose (sorted) measures hold the package's and that supports its weight. */
function smallestSizeThatHolds(
  sizes: readonly OlvaStandardSize[],
  measures: readonly number[],
  weightKg: number,
): OlvaStandardSize | undefined {
  const wanted = descending(measures);

  return sizes
    .filter((size) => {
      const { lengthCm, widthCm, heightCm } = size;

      // The envelope has no measures: it cannot be said to hold a box
      if (lengthCm === null || widthCm === null || heightCm === null) return false;

      const offered = descending([lengthCm, widthCm, heightCm]);

      return size.maxWeightKg >= weightKg && wanted.every((cm, i) => cm <= offered[i]);
    })
    .sort(
      (a, b) => getOlvaSizeVolume(a) - getOlvaSizeVolume(b) || a.maxWeightKg - b.maxWeightKg,
    )[0];
}

export function olvaDefaultsFromCard(
  pro: ProDefaults | null | undefined,
  sizes: readonly OlvaStandardSize[],
  headquarters: readonly Pick<OlvaHeadquarter, "id">[],
): OlvaCardDefaults | null {
  if (!pro) return null;

  const weightKg = positive(pro.weightKg);
  const measures = [pro.lengthCm, pro.widthCm, pro.heightCm].map(positive);
  const hasMeasures = measures.every((cm) => cm !== undefined);
  // Without a weight on the card the row keeps the default one, so the size has to support that
  const size =
    hasMeasures && sizes.length > 0
      ? (smallestSizeThatHolds(
          sizes,
          measures as number[],
          weightKg ?? SEND_TO_OLVA_DEFAULT_WEIGHT_KG,
        )?.id ?? "")
      : undefined;
  const headquarterId = headquarters.some((item) => item.id === pro.originHeadquarterId)
    ? pro.originHeadquarterId
    : undefined;

  return { weightKg, sizeId: size, headquarterId };
}

/** The row is still as it started (default weight, no size): only then the card may fill its package. */
export function isOlvaPackageAtDefault(pkg: { weightKg?: unknown; sizeId?: unknown }): boolean {
  return String(pkg.weightKg ?? "") === String(SEND_TO_OLVA_DEFAULT_WEIGHT_KG) && !pkg.sizeId;
}

/** The origin of the lot is one: the cards' headquarter only when every card that has one agrees. */
export function pickOlvaCardHeadquarter(ids: readonly (string | undefined)[]): string | undefined {
  const distinct = new Set(ids.filter((id): id is string => Boolean(id)));

  return distinct.size === 1 ? [...distinct][0] : undefined;
}

/** Several guides: order id → the courier of the guide it is sent with (guides without a courier are left out). */
export function toOlvaCourierByOrder(
  guides: readonly { id: string; courierId?: string | null }[],
  guideIdByOrder: ReadonlyMap<string, string>,
): Map<string, string> {
  const courierByGuide = new Map(
    guides.flatMap((guide) => (guide.courierId ? [[guide.id, guide.courierId] as const] : [])),
  );

  return new Map(
    [...guideIdByOrder].flatMap(([orderId, guideId]) => {
      const courierId = courierByGuide.get(guideId);

      return courierId ? [[orderId, courierId] as const] : [];
    }),
  );
}

import { useQueries } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useOlvaHeadquarters } from "@/features/olva/olva-catalog/hooks/use-olva-headquarters";
import { useOlvaStandardSizes } from "@/features/olva/olva-catalog/hooks/use-olva-standard-sizes";
import { getCourierCard } from "@/features/shipping/shippingService";
import type { OlvaFormSetters } from "../utils/apply-olva-origin";
import {
  isOlvaPackageAtDefault,
  olvaDefaultsFromCard,
  pickOlvaCardHeadquarter,
} from "../utils/olva-card-defaults";

/** What the card put in a row, as the form holds it (text), to show the pill while it stays. */
export interface OlvaCardPackageMark {
  weightKg?: string;
  sizeId?: string;
}

/** FEAT-39 T6 (6.12) — what came from the Olva courier card in this opening. */
export interface OlvaCardMarks {
  /** The origin the card chose (only when none was chosen yet). */
  headquarterId?: string;
  packages: ReadonlyMap<string, OlvaCardPackageMark>;
}

const NO_MARKS: OlvaCardMarks = { packages: new Map() };

export const OlvaCardMarksContext = createContext<OlvaCardMarks>(NO_MARKS);

export const useOlvaCardMarks = () => useContext(OlvaCardMarksContext);

interface UseOlvaCardDefaultsParams {
  companyId: string | undefined;
  /** Row (order id) → the courier of its guide. Rows without one are left as they are. */
  courierIdByItemKey: ReadonlyMap<string, string>;
  form: OlvaFormSetters;
  /** Writes the origin into the rows the same way choosing it in «Sede de origen» does. */
  applyOrigin: (headquarterId: string) => void;
}

/**
 * Reads the card of each courier (once per courier) and, once per opening, preloads the package of the rows that
 * are still as they started and the origin if none was chosen. If a card cannot be read, its rows stay as always.
 */
export function useOlvaCardDefaults({
  companyId: providedCompanyId,
  courierIdByItemKey,
  form,
  applyOrigin,
}: UseOlvaCardDefaultsParams): OlvaCardMarks {
  const { auth } = useAuth();
  const companyId = providedCompanyId || auth?.company?.id;
  const courierIds = useMemo(
    () => (companyId ? [...new Set(courierIdByItemKey.values())] : []),
    [companyId, courierIdByItemKey],
  );
  const cards = useQueries({
    queries: courierIds.map((courierId) => ({
      queryKey: ["courier-card", companyId, courierId],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        getCourierCard(companyId as string, courierId, signal),
      // Not kept between openings: a card edited meanwhile is read again (one read per courier while it is open)
      staleTime: 0,
      gcTime: 0,
      retry: false,
      refetchOnWindowFocus: false,
    })),
  });
  const sizes = useOlvaStandardSizes();
  const headquarters = useOlvaHeadquarters();
  const [marks, setMarks] = useState(NO_MARKS);
  const appliedRef = useRef(false);
  const settled =
    courierIds.length > 0 &&
    cards.every((card) => !card.isPending && !card.isFetching) &&
    !sizes.isPending &&
    !headquarters.isPending;

  useEffect(() => {
    if (!settled || appliedRef.current) return;
    appliedRef.current = true;

    const proByCourier = new Map(
      courierIds.map((courierId, position) => {
        const card = cards[position]?.data;

        return [
          courierId,
          card?.profile?.integration === "OLVA" ? card.profile.proDefaults : null,
        ] as const;
      }),
    );
    const items = form.getValues("items");
    const defaults = items.map((item) => {
      const courierId = courierIdByItemKey.get(item.itemKey);

      return olvaDefaultsFromCard(
        courierId ? proByCourier.get(courierId) : null,
        sizes.data ?? [],
        headquarters.data ?? [],
      );
    });
    const packages = new Map<string, OlvaCardPackageMark>();

    items.forEach((item, index) => {
      const fromCard = defaults[index];

      if (!fromCard || !isOlvaPackageAtDefault(item.package)) return;

      const mark: OlvaCardPackageMark = {};

      if (fromCard.weightKg !== undefined) {
        mark.weightKg = String(fromCard.weightKg);
        form.setValue(`items.${index}.package.weightKg`, mark.weightKg);
      }
      if (fromCard.sizeId) {
        mark.sizeId = fromCard.sizeId;
        form.setValue(`items.${index}.package.sizeId`, fromCard.sizeId);
      }
      if (mark.weightKg !== undefined || mark.sizeId !== undefined)
        packages.set(item.itemKey, mark);
    });

    const headquarterId = pickOlvaCardHeadquarter(defaults.map((item) => item?.headquarterId));
    const appliesOrigin = Boolean(headquarterId) && !items[0]?.origin?.headquarterId;

    if (appliesOrigin && headquarterId) applyOrigin(headquarterId);
    if (packages.size > 0 || appliesOrigin) {
      setMarks({ headquarterId: appliesOrigin ? headquarterId : undefined, packages });
    }
  }, [
    settled,
    cards,
    courierIds,
    courierIdByItemKey,
    sizes.data,
    headquarters.data,
    form,
    applyOrigin,
  ]);

  return marks;
}

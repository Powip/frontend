import type { OlvaAgency } from "@/features/olva/olva-agency/models/olva-agency";
import { normalizeOlvaPlaceName } from "@/features/olva/shared/utils/normalize-olva-place-name";

interface SuggestOlvaAgencyParams {
  /** Where the picker landed for the customer's address. */
  place: { department: string; province: string; district: string };
  customer:
    | { city?: string | null; province?: string | null; district?: string | null }
    | null
    | undefined;
  /** The agencies Olva has in that place. */
  agencies: readonly OlvaAgency[];
}

function isSamePlace(place: string, candidates: readonly (string | null | undefined)[]): boolean {
  const key = normalizeOlvaPlaceName(place);

  return key !== "" && candidates.some((candidate) => normalizeOlvaPlaceName(candidate) === key);
}

/**
 * The agency to propose for an order: the only one in the customer's district. The picker also
 * accepts names that look alike («San Juan» in «San Juan de Miraflores»), which is fine to start a
 * search but not to choose for someone, so here the three levels must be the same place.
 */
export function suggestOlvaAgency({
  place,
  customer,
  agencies,
}: SuggestOlvaAgencyParams): OlvaAgency | undefined {
  if (!customer || agencies.length !== 1) return undefined;

  const cityOrProvince = [customer.city, customer.province];
  const isExact =
    isSamePlace(place.department, cityOrProvince) &&
    isSamePlace(place.province, cityOrProvince) &&
    isSamePlace(place.district, [customer.district]);

  return isExact ? agencies[0] : undefined;
}

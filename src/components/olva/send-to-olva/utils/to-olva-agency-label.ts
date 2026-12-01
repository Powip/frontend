import type { OlvaAgency } from "@/features/olva/olva-agency/models/olva-agency";

/** How an agency is shown, and the name that travels with the shipment to the order's tracking. */
export const toOlvaAgencyLabel = (agency: Pick<OlvaAgency, "name" | "address">): string =>
  `${agency.name} — ${agency.address}`;

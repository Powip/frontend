import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import { olvaAgencyQueries } from "@/features/olva/olva-agency/queries/olva-agency.queries";
import type { SendToOlvaFormValues } from "../components/fields/olva-form-types";
import { suggestOlvaAgency } from "../utils/suggest-olva-agency";
import { toOlvaAgencyLabel } from "../utils/to-olva-agency-label";
import { useOlvaAgencyCascade } from "./use-olva-agency-cascade";

/**
 * Fills the agency of a row when there is a single one in the customer's district. It does it once
 * and only over an empty field: what the person chooses (or clears) is never overwritten.
 */
export function useOlvaAgencySuggestion(index: number, customer: OrderDetail["customer"]) {
  const { control, setValue } = useFormContext<SendToOlvaFormValues>();
  const queryClient = useQueryClient();
  const agencyCode = useWatch({ control, name: `items.${index}.destination.agencyCode` });
  const [suggestedCode, setSuggestedCode] = useState("");
  const isDone = useRef(Boolean(agencyCode));
  const { department, province, district, agencies } = useOlvaAgencyCascade({
    department: [customer?.city, customer?.province],
    province: [customer?.province, customer?.city],
    district: [customer?.district],
  });
  const suggestion = agencies.isSuccess
    ? suggestOlvaAgency({
        place: { department, province, district },
        customer,
        agencies: agencies.data,
      })
    : undefined;

  useEffect(() => {
    if (agencyCode) isDone.current = true;
    if (isDone.current || !suggestion) return;

    isDone.current = true;
    // The quote needs this agency's ubigeo: seed the detail cache, no extra request
    queryClient.setQueryData(olvaAgencyQueries.detail(suggestion.code).queryKey, suggestion);
    setValue(`items.${index}.destination.agencyLabel`, toOlvaAgencyLabel(suggestion));
    setValue(`items.${index}.destination.agencyCode`, suggestion.code);
    setSuggestedCode(suggestion.code);
  }, [agencyCode, suggestion, index, queryClient, setValue]);

  return { isSuggested: Boolean(agencyCode) && agencyCode === suggestedCode };
}

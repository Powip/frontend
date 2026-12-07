import type { UseFormGetValues, UseFormSetValue } from "react-hook-form";
import { OLVA_WHO_PAYS_OPTIONS } from "@/features/olva/shared/constants/olva-enums.constants";
import type { SendToOlvaFormValues } from "../components/fields/olva-form-types";
import { isOlvaHomeRow } from "./derive-olva-lot-payer";

export interface OlvaFormSetters {
  getValues: UseFormGetValues<SendToOlvaFormValues>;
  setValue: UseFormSetValue<SendToOlvaFormValues>;
}

/**
 * One guide (lot): the origin goes into every row and the payer is chosen again, since what the old headquarter
 * accepted may not be accepted by the new one. Home deliveries are always paid online.
 */
export function applyOlvaLotOrigin(
  { getValues, setValue }: OlvaFormSetters,
  headquarterId: string,
) {
  getValues("items").forEach((item, index) => {
    setValue(`items.${index}.origin.headquarterId`, headquarterId, { shouldValidate: false });
    setValue(
      `items.${index}.whoPays`,
      isOlvaHomeRow(item) ? OLVA_WHO_PAYS_OPTIONS.ONLINE : undefined,
    );
    setValue(`items.${index}.paymentMethod`, undefined);
  });
}

/** Several guides: the recipient always pays, so only the origin changes. */
export function applyOlvaBulkOrigin(
  { getValues, setValue }: OlvaFormSetters,
  headquarterId: string,
) {
  getValues("items").forEach((_, index) => {
    setValue(`items.${index}.origin.headquarterId`, headquarterId);
  });
}

import type {
  BulkCreateOlvaShipmentsFormInput,
  BulkCreateOlvaShipmentsFormValues,
} from "@/features/olva/olva-shipment/schemas/olva-bulk-shipments.schema";
import type { buildSendToOlvaSchema } from "./build-send-to-olva-schema";

const MISSING_BY_FIELD: readonly (readonly [path: string, text: string])[] = [
  ["origin", "Falta la sede de origen"],
  ["destination", "Falta la agencia"],
  ["package.articleId", "Falta la categoría"],
  ["package.weightKg", "Revisa el peso"],
  ["package.declaredValue", "Revisa el valor declarado"],
  ["recipient", "Revisa los datos del cliente"],
];
const MISSING_OTHER = "Revisa los datos del pedido";

/** What a row lacks, in the order the person would fix it, from the paths the schema complained about. */
function describeMissing(paths: readonly string[]): string {
  const found = MISSING_BY_FIELD.find(([field]) =>
    paths.some((path) => path === field || path.startsWith(`${field}.`)),
  );

  return found?.[1] ?? MISSING_OTHER;
}

/**
 * Splits the lot in the rows that can be registered now (already validated and typed) and the ones
 * that still lack something. Each row is validated on its own, so one never holds the others back.
 */
export function splitOlvaReadyItems(
  schema: ReturnType<typeof buildSendToOlvaSchema>,
  { senderProfileId, items }: BulkCreateOlvaShipmentsFormInput,
): {
  ready: BulkCreateOlvaShipmentsFormValues["items"];
  missing: Map<string, string>;
} {
  const ready: BulkCreateOlvaShipmentsFormValues["items"] = [];
  const missing = new Map<string, string>();

  for (const item of items) {
    const parsed = schema.safeParse({ senderProfileId, items: [item] });

    if (parsed.success) {
      ready.push(...parsed.data.items);
    } else {
      // ["items", 0, "package", "weightKg"] -> "package.weightKg"
      const paths = parsed.error.issues.map(({ path }) => path.slice(2).join("."));

      missing.set(item.itemKey, describeMissing(paths));
    }
  }

  return { ready, missing };
}

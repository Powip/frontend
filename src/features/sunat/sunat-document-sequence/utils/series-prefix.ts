import { SUNAT_DOCUMENT_TYPES } from "../../sunat-document/enums/sunat-document.enums";

/**
 * Letter an electronic series must start with to be issued from Powip:
 * facturas F (F001), boletas B (B001). SUNAT rejects any other series for
 * these types, e.g. EB01, the series of SUNAT's own free system (SEE-SOL).
 * Same rule as ms-sunat (domain/sunat-document-sequence/series-prefix.ts).
 */
const REQUIRED_SERIES_PREFIX: Partial<Record<string, string>> = {
  [SUNAT_DOCUMENT_TYPES.INVOICE]: "F",
  [SUNAT_DOCUMENT_TYPES.SALES_RECEIPT]: "B",
};

/** Required first letter of the series for `taxDocumentType`, or null if any is accepted. */
export function requiredSeriesPrefix(taxDocumentType: string): string | null {
  return REQUIRED_SERIES_PREFIX[taxDocumentType] ?? null;
}

/** True when Powip can issue `taxDocumentType` documents under `series`. */
export function isSeriesAllowedForType(taxDocumentType: string, series: string): boolean {
  const prefix = requiredSeriesPrefix(taxDocumentType);

  return prefix === null || series.trim().toUpperCase().startsWith(prefix);
}

/** Plain-Spanish reason why `series` can't be used, or null when it can. */
export function seriesPrefixProblem(taxDocumentType: string, series: string): string | null {
  const prefix = requiredSeriesPrefix(taxDocumentType);

  if (prefix === null || isSeriesAllowedForType(taxDocumentType, series)) {
    return null;
  }

  const kind = taxDocumentType === SUNAT_DOCUMENT_TYPES.INVOICE ? "factura" : "boleta";

  return `La serie ${series} no sirve para emitir ${kind}s desde Powip: SUNAT la rechaza. Una serie de ${kind} debe empezar con ${prefix} (por ejemplo ${prefix}001).`;
}

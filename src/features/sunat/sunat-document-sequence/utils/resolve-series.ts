import type { SunatDocumentType } from "../../sunat-document/enums/sunat-document.enums";
import type { SunatDocumentSequence } from "../models/sunat-document-sequence";

export const NO_SERIES_MESSAGE = "No hay serie para este comprobante";

export class NoSeriesError extends Error {
  constructor() {
    super(NO_SERIES_MESSAGE);
    this.name = "NoSeriesError";
  }
}

export interface ResolvedSeries {
  series: string;
  /** "punto" = asignada al punto de venta; "general" = la predeterminada del tipo. */
  source: "punto" | "general";
}

/**
 * Serie que lleva un comprobante del POS: la asignada al punto de venta; si el punto no tiene,
 * la predeterminada del tipo (sin punto asignado); si no hay ninguna, error claro.
 * Una serie de OTRO punto nunca se usa como respaldo.
 */
export function resolveSeries(
  sequences: SunatDocumentSequence[],
  taxDocumentType: SunatDocumentType,
  posPointId?: string | null,
): ResolvedSeries {
  const ofType = sequences.filter((sequence) => sequence.taxDocumentType === taxDocumentType);

  if (posPointId) {
    const own = ofType.find((sequence) => sequence.posPointId === posPointId);

    if (own) {
      return { series: own.series, source: "punto" };
    }
  }

  const general = ofType.filter((sequence) => !sequence.posPointId);
  const fallback = general.find((sequence) => sequence.isDefault) ?? general[0];

  if (!fallback) {
    throw new NoSeriesError();
  }

  return { series: fallback.series, source: "general" };
}

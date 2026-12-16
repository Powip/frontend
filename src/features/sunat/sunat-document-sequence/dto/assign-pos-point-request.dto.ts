import type { SunatDocumentType } from "../../sunat-document/enums/sunat-document.enums";

/**
 * Asigna una serie existente a un punto de venta del POS (PATCH /sunat-document-sequences/pos-point).
 * `posPointId: null` la devuelve a serie general. Un punto tiene una sola serie por tipo: si ya tenía
 * otra del mismo tipo, el backend la libera.
 */
export interface AssignPosPointRequestDto {
  taxDocumentType: SunatDocumentType;
  series: string;

  /** RUC emisor. Omitido = el predeterminado de la empresa. */
  sunatProfileId?: string;

  posPointId: string | null;
}

import {
  OLVA_DOCUMENTS_ARTICLE_ID,
  OLVA_ENVELOPE_MAX_WEIGHT_KG,
  OLVA_ENVELOPE_SIZE_ID,
} from "../constants/olva-shipment.constants";

export const OLVA_PACKAGE_CATEGORY_REQUIRED_MESSAGE = `Elige la categoría del artículo: «Documentos» (la que Olva usa si no eliges ninguna) solo vale para un sobre de hasta ${OLVA_ENVELOPE_MAX_WEIGHT_KG} kg`;

interface OlvaPackageSize {
  sizeId?: string;
  weightKg: number;
}

/** An envelope, or an automatic size that fits one (Olva picks the size by weight). */
export function mayBeOlvaEnvelope({ sizeId, weightKg }: OlvaPackageSize): boolean {
  return sizeId
    ? sizeId === OLVA_ENVELOPE_SIZE_ID
    : weightKg > 0 && weightKg <= OLVA_ENVELOPE_MAX_WEIGHT_KG;
}

/**
 * Olva files a package without category as DOCUMENTOS and only an envelope may carry it: a box
 * gets a 422, whoever pays. Mirrors ms-integrations: check-package-category.helper.ts
 */
export function needsOlvaPackageCategory(item: OlvaPackageSize & { articleId?: number }): boolean {
  const isDocuments = item.articleId === undefined || item.articleId === OLVA_DOCUMENTS_ARTICLE_ID;

  return isDocuments && !mayBeOlvaEnvelope(item);
}

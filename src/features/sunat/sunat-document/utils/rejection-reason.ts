import type { SunatDocument } from "../models/sunat-document.model";
import { decodeHtmlEntities } from "./decode-html-entities";
import { findSunatError } from "./find-sunat-error";

/** Why SUNAT did not take a document, in the same words as the «Rechazado» dialog. */
export function getRejectionReason(
  document: Pick<SunatDocument, "sunatCode" | "sunatDescription" | "observations">,
): string {
  return (
    findSunatError(document.sunatCode, document.sunatDescription)?.desc ??
    decodeHtmlEntities(
      document.observations || document.sunatDescription || "SUNAT rechazó el comprobante",
    )
  );
}

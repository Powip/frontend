import {
  DEFAULT_SUNAT_DOCUMENT_SEQUENCES,
  SUNAT_DOCUMENT_TYPES,
  type SunatDocumentType,
} from "../../sunat-document/enums/sunat-document.enums";
import type { SunatDocumentSequence } from "../../sunat-document-sequence/models/sunat-document-sequence";
import type { SolVerificationDto } from "../dto/sunat-profile-saved-response.dto";
import type { SunatProfile } from "../models/sunat-profile";
import { getCertificateStatus } from "./get-certificate-status";
import { isNuevoRus } from "./tax-regime";

export type ChecklistState = "ok" | "warn" | "bad" | "pending";

export interface ChecklistItem {
  key: "certificate" | "sol" | "series" | "defaults";
  label: string;
  state: ChecklistState;
  detail: string;
}

/** Series the issuer needs to issue: Nuevo RUS only issues boletas. */
export function requiredSeriesFor(profile: Pick<SunatProfile, "taxRegime">) {
  const types: SunatDocumentType[] = isNuevoRus(profile.taxRegime)
    ? [SUNAT_DOCUMENT_TYPES.SALES_RECEIPT]
    : [SUNAT_DOCUMENT_TYPES.INVOICE, SUNAT_DOCUMENT_TYPES.SALES_RECEIPT];

  return DEFAULT_SUNAT_DOCUMENT_SEQUENCES.filter((definition) =>
    types.includes(definition.taxDocumentType),
  );
}

export function seriesLabel(profile: Pick<SunatProfile, "taxRegime">): string {
  return requiredSeriesFor(profile)
    .map((definition) => definition.series)
    .join("/");
}

function formatDate(date: Date): string {
  return date.toLocaleDateString("es-PE", { timeZone: "America/Lima" });
}

/**
 * What a RUC still needs before it can issue, item by item:
 * certificate in force, SOL checked with SUNAT, factura/boleta series created
 * and marked as default. `solVerification` only exists in the session that
 * saved it: ms-sunat doesn't store it, so after a reload SOL reads "no verificada".
 */
export function buildSunatProfileChecklist(
  profile: SunatProfile,
  solVerification: SolVerificationDto | null | undefined,
  sequences: SunatDocumentSequence[] | undefined,
): ChecklistItem[] {
  const certificate = getCertificateStatus(profile);
  const required = requiredSeriesFor(profile);
  const list = sequences ?? [];

  const missingSeries = required.filter(
    (definition) =>
      !list.some((sequence) => sequence.taxDocumentType === definition.taxDocumentType),
  );
  const missingDefaults = required.filter(
    (definition) =>
      !list.some(
        (sequence) => sequence.taxDocumentType === definition.taxDocumentType && sequence.isDefault,
      ),
  );

  const certificateItem: ChecklistItem = {
    key: "certificate",
    label: "Certificado",
    state:
      certificate.status === "ok"
        ? "ok"
        : certificate.status === "warn"
          ? "warn"
          : certificate.status === "bad"
            ? "bad"
            : "pending",
    detail:
      certificate.status === "bad"
        ? "Vencido: sube uno vigente."
        : certificate.status === "warn"
          ? `Vence en ${certificate.daysToExpire} ${certificate.daysToExpire === 1 ? "día" : "días"}: renuévalo.`
          : profile.certificateValidUntil
            ? `Vigente hasta el ${formatDate(profile.certificateValidUntil)}.`
            : "Sin fecha de vencimiento.",
  };

  const solItem: ChecklistItem =
    solVerification?.status === "VALID"
      ? { key: "sol", label: "Clave SOL", state: "ok", detail: "Verificada con SUNAT." }
      : solVerification?.status === "NOT_AUTHORIZED"
        ? {
            key: "sol",
            label: "Clave SOL",
            state: "warn",
            detail: "SUNAT reconoce el usuario, pero no tiene permiso para emitir.",
          }
        : {
            key: "sol",
            label: "Clave SOL",
            state: "pending",
            detail: "No verificada: guardada, se comprueba en el primer envío a SUNAT.",
          };

  const seriesItem: ChecklistItem =
    sequences === undefined
      ? { key: "series", label: "Series", state: "pending", detail: "Consultando series…" }
      : missingSeries.length === 0
        ? {
            key: "series",
            label: "Series",
            state: "ok",
            detail: `Creadas: ${required.map((definition) => definition.series).join(", ")} o equivalentes.`,
          }
        : {
            key: "series",
            label: "Series",
            state: "bad",
            detail: `Falta crear ${missingSeries.map((definition) => definition.series).join(" y ")}.`,
          };

  const defaultsItem: ChecklistItem =
    sequences === undefined
      ? {
          key: "defaults",
          label: "Predeterminado",
          state: "pending",
          detail: "Consultando series…",
        }
      : missingDefaults.length === 0
        ? {
            key: "defaults",
            label: "Predeterminado",
            state: "ok",
            detail: "Cada comprobante tiene su serie predeterminada.",
          }
        : {
            key: "defaults",
            label: "Predeterminado",
            state: "bad",
            detail: `Falta serie predeterminada para ${missingDefaults
              .map((definition) =>
                definition.taxDocumentType === SUNAT_DOCUMENT_TYPES.INVOICE
                  ? "facturas"
                  : "boletas",
              )
              .join(" y ")}.`,
          };

  return [certificateItem, solItem, seriesItem, defaultsItem];
}

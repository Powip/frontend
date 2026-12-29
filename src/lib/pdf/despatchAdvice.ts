import type { DespatchAdvice } from "@/features/sunat/despatch-advice/types/despatch-advice.types";
import {
  GRE_DOCUMENT_TYPE_LABEL,
  GRE_MODE_LABEL,
  GRE_REASON_LABEL,
  GRE_STATUS_LABEL,
  GRE_VOIDED_IN_SOL_LABEL,
} from "@/features/sunat/despatch-advice/utils/gre-form";
import type { PdfDocSpec } from "./document";

// FEAT-24 H12 — representación impresa de la guía de remisión remitente, armada
// con el helper común de H10-B a partir de lo que guardó ms-sunat (el backend no
// devuelve PDF). El QR (link de SUNAT del CDR) va solo cuando SUNAT la aceptó.

const day = (value: string) => {
  const [year, month, date] = value.split("-");
  return year && month && date ? `${date}/${month}/${year}` : value;
};

const place = (value: { address: string; establishmentCode?: string | null } | undefined) => value?.address ?? "—";

/**
 * Nombres INEI del ubigeo de un punto (los da ms-sunat a partir del código). La guía solo guarda
 * la dirección escrita y el código: sin estos nombres el papel no dice distrito ni provincia, y
 * las agencias leen el papel, no el QR.
 */
export interface DespatchAdvicePlaceNames {
  department: string;
  province: string;
  district: string;
}

const placeName = (value: string | null | undefined) => value?.trim() || "—";

const placeRow = (
  label: string,
  point: { address: string; ubigeo: string; establishmentCode?: string | null } | undefined,
  names: DespatchAdvicePlaceNames | null | undefined,
): string[] => [
  label,
  place(point),
  placeName(names?.district),
  placeName(names?.province),
  placeName(names?.department),
  point?.ubigeo ?? "—",
  point?.establishmentCode ?? "—",
];

/** Emisor de la guía: RUC, razón social y dirección del perfil SUNAT que la emitió. */
export interface DespatchAdviceIssuer {
  ruc: string;
  razonSocial: string;
  direccion?: string | null;
}

export interface DespatchAdvicePdfOptions {
  /**
   * Emisor (multi-RUC: puede no ser la empresa de la sesión). Va en el encabezado en lugar de la
   * empresa; se ignora si su RUC no es el de la guía.
   */
  issuer?: DespatchAdviceIssuer | null;
  /** QR del link de SUNAT como data URL PNG. */
  qrDataUrl?: string | null;
  /** Distrito, provincia y departamento de la partida y la llegada (por su ubigeo). */
  places?: { origin?: DespatchAdvicePlaceNames | null; destination?: DespatchAdvicePlaceNames | null };
}

export function despatchAdvicePdfSpec(advice: DespatchAdvice, options: DespatchAdvicePdfOptions = {}): PdfDocSpec {
  const payload = advice.payload;
  const issuer = options.issuer && options.issuer.ruc === advice.rucIssuer ? options.issuer : null;
  // Dada de baja en SUNAT SOL: ya no sirve para trasladar, aunque su estado siga «aceptada».
  const voidedInSol = Boolean(advice.voidedInSolAt);
  const accepted = !voidedInSol && (advice.status === "ACCEPTED" || advice.status === "ACCEPTED_WITH_OBSERVATION");
  const recipient = payload.recipient
    ? `${GRE_DOCUMENT_TYPE_LABEL[payload.recipient.identityDocumentType] ?? "Doc."} ${payload.recipient.identityDocumentNumber} · ${payload.recipient.name}`
    : "La propia empresa";
  const related = (payload.relatedDocuments ?? []).map((document) => `${document.documentType === "01" ? "Factura" : "Boleta"} ${document.number}`).join(", ");

  const transportRows: Array<[string, string]> =
    payload.transportMode === "01"
      ? [
          ["Transportista", payload.carrier ? `RUC ${payload.carrier.ruc} · ${payload.carrier.name}` : "—"],
          ...(payload.carrier?.mtcRegistrationNumber ? ([["Registro MTC", payload.carrier.mtcRegistrationNumber]] as Array<[string, string]>) : []),
        ]
      : [
          ["Placa", payload.vehicle?.plate ?? "—"],
          ...(payload.drivers ?? []).map(
            (driver, index): [string, string] => [
              index === 0 ? "Conductor" : `Conductor ${index + 1}`,
              `${GRE_DOCUMENT_TYPE_LABEL[driver.identityDocumentType] ?? "Doc."} ${driver.identityDocumentNumber} · ${driver.firstName} ${driver.familyName} · Licencia ${driver.licenseNumber}`,
            ],
          ),
        ];

  return {
    title: "Guía de remisión remitente",
    number: advice.number,
    date: day(advice.issueDate),
    meta: [
      ["Emisor", issuer ? `${issuer.razonSocial} · RUC ${advice.rucIssuer}` : `RUC ${advice.rucIssuer}`],
      ["Estado SUNAT", voidedInSol ? GRE_VOIDED_IN_SOL_LABEL : (GRE_STATUS_LABEL[advice.status] ?? advice.status)],
      [
        "Motivo",
        `${advice.transferReason} · ${GRE_REASON_LABEL[advice.transferReason] ?? ""}${
          payload.transferReasonDescription ? ` (${payload.transferReasonDescription})` : ""
        }`,
      ],
      ["Modalidad", `${advice.transportMode} · ${GRE_MODE_LABEL[advice.transportMode] ?? ""}`],
      [advice.transportMode === "01" ? "Entrega al transportista" : "Inicio del traslado", day(payload.transferStartDate)],
      ["Peso bruto / bultos", `${payload.grossWeightKg} kg · ${payload.packageCount} bulto(s)`],
      ["Destinatario", recipient],
      ["Referencia", advice.externalReference ?? "—"],
      ["Comprobante relacionado", related || "—"],
    ],
    tables: [
      {
        title: "Partida y llegada",
        head: ["Punto", "Dirección", "Distrito", "Provincia", "Departamento", "Ubigeo", "Establec."],
        rows: [
          placeRow("Partida", payload.origin, options.places?.origin),
          placeRow("Llegada", payload.destination, options.places?.destination),
        ],
      },
      { title: "Transporte", head: ["Dato", "Detalle"], rows: transportRows },
      {
        title: "Bienes trasladados",
        head: ["#", "Código", "Descripción", "Cantidad", "Unidad"],
        rows: payload.items.map((item, index) => [String(index + 1), item.code ?? "—", item.description, String(item.quantity), item.unitCode]),
        align: ["right", "left", "left", "right", "left"],
      },
    ],
    note: voidedInSol
      ? "Sin validez para trasladar mercadería: esta guía fue dada de baja en SUNAT SOL."
      : accepted
      ? `Representación impresa de la guía de remisión electrónica remitente.${payload.note ? ` Nota: ${payload.note}` : ""}`
      : `Sin validez para trasladar mercadería: SUNAT todavía no aceptó esta guía (${(GRE_STATUS_LABEL[advice.status] ?? advice.status).toLowerCase()}).`,
    ...(accepted && options.qrDataUrl ? { image: { dataUrl: options.qrDataUrl, caption: "Consulta esta guía en SUNAT escaneando el código QR." } } : {}),
    fileName: `GRE-${advice.rucIssuer}-${advice.number}`,
    ...(issuer ? { issuer: { name: issuer.razonSocial, ruc: advice.rucIssuer, address: issuer.direccion || null } } : {}),
  };
}

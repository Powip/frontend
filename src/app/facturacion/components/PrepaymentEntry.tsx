import { Loader2, Printer } from "lucide-react";
import { IssuerLabel } from "@/app/facturacion/components/IssuerLabel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TAX_DOCUMENT_STATUSES } from "@/features/sunat/shared/types/sunat.types";
import type { SunatDocument } from "@/features/sunat/sunat-document/models/sunat-document.model";
import { documentNumberOf, grandTotalOf } from "@/features/sunat/sunat-document/utils/prepayments";
import { getRejectionReason } from "@/features/sunat/sunat-document/utils/rejection-reason";
import { getVoidStatusBadge } from "@/features/sunat/sunat-document/utils/void-status";
import type { SunatProfile } from "@/features/sunat/sunat-profile/models/sunat-profile";
import { cn } from "@/lib/utils";

interface PrepaymentEntryProps {
  prepayment: SunatDocument;
  /** SUNAT is refusing the issuer: the document waits unsent. */
  needsSunatAction: boolean;
  loadingPdf: boolean;
  onViewPdf: () => void;
  /** Only when this anticipo can be issued again. */
  onReissue?: () => void;
  /** Multi-RUC: shows which RUC issued the anticipo. */
  issuerProfiles?: SunatProfile[];
}

/** One anticipo of a sale in the «Comprobantes» list: status, reason and document. */
export function PrepaymentEntry({
  prepayment,
  needsSunatAction,
  loadingPdf,
  onViewPdf,
  onReissue,
  issuerProfiles,
}: PrepaymentEntryProps) {
  const status = prepayment.cdrStatus;
  const rejected = status === "REJECTED" || status === "RETRY_EXCEEDED";
  const accepted = status === "ACCEPTED" || status === "ACCEPTED_WITH_OBSERVATION";
  const voided = prepayment.voidStatus === "VOIDED";
  const voidBadge = getVoidStatusBadge(prepayment);
  const statusMeta = TAX_DOCUMENT_STATUSES[status];
  // «Anticipo» is masculine; the shared labels are written for «la boleta / factura».
  const statusLabel =
    status === "REJECTED" ? "Rechazado" : status === "ACCEPTED" ? "Aceptado" : statusMeta.label;
  const pdfTitle = rejected
    ? "Ver / Imprimir PDF del anticipo (rechazado, no válido ante SUNAT)"
    : "Ver / Imprimir PDF del anticipo";

  return (
    <div className="mt-1 space-y-1 text-[10px]" data-testid="anticipo-comprobante">
      <div className="flex items-center gap-1.5">
        <span className={cn("text-muted-foreground", (rejected || voided) && "line-through")}>
          Anticipo {documentNumberOf(prepayment)} · S/ {grandTotalOf(prepayment).toFixed(2)}
        </span>

        {needsSunatAction ? (
          <Badge className="bg-red-100 text-red-700 hover:bg-red-100 dark:bg-red-950 dark:text-red-300">
            Requiere acción en SUNAT
          </Badge>
        ) : (
          <Badge className={statusMeta.badgeClassName}>{statusLabel}</Badge>
        )}

        {voidBadge && (
          <Badge className={voidBadge.className} title={voidBadge.detalle}>
            {voidBadge.label}
          </Badge>
        )}

        {(accepted || rejected) && (
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            onClick={onViewPdf}
            disabled={loadingPdf}
            title={pdfTitle}
            aria-label={`${pdfTitle} ${documentNumberOf(prepayment)}`}
          >
            {loadingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Printer
                className={cn("h-3.5 w-3.5", rejected && "text-red-500 dark:text-red-400")}
              />
            )}
          </Button>
        )}
      </div>

      {issuerProfiles && <IssuerLabel profiles={issuerProfiles} ruc={prepayment.rucIssuer} />}

      {rejected && (
        <div className="max-w-[300px] whitespace-normal font-sans text-red-600 dark:text-red-400">
          No válido: {getRejectionReason(prepayment)}
        </div>
      )}

      {onReissue && (
        <Button
          variant="outline"
          size="sm"
          className="h-6 px-2 font-sans text-[10px]"
          onClick={onReissue}
        >
          Volver a emitir
        </Button>
      )}
    </div>
  );
}

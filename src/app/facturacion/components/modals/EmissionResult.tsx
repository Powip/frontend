import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Clock } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { sunatDocumentKeys } from "@/features/sunat/sunat-document/keys/sunat-document.keys";
import type { SunatDocument } from "@/features/sunat/sunat-document/models/sunat-document.model";
import { getSunatDocument } from "@/features/sunat/sunat-document/services/get-sunat-document.service";
import { documentNumberOf } from "@/features/sunat/sunat-document/utils/prepayments";
import { getRejectionReason } from "@/features/sunat/sunat-document/utils/rejection-reason";

const POLL_MS = 3000;

interface EmissionResultProps {
  document: SunatDocument;
  onClose: () => void;
  onRetry: () => void;
}

/**
 * Outcome of one emission. Creating the document only queues it: SUNAT's answer
 * arrives seconds later, so nothing is announced as accepted until it is.
 */
export function EmissionResult({ document, onClose, onRetry }: EmissionResultProps) {
  const queryClient = useQueryClient();
  const { data: current } = useQuery({
    queryKey: sunatDocumentKeys.detail(document.id),
    queryFn: () => getSunatDocument(document.id),
    initialData: document,
    enabled: document.cdrStatus === "PENDING",
    refetchInterval: (query) => (query.state.data?.cdrStatus === "PENDING" ? POLL_MS : false),
  });

  const status = current.cdrStatus;
  const accepted = status === "ACCEPTED" || status === "ACCEPTED_WITH_OBSERVATION";
  const rejected = status === "REJECTED" || status === "RETRY_EXCEEDED";
  const isPrepayment = Boolean(current.taxDocumentPayload?.isPrepayment);
  const noun = isPrepayment ? "anticipo" : "comprobante";
  const number = current.series ? documentNumberOf(current) : "";

  // The list behind the dialog shows the new status at once.
  useEffect(() => {
    if (status !== document.cdrStatus) {
      queryClient.invalidateQueries({ queryKey: ["business-tax-documents"] });
    }
  }, [status, document.cdrStatus, queryClient]);

  const Icon = accepted ? CheckCircle2 : rejected ? AlertCircle : Clock;
  const iconClassName = accepted
    ? "bg-green-100 text-green-600 dark:bg-green-950 dark:text-green-400"
    : rejected
      ? "bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-400"
      : "bg-blue-100 text-blue-600 dark:bg-blue-950 dark:text-blue-300";

  return (
    <>
      <div className="px-6 py-8 text-center" role="status">
        <div
          className={`mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full ${iconClassName}`}
        >
          <Icon className="h-7 w-7" />
        </div>

        <h3 className="text-lg font-bold">
          {accepted
            ? `SUNAT aceptó el ${noun}`
            : rejected
              ? `SUNAT rechazó el ${noun}`
              : `El ${noun} está en proceso`}
        </h3>

        {accepted && (
          <p className="mt-2 text-sm text-muted-foreground">
            {number} ya es válido.
            {status === "ACCEPTED_WITH_OBSERVATION" && " SUNAT lo aceptó con observaciones."}
          </p>
        )}

        {rejected && (
          <>
            <p className="mt-3 text-sm text-red-600">{getRejectionReason(current)}</p>
            <p className="mt-2 text-sm text-muted-foreground">
              {number} no es válido ante SUNAT. Puedes volver a emitirlo: usará un número nuevo.
            </p>
          </>
        )}

        {!accepted && !rejected && (
          <>
            <p className="mt-2 text-sm text-muted-foreground">
              {number} se envió, pero SUNAT todavía no lo acepta. No lo emitas otra vez: revisa su
              estado en la lista, que se actualiza sola.
            </p>
            {current.sunatDescription && (
              <p className="mt-2 text-sm text-muted-foreground">{getRejectionReason(current)}</p>
            )}
          </>
        )}
      </div>

      <DialogFooter className="border-t px-6 py-4">
        {rejected ? (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cerrar
            </Button>
            <Button onClick={onRetry}>Volver a emitir</Button>
          </>
        ) : (
          <Button onClick={onClose}>Cerrar</Button>
        )}
      </DialogFooter>
    </>
  );
}

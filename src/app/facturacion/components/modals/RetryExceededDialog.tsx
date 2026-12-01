"use client";

import { AlertTriangle } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useCheckSunatDocumentRegistered } from "@/features/sunat/sunat-document/hooks/use-check-sunat-document-registered";

export interface RetryExceededDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** Id del comprobante que se consulta en SUNAT. */
  documentId: string;
  /** "B001-00001501". */
  documentNumber: string;
  orderNumber: string;
  grandTotal: number;
  /** Motivo de SUNAT ya decodificado; vacío si no hay. */
  detail: string;
  /** Se llama solo si el usuario puede emitir con número nuevo. */
  onEmitir: () => void;
}

/**
 * RETRY_EXCEEDED: SUNAT no contestó tras varios intentos. No es un rechazo: el
 * comprobante pudo quedar registrado. Antes de dejar emitir otro, pregunta a
 * SUNAT si el número ya figura:
 * - REGISTERED: no deja emitir otro.
 * - NOT_REGISTERED: deja emitir tras marcar la casilla.
 * - UNKNOWN (o error de la consulta): deja emitir tras marcar la casilla, con el motivo.
 */
export function RetryExceededDialog(props: RetryExceededDialogProps) {
  // Solo monta la consulta cuando el aviso está abierto: cada apertura pregunta de nuevo.
  if (!props.isOpen) {
    return null;
  }

  return <RetryExceededDialogContent {...props} />;
}

function RetryExceededDialogContent({
  onClose,
  documentId,
  documentNumber,
  orderNumber,
  grandTotal,
  detail,
  onEmitir,
}: RetryExceededDialogProps) {
  const [confirmed, setConfirmed] = useState(false);
  const check = useCheckSunatDocumentRegistered(documentId, true);

  const registration = check.data;
  const loading = check.isPending;
  const status = check.isError ? "UNKNOWN" : (registration?.status ?? "UNKNOWN");
  const sunatReason = check.isError
    ? `No se pudo consultar a SUNAT (${check.error instanceof Error ? check.error.message : "error"}).`
    : (registration?.detail ?? "");
  const canEmit = !loading && status !== "REGISTERED";

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[520px]" data-testid="retry-exceeded-modal">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            SUNAT no respondió
          </DialogTitle>

          <DialogDescription>
            Venta: <span className="font-bold text-foreground">{orderNumber}</span>
            {" — "}
            {documentNumber}
            {" — "}
            S/ {Number(grandTotal).toFixed(2)}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/40">
          <p className="font-bold text-amber-800 dark:text-amber-300">
            Enviamos el comprobante varias veces y SUNAT no contestó.
          </p>
          <p className="text-amber-900 dark:text-amber-200">
            No es un error del comprobante. Puede que SUNAT sí lo haya registrado aunque no nos
            avisó. Si emites otro con número nuevo y el primero sí figura, el cliente queda con dos
            comprobantes.
          </p>
          {detail && (
            <p className="break-words text-xs text-muted-foreground">Detalle de SUNAT: {detail}</p>
          )}
        </div>

        {loading && (
          <p className="text-sm text-muted-foreground" data-testid="retry-exceeded-checking">
            Consultando a SUNAT si {documentNumber} ya figura…
          </p>
        )}

        {!loading && status === "REGISTERED" && (
          <div
            className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm dark:border-red-900 dark:bg-red-950/40"
            data-testid="retry-exceeded-registered"
          >
            <p className="font-bold text-red-800 dark:text-red-300">
              SUNAT dice que {documentNumber} YA ESTÁ REGISTRADO
              {registration?.detail ? ` (estado ${registration.detail})` : ""}.
            </p>
            <p className="text-red-900 dark:text-red-200">
              No emitas otro: el cliente quedaría con dos comprobantes. Revisa el que ya existe en
              la lista.
            </p>
          </div>
        )}

        {!loading && status === "NOT_REGISTERED" && (
          <p className="text-sm text-muted-foreground" data-testid="retry-exceeded-not-registered">
            SUNAT dice que {documentNumber} NO está registrado. Puedes emitir con número nuevo.
          </p>
        )}

        {!loading && status === "UNKNOWN" && (
          <p className="text-sm text-muted-foreground" data-testid="retry-exceeded-unknown">
            No se pudo saber si SUNAT lo tiene
            {sunatReason ? `: ${sunatReason}` : ""}. Antes de emitir otro, entra a SOL (Consulta de
            comprobantes) y busca {documentNumber}.
          </p>
        )}

        {canEmit && (
          <div className="flex items-start gap-2 rounded-lg border p-3 text-sm">
            <Checkbox
              id="retry-exceeded-confirm"
              checked={confirmed}
              onCheckedChange={(checked) => setConfirmed(checked === true)}
              className="mt-0.5"
              disabled={loading}
            />
            <Label htmlFor="retry-exceeded-confirm" className="leading-snug">
              {status === "NOT_REGISTERED"
                ? `Entiendo que SUNAT no tiene ${documentNumber} registrado. Si emito otro, no se duplica.`
                : `Revisé en SOL que este comprobante NO figura. Si figura y emito otro, se duplica.`}
            </Label>
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cerrar
          </Button>

          {canEmit && (
            <Button
              disabled={!confirmed}
              onClick={() => {
                onClose();
                onEmitir();
              }}
              className="bg-primary text-white hover:bg-primary/90"
            >
              Emitir con número nuevo
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

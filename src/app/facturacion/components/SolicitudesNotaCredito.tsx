"use client";

import { Check, Loader2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  CREDIT_NOTE_REQUEST_STATUSES,
  type CreditNoteRequest,
  type CreditNoteRequestStatus,
} from "@/features/sunat/credit-note-request/credit-note-request.api";
import { getCreditNoteRequestErrorMessage } from "@/features/sunat/credit-note-request/credit-note-request-error";
import {
  useApproveCreditNoteRequest,
  useCreditNoteRequests,
  useRejectCreditNoteRequest,
} from "@/features/sunat/credit-note-request/use-credit-note-requests";
import type { SunatDocument } from "@/features/sunat/sunat-document/models/sunat-document.model";

/** Same limit as ms-sunat (rejectCreditNoteRequestRequestSchema). */
export const REJECTION_REASON_MAX_LENGTH = 500;

const ESTADOS: Record<CreditNoteRequestStatus, { label: string; className: string }> = {
  PENDING: { label: "Pendiente", className: "bg-amber-100 text-amber-700 hover:bg-amber-100" },
  APPROVING: { label: "Emitiendo", className: "bg-blue-100 text-blue-700 hover:bg-blue-100" },
  APPROVED: { label: "Aprobada", className: "bg-green-100 text-green-700 hover:bg-green-100" },
  REJECTED: { label: "Rechazada", className: "bg-red-100 text-red-700 hover:bg-red-100" },
};

function formatFecha(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("es-PE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatMonto(request: CreditNoteRequest): string {
  const symbol = request.currency === "USD" ? "US$" : "S/";
  return `${symbol} ${request.grandTotal.toFixed(2)}`;
}

function originalLabel(request: CreditNoteRequest, documents: readonly SunatDocument[]): string {
  const original = documents.find((document) => document.id === request.referenceDocumentId);
  return original ? `${original.series}-${original.correlative}` : "—";
}

function itemsLabel(request: CreditNoteRequest): string {
  if (request.items.length === 0) return "—";
  return request.items.map((item) => `${item.quantity} × ${item.productName}`).join(", ");
}

interface SolicitudesNotaCreditoProps {
  /** La dueña de la cuenta: ve todas y puede aprobar o rechazar. Los demás ven las suyas. */
  isOwner: boolean;
  /** Documentos SUNAT de la empresa, para mostrar el número del comprobante original. */
  documents: readonly SunatDocument[];
}

/**
 * «Notas de crédito requieren aprobación»: lista de solicitudes. Aprobar emite la
 * nota con el flujo normal (misma numeración y envío a SUNAT); rechazar pide motivo.
 * El servidor vuelve a comprobar que quien aprueba es la dueña.
 */
export function SolicitudesNotaCredito({ isOwner, documents }: SolicitudesNotaCreditoProps) {
  const { data: requests = [], isLoading, isError } = useCreditNoteRequests();
  const approve = useApproveCreditNoteRequest();
  const reject = useRejectCreditNoteRequest();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<CreditNoteRequest | null>(null);
  const [reason, setReason] = useState("");

  const pendientes = requests.filter(
    (request) => request.status === CREDIT_NOTE_REQUEST_STATUSES.PENDING,
  ).length;

  const aprobar = async (request: CreditNoteRequest) => {
    if (busyId) return;
    setBusyId(request.id);
    try {
      await approve.mutateAsync(request.id);
      toast.success(
        `Solicitud aprobada. La nota de crédito de ${originalLabel(request, documents)} se envió a SUNAT.`,
      );
    } catch (error) {
      console.error("Error al aprobar la solicitud de nota de crédito:", error);
      toast.error(
        getCreditNoteRequestErrorMessage(
          error,
          "No se pudo emitir la nota. La solicitud sigue pendiente; intenta nuevamente.",
        ),
      );
    } finally {
      setBusyId(null);
    }
  };

  const confirmarRechazo = async () => {
    if (!rejecting) return;
    const motivo = reason.trim();
    if (!motivo) {
      toast.error("Escribe el motivo del rechazo");
      return;
    }
    try {
      await reject.mutateAsync({ id: rejecting.id, reason: motivo });
      toast.success("Solicitud rechazada. Se avisó a quien la pidió.");
      setRejecting(null);
      setReason("");
    } catch (error) {
      console.error("Error al rechazar la solicitud de nota de crédito:", error);
      toast.error(
        getCreditNoteRequestErrorMessage(
          error,
          "No se pudo rechazar la solicitud. Intenta nuevamente.",
        ),
      );
    }
  };

  return (
    <Card data-testid="solicitudes-nota-credito">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Solicitudes de nota de crédito
          {pendientes > 0 && (
            <Badge className={ESTADOS.PENDING.className}>{pendientes} pendientes</Badge>
          )}
        </CardTitle>
        <CardDescription>
          {isOwner
            ? "Tu empresa pide tu aprobación. Al aprobar, la nota se emite y se envía a SUNAT. Al rechazar, no se emite nada."
            : "Tu empresa pide aprobación de la dueña de la cuenta. Aquí ves el estado de tus solicitudes."}
        </CardDescription>
      </CardHeader>

      <CardContent>
        <div className="rounded-md border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Comprobante</TableHead>
                <TableHead>Motivo</TableHead>
                <TableHead>Ítems</TableHead>
                <TableHead className="text-right">Monto</TableHead>
                <TableHead>Pidió</TableHead>
                <TableHead>Estado</TableHead>
                {isOwner && <TableHead className="text-right">Acciones</TableHead>}
              </TableRow>
            </TableHeader>

            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={isOwner ? 8 : 7} className="h-24 text-center">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={isOwner ? 8 : 7} className="h-24 text-center text-red-600">
                    No se pudieron cargar las solicitudes.
                  </TableCell>
                </TableRow>
              ) : requests.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={isOwner ? 8 : 7}
                    className="h-24 text-center text-muted-foreground"
                  >
                    No hay solicitudes de nota de crédito.
                  </TableCell>
                </TableRow>
              ) : (
                requests.map((request) => {
                  const estado = ESTADOS[request.status];
                  const pending = request.status === CREDIT_NOTE_REQUEST_STATUSES.PENDING;

                  return (
                    <TableRow key={request.id} data-testid={`solicitud-${request.id}`}>
                      <TableCell className="text-xs whitespace-nowrap">
                        {formatFecha(request.requestedAt)}
                      </TableCell>

                      <TableCell className="font-medium">
                        {originalLabel(request, documents)}
                      </TableCell>

                      <TableCell className="min-w-40 max-w-64 text-xs break-words whitespace-normal">
                        {request.reasonCode} · {request.reasonDescription}
                      </TableCell>

                      <TableCell className="max-w-56 text-xs">{itemsLabel(request)}</TableCell>

                      <TableCell className="text-right font-bold">{formatMonto(request)}</TableCell>

                      <TableCell className="text-xs">{request.requestedBy.email ?? "—"}</TableCell>

                      <TableCell>
                        <Badge className={estado.className}>{estado.label}</Badge>
                        {request.resolvedAt && request.resolvedBy && (
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            {request.resolvedBy.email ?? "Dueña"} ·{" "}
                            {formatFecha(request.resolvedAt)}
                          </p>
                        )}
                        {request.rejectionReason && (
                          <p className="mt-1 max-w-56 text-[11px] text-red-600 dark:text-red-400">
                            Motivo: {request.rejectionReason}
                          </p>
                        )}
                        {pending && request.lastError && (
                          <p className="mt-1 max-w-56 text-[11px] text-red-600 dark:text-red-400">
                            Último intento: {request.lastError}
                          </p>
                        )}
                      </TableCell>

                      {isOwner && (
                        <TableCell className="text-right">
                          {pending && (
                            <div className="flex flex-col items-end gap-1">
                              <Button
                                size="sm"
                                className="h-7 gap-1 bg-primary text-xs text-white hover:bg-primary/90"
                                onClick={() => aprobar(request)}
                                disabled={busyId !== null}
                                data-testid={`aprobar-${request.id}`}
                              >
                                {busyId === request.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Check className="h-3.5 w-3.5" />
                                )}
                                Aprobar y emitir
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 gap-1 border-red-200 text-xs text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950"
                                onClick={() => {
                                  setReason("");
                                  setRejecting(request);
                                }}
                                disabled={busyId !== null}
                                data-testid={`rechazar-${request.id}`}
                              >
                                <X className="h-3.5 w-3.5" />
                                Rechazar
                              </Button>
                            </div>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>

      <Dialog
        open={rejecting !== null}
        onOpenChange={(open) => {
          if (!open && !reject.isPending) setRejecting(null);
        }}
      >
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Rechazar solicitud</DialogTitle>
            <DialogDescription>
              No se emite la nota de crédito. Quien la pidió recibe un aviso con el motivo.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-2">
            <Label htmlFor="motivo-rechazo">Motivo del rechazo</Label>
            <Textarea
              id="motivo-rechazo"
              value={reason}
              maxLength={REJECTION_REASON_MAX_LENGTH}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Ej. El cliente no devolvió el producto"
            />
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setRejecting(null)} disabled={reject.isPending}>
              Cancelar
            </Button>
            <Button
              onClick={confirmarRechazo}
              disabled={reject.isPending || reason.trim().length === 0}
              className="gap-2 bg-red-600 text-white hover:bg-red-700"
              data-testid="confirmar-rechazo"
            >
              {reject.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Rechazar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

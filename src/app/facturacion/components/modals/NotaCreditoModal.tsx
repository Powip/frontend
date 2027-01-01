"use client";

import { FileMinus, Loader2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  getMotivoDetalleError,
  MOTIVO_DETALLE_MAX,
  MOTIVOS_NC,
} from "@/app/facturacion/lib/motivos-nota-credito";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getCreditNoteRequestErrorMessage } from "@/features/sunat/credit-note-request/credit-note-request-error";
import { useCreateCreditNoteRequest } from "@/features/sunat/credit-note-request/use-credit-note-requests";
import { IGV_RATE } from "@/features/sunat/shared/constants/sunat.constants";
import { SUNAT_TAX_AFFECTATION_TYPES } from "@/features/sunat/sunat-document/enums/sunat-document.enums";
import { useCreateSunatDocuments } from "@/features/sunat/sunat-document/hooks/use-create-sunat-documents";
import type { SunatDocument } from "@/features/sunat/sunat-document/models/sunat-document.model";
import type { TaxDocumentRow } from "@/features/sunat/sunat-document/types/tax-document-row";
import {
  AMOUNT_CREDIT_REASON_CODES,
  buildCreditNoteRequest,
  FULL_CREDIT_REASON_CODES,
  getCreditableBalance,
  resolveCreditNoteSeries,
} from "@/features/sunat/sunat-document/utils/build-credit-note-request";
import { suggestedCredit } from "@/features/sunat/sunat-document/utils/order-credit-status";
import { roundCurrency } from "@/features/sunat/sunat-document/utils/calculate-sunat-document-totals";
import { getEmissionErrorMessage } from "@/features/sunat/sunat-document/utils/get-emission-error-message";
import { useInitializeSunatDocumentSequence } from "@/features/sunat/sunat-document-sequence/hooks/use-initialize-sunat-document-sequence";
import { useSunatDocumentSequences } from "@/features/sunat/sunat-document-sequence/hooks/use-sunat-document-sequences";
import type { SunatProfile } from "@/features/sunat/sunat-profile/models/sunat-profile";
import { findIssuerByRuc } from "@/features/sunat/sunat-profile/utils/issuers";
import { isNuevoRus } from "@/features/sunat/sunat-profile/utils/tax-regime";

interface NotaCreditoModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Ventas con factura/boleta aceptada por SUNAT y saldo por acreditar. */
  aceptados: TaxDocumentRow[];
  /** Todos los documentos SUNAT (para el saldo ya acreditado por otras notas). */
  documents: readonly SunatDocument[];
  /** Perfiles SUNAT (RUC) activos, para usar las series del RUC del comprobante. */
  profiles: SunatProfile[];
  preselectId?: string;
  /**
   * El pedido elegido se anuló y esto quedó en el negocio (0 = nada). Propone el motivo y el monto;
   * la persona los revisa antes de emitir.
   */
  quedaEnNegocio?: number;
  /** La nota se creó y quedó en cola de envío a SUNAT. */
  onEmitida?: (nota: SunatDocument) => void;
  /**
   * La empresa pide aprobación de la dueña y quien usa el modal no es la dueña:
   * no se emite, se envía una solicitud. El servidor lo vuelve a comprobar.
   */
  needsApproval?: boolean;
  /** La solicitud quedó pendiente de la dueña. */
  onSolicitada?: () => void;
}

type OriginalItem = SunatDocument["taxDocumentPayload"]["items"][number];

const EMPTY_ITEMS: OriginalItem[] = [];

const isGravado = (taxType: string) => taxType === SUNAT_TAX_AFFECTATION_TYPES.GRAVADO;

function getFullNumber(document: SunatDocument): string {
  return `${document.series}-${document.correlative}`;
}

/** Importe con IGV de una línea del comprobante por `quantity` unidades. */
function lineGross(item: OriginalItem, quantity: number): number {
  const ratio = item.quantity > 0 ? quantity / item.quantity : 0;
  const net = quantity * Number(item.unitPrice) - Number(item.discountAmount) * ratio;
  return roundCurrency(isGravado(item.taxType) ? net * (1 + IGV_RATE) : net);
}

export default function NotaCreditoModal({
  isOpen,
  onClose,
  aceptados,
  documents,
  profiles,
  preselectId,
  quedaEnNegocio,
  onEmitida,
  needsApproval = false,
  onSolicitada,
}: NotaCreditoModalProps) {
  const [originalId, setOriginalId] = useState(preselectId ?? aceptados[0]?.sale.id ?? "");
  const [motivoCode, setMotivoCode] = useState<string>(MOTIVOS_NC[0].code);
  const [detalle, setDetalle] = useState<string>(MOTIVOS_NC[0].label);
  const [qty,setQty] = useState<Record<number, number>>({});
  const [montoManual, setMontoManual] = useState("");

  const createDocuments = useCreateSunatDocuments();
  const createRequest = useCreateCreditNoteRequest();
  const sendingRef = useRef(false);

  const row = useMemo(
    () => aceptados.find((item) => item.sale.id === originalId),
    [aceptados, originalId],
  );
  const original = row?.taxDocument;
  const originalItems = original?.taxDocumentPayload.items ?? EMPTY_ITEMS;
  const motivo = MOTIVOS_NC.find((item) => item.code === motivoCode) ?? MOTIVOS_NC[0];
  const isFull = FULL_CREDIT_REASON_CODES.has(motivo.code);
  const isAmount = AMOUNT_CREDIT_REASON_CODES.has(motivo.code);
  const detalleError = getMotivoDetalleError(detalle);

  const issuerProfile = findIssuerByRuc(profiles, original?.rucIssuer);
  const { data: sequences = [], isLoading: loadingSequences } = useSunatDocumentSequences(
    issuerProfile?.id,
    { enabled: Boolean(issuerProfile) },
  );
  const series = original
    ? resolveCreditNoteSeries(sequences, original.taxDocumentType)
    : undefined;
  const seriesPrefix = original?.taxDocumentType === "01" ? "F" : "B";
  // Boletas need a B-series credit note (BC01) and the «Agregar serie» form
  // only ever suggests FC01/FC02: let the user create the missing series here.
  const missingSeriesCode = `${seriesPrefix}C01`;
  const initializeSequence = useInitializeSunatDocumentSequence();
  const canCreateMissingSeries =
    Boolean(original && issuerProfile) && !loadingSequences && !series;
  const createMissingSeries = () => {
    if (!issuerProfile || initializeSequence.isPending) return;
    initializeSequence.mutate({
      taxDocumentType: "07",
      series: missingSeriesCode,
      lastCorrelative: 0,
      sunatProfileId: issuerProfile.id,
    });
  };
  // Nuevo RUS: the note amends a boleta without IGV, so no amount shows IGV.
  const nuevoRus = isNuevoRus(issuerProfile?.taxRegime);

  const balance = original ? getCreditableBalance(original, documents) : 0;
  const originalTotal = Number(original?.taxDocumentPayload.totals.grandTotal ?? 0);

  // The page rebuilds `aceptados` on every render: read it through a ref so the
  // form resets only when the modal opens, not while the user is typing.
  const aceptadosRef = useRef(aceptados);
  aceptadosRef.current = aceptados;
  const documentsRef = useRef(documents);
  documentsRef.current = documents;

  useEffect(() => {
    if (!isOpen) return;
    setOriginalId(preselectId ?? aceptadosRef.current[0]?.sale.id ?? "");
    setMotivoCode(MOTIVOS_NC[0].code);
    setDetalle(MOTIVOS_NC[0].label);
    setMontoManual("");
    const elegido = aceptadosRef.current.find((item) => item.sale.id === preselectId)?.taxDocument;
    if (quedaEnNegocio === undefined || !elegido) return;
    const propuesta = suggestedCredit(
      Number(elegido.taxDocumentPayload.totals.grandTotal),
      getCreditableBalance(elegido, documentsRef.current),
      quedaEnNegocio,
    );
    if (propuesta.total) return;
    const porMonto = MOTIVOS_NC.find((item) => AMOUNT_CREDIT_REASON_CODES.has(item.code));
    if (!porMonto) return;
    setMotivoCode(porMonto.code);
    setDetalle(porMonto.label);
    setMontoManual(propuesta.monto.toFixed(2));
  }, [isOpen, preselectId, quedaEnNegocio]);

  // A new reason starts again from its catalog label.
  const changeMotivo = (code: string) => {
    setMotivoCode(code);
    setDetalle(MOTIVOS_NC.find((item) => item.code === code)?.label ?? "");
  };

  // Total reasons credit every line; partial reasons start with nothing selected.
  useEffect(() => {
    const next: Record<number, number> = {};
    originalItems.forEach((item, index) => {
      next[index] = isFull ? item.quantity : 0;
    });
    setQty(next);
  }, [originalItems, isFull]);

  const total = useMemo(() => {
    if (!original) return 0;
    if (isFull) return originalTotal;
    if (isAmount) return roundCurrency(Number.parseFloat(montoManual) || 0);
    return roundCurrency(
      originalItems.reduce((sum, item, index) => sum + lineGross(item, qty[index] ?? 0), 0),
    );
  }, [original, isFull, isAmount, originalTotal, montoManual, originalItems, qty]);

  const handleEmitir = async () => {
    // Double click guard: `isPending` only disables the button after the next render.
    if (sendingRef.current) return;
    if (!original || !row) {
      toast.error("Selecciona el comprobante original");
      return;
    }
    if (!series) {
      toast.error(
        `Este RUC no tiene una serie de nota de crédito que empiece con ${seriesPrefix} (p. ej. ${seriesPrefix}C01). Agrégala en Series y Correlativos.`,
      );
      return;
    }
    if (detalleError) {
      toast.error(detalleError);
      return;
    }
    if (total <= 0) {
      toast.error(
        isAmount ? "Ingresa un monto válido" : "Selecciona al menos un ítem para la nota",
      );
      return;
    }
    if (isFull && balance + 0.01 < originalTotal) {
      toast.error(
        "Este comprobante ya tiene notas de crédito. Usa «Devolución por ítem» o «Descuento global» por el saldo.",
      );
      return;
    }
    if (total > balance + 0.01) {
      toast.error(
        `El monto supera el saldo por acreditar del comprobante (S/ ${balance.toFixed(2)}).`,
      );
      return;
    }

    const request = buildCreditNoteRequest({
      original,
      series,
      reason: { code: motivo.code, description: detalle.trim() },
      lines: originalItems.map((_, index) => ({ index, quantity: qty[index] ?? 0 })),
      amount: total,
    });

    sendingRef.current = true;

    if (needsApproval) {
      try {
        await createRequest.mutateAsync(request);
        toast.success(
          `Solicitud enviada. La dueña de la cuenta debe aprobarla para emitir la nota de ${getFullNumber(original)}.`,
        );
        onSolicitada?.();
        onClose();
      } catch (error) {
        console.error("Error al solicitar la nota de crédito:", error);
        toast.error(
          getCreditNoteRequestErrorMessage(
            error,
            "No se pudo enviar la solicitud. Revisa tu conexión e intenta nuevamente.",
          ),
        );
      } finally {
        sendingRef.current = false;
      }
      return;
    }

    try {
      const result = await createDocuments.mutateAsync({ documents: [request] });
      const [error] = result.errors;
      const [nota] = result.documents;

      if (error || !nota) {
        toast.error(
          error ? getEmissionErrorMessage(error) : "No se pudo crear la nota de crédito.",
        );
        return;
      }

      toast.success(
        `Nota de crédito ${getFullNumber(nota)} enviada a SUNAT. Podrás imprimirla cuando SUNAT la acepte.`,
      );
      onEmitida?.(nota);
      onClose();
    } catch (error) {
      console.error("Error al emitir la nota de crédito:", error);
      toast.error(
        getCreditNoteRequestErrorMessage(
          error,
          "No se pudo emitir la nota de crédito. Revisa tu conexión e intenta nuevamente.",
        ),
      );
    } finally {
      sendingRef.current = false;
    }
  };

  const emitting = createDocuments.isPending || createRequest.isPending;

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !emitting) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl">
            <FileMinus className="h-5 w-5 text-primary" />
            Nueva Nota de Crédito
          </DialogTitle>

          <DialogDescription>
            Elige la factura o boleta aceptada por SUNAT. La nota se envía a SUNAT con el mismo RUC
            del comprobante y queda guardada.
          </DialogDescription>
        </DialogHeader>

        {needsApproval && (
          <p
            className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
            data-testid="nc-requiere-aprobacion"
          >
            Tu empresa pide aprobación de la dueña de la cuenta. La nota no se emite ahora: se envía
            una solicitud con el motivo, el monto y los ítems. Se emite cuando la dueña la apruebe.
          </p>
        )}

        {quedaEnNegocio !== undefined && original && originalId === preselectId && (
          <p className="rounded-md border bg-muted/50 px-3 py-2 text-sm" data-testid="nc-pedido-anulado">
            {quedaEnNegocio > 0
              ? `El pedido se anuló y S/ ${quedaEnNegocio.toFixed(2)} se quedaron en el negocio: proponemos acreditar el resto del comprobante.`
              : "El pedido se anuló y no quedó nada en el negocio: proponemos acreditar todo el comprobante."}{" "}
            Revisa el motivo y el monto antes de emitir; si tienes dudas, consúltalo con tu contador.
          </p>
        )}

        {aceptados.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Aún no tienes comprobantes aceptados con saldo por acreditar.
          </p>
        ) : (
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label>Comprobante original</Label>

              <Select value={originalId} onValueChange={setOriginalId}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecciona un comprobante" />
                </SelectTrigger>

                <SelectContent>
                  {aceptados.map((item) =>
                    item.taxDocument ? (
                      <SelectItem key={item.sale.id} value={item.sale.id}>
                        {getFullNumber(item.taxDocument)} —{" "}
                        {item.taxDocument.taxDocumentPayload.customer?.name ??
                          item.sale.customer.fullName}{" "}
                        — S/{" "}
                        {Number(item.taxDocument.taxDocumentPayload.totals.grandTotal).toFixed(2)}
                      </SelectItem>
                    ) : null,
                  )}
                </SelectContent>
              </Select>

              {original && (
                <p className="text-xs text-muted-foreground">
                  RUC emisor {original.rucIssuer} · Saldo por acreditar S/ {balance.toFixed(2)} ·
                  Serie de la nota:{" "}
                  {loadingSequences ? (
                    "…"
                  ) : series ? (
                    <b>{series}</b>
                  ) : (
                    <span className="font-medium text-red-600">
                      falta una serie {missingSeriesCode} en Series y Correlativos
                    </span>
                  )}
                </p>
              )}
              {canCreateMissingSeries && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={createMissingSeries}
                    disabled={initializeSequence.isPending}
                  >
                    {initializeSequence.isPending ? (
                      <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                    ) : null}
                    Crear serie {missingSeriesCode}
                  </Button>
                  <span>
                    Empieza en {missingSeriesCode}-00000001. Si ya emitiste notas {missingSeriesCode}{" "}
                    fuera de Powip, configúrala en Series y Correlativos con tu último número.
                  </span>
                </div>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2 sm:gap-3">
              <div className="grid min-w-0 content-start gap-2">
                <Label>Motivo (catálogo SUNAT 09)</Label>

                <Select value={motivoCode} onValueChange={changeMotivo}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>

                  <SelectContent>
                    {MOTIVOS_NC.map((item) => (
                      <SelectItem key={item.code} value={item.code}>
                        {item.code} · {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid min-w-0 content-start gap-2">
                <Label htmlFor="nc-detalle-motivo">Detalle del motivo (sale en la nota)</Label>

                <Input
                  id="nc-detalle-motivo"
                  value={detalle}
                  maxLength={MOTIVO_DETALLE_MAX}
                  aria-invalid={detalleError !== null}
                  aria-describedby="nc-detalle-motivo-ayuda"
                  onChange={(event) => setDetalle(event.target.value)}
                />

                <p
                  id="nc-detalle-motivo-ayuda"
                  className="flex justify-between gap-2 text-xs text-muted-foreground"
                >
                  <span className="text-red-600">{detalleError}</span>
                  <span>
                    {detalle.length}/{MOTIVO_DETALLE_MAX}
                  </span>
                </p>
              </div>
            </div>

            {isAmount ? (
              <div className="grid gap-2">
                <Label>{nuevoRus ? "Monto de la nota" : "Monto de la nota (IGV incluido)"}</Label>

                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={montoManual}
                  onChange={(event) => setMontoManual(event.target.value)}
                  placeholder="Ej. 38.00"
                />
              </div>
            ) : (
              <div className="overflow-hidden rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-8" />
                      <TableHead>Descripción</TableHead>
                      <TableHead className="w-20">Cant. orig.</TableHead>
                      <TableHead className="w-24">Cant. a notar</TableHead>
                      <TableHead className="text-right">Importe</TableHead>
                    </TableRow>
                  </TableHeader>

                  <TableBody>
                    {originalItems.map((item, index) => {
                      const quantity = qty[index] ?? 0;
                      const selected = quantity > 0;

                      return (
                        // biome-ignore lint/suspicious/noArrayIndexKey: lines of an issued comprobante never reorder; the same SKU can repeat
                        <TableRow key={`${item.sku}-${index}`}>
                          <TableCell>
                            <Checkbox
                              checked={selected}
                              disabled={isFull}
                              aria-label={`Incluir ${item.productName}`}
                              onCheckedChange={(value) =>
                                setQty((previous) => ({
                                  ...previous,
                                  [index]: value ? item.quantity : 0,
                                }))
                              }
                            />
                          </TableCell>

                          <TableCell className="text-xs">{item.productName}</TableCell>

                          <TableCell className="text-xs">{item.quantity}</TableCell>

                          <TableCell>
                            <Input
                              type="number"
                              min={0}
                              max={item.quantity}
                              value={quantity}
                              disabled={isFull}
                              aria-label={`Cantidad a notar de ${item.productName}`}
                              onChange={(event) => {
                                const value = Number(event.target.value) || 0;
                                setQty((previous) => ({
                                  ...previous,
                                  [index]: Math.min(Math.max(value, 0), item.quantity),
                                }));
                              }}
                              className="h-8 text-xs"
                            />
                          </TableCell>

                          <TableCell className="text-right text-xs font-medium">
                            S/ {lineGross(item, quantity).toFixed(2)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}

            <div className="flex justify-between rounded-md border bg-muted/30 px-4 py-3 font-bold">
              <span>Monto de la nota</span>
              <span className="text-primary">S/ {total.toFixed(2)}</span>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={emitting}>
            Cancelar
          </Button>

          {aceptados.length > 0 && (
            <Button
              onClick={handleEmitir}
              disabled={emitting || loadingSequences}
              className="gap-2 bg-primary text-white hover:bg-primary/90"
            >
              {emitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {needsApproval ? "Solicitar aprobación" : "Emitir Nota de Crédito"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

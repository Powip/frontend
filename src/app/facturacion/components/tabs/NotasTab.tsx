"use client";

import { Ban, FileMinus, Loader2, Plus, Printer } from "lucide-react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { DarDeBajaModal } from "@/app/facturacion/components/modals/DarDeBajaModal";
import {
  formatNotaFecha,
  getNotaEstado,
  getNotaMotivo,
  getNotaNumero,
  getNotaOriginal,
  isNotaImprimible,
} from "@/app/facturacion/lib/notas-credito";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { SunatDocument } from "@/features/sunat/sunat-document/models/sunat-document.model";
import {
  formatVoidDeadline,
  getVoidStatusBadge,
} from "@/features/sunat/sunat-document/utils/void-status";

interface NotasTabProps {
  /** Notas de crédito reales (tipo 07) guardadas en el backend, más nuevas primero. */
  notas: SunatDocument[];
  /** Todos los documentos SUNAT de la empresa, para mostrar el comprobante original. */
  documents: readonly SunatDocument[];
  hasAceptados: boolean;
  onNuevaNota: () => void;
  /** Abre el PDF real de la nota (representación impresa del backend). */
  onImprimir: (nota: SunatDocument) => Promise<void>;
  /** Solicitudes de nota de crédito (empresas que piden aprobación de la dueña). */
  solicitudes?: ReactNode;
  /** Texto del botón: «Solicitar Nota de Crédito» cuando hace falta aprobación. */
  nuevaNotaLabel?: string;
}

export function NotasTab({
  notas,
  documents,
  hasAceptados,
  onNuevaNota,
  onImprimir,
  solicitudes,
  nuevaNotaLabel = "Nueva Nota de Crédito",
}: NotasTabProps) {
  const [printingId, setPrintingId] = useState<string | null>(null);
  const [bajaNota, setBajaNota] = useState<SunatDocument | null>(null);

  const imprimir = async (nota: SunatDocument) => {
    setPrintingId(nota.id);
    try {
      await onImprimir(nota);
    } catch (error) {
      console.error("Error al abrir el PDF de la nota de crédito:", error);
      toast.error("No se pudo abrir el PDF de la nota. Intenta nuevamente.");
    } finally {
      setPrintingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Notas de Crédito y Débito</h2>
          <p className="text-sm text-muted-foreground">
            Anula, corrige o modifica un comprobante ya emitido y aceptado por SUNAT.
          </p>
        </div>

        <Button
          className="bg-primary hover:bg-primary/90 text-white gap-1.5"
          onClick={onNuevaNota}
          disabled={!hasAceptados}
        >
          <Plus className="h-4 w-4" />
          {nuevaNotaLabel}
        </Button>
      </div>

      {solicitudes}

      <Card>
        <CardHeader>
          <CardTitle>Historial de Notas</CardTitle>
          <CardDescription>
            Se envían a SUNAT y quedan guardadas. FC = NC sobre facturas · BC = NC sobre boletas
          </CardDescription>
        </CardHeader>

        <CardContent>
          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>N° Nota</TableHead>
                  <TableHead>Comprobante Original</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Motivo</TableHead>
                  <TableHead className="text-right">Monto</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {notas.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center h-40 text-muted-foreground">
                      <FileMinus className="h-6 w-6 mx-auto mb-2 opacity-40" />
                      Aún no has emitido notas de crédito
                    </TableCell>
                  </TableRow>
                ) : (
                  notas.map((nota) => {
                    const estado = getNotaEstado(nota);
                    const numero = getNotaNumero(nota);
                    const baja = getVoidStatusBadge(nota);

                    return (
                      <TableRow key={nota.id}>
                        <TableCell className="text-xs whitespace-nowrap">
                          {formatNotaFecha(nota.issueDate)}
                        </TableCell>

                        <TableCell className="font-medium">{numero}</TableCell>

                        <TableCell className="text-xs">
                          {getNotaOriginal(nota, documents)}
                        </TableCell>

                        <TableCell className="text-xs">
                          {nota.taxDocumentPayload?.customer?.name ?? "—"}
                        </TableCell>

                        <TableCell className="min-w-40 max-w-64 text-xs break-words whitespace-normal">
                          {getNotaMotivo(nota)}
                        </TableCell>

                        <TableCell className="text-right font-bold">
                          S/ {Number(nota.taxDocumentPayload?.totals?.grandTotal ?? 0).toFixed(2)}
                        </TableCell>

                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1">
                            <Badge className={estado.className} title={estado.detalle}>
                              {estado.label}
                            </Badge>
                            {baja && (
                              <Badge
                                className={baja.className}
                                title={baja.detalle}
                                data-testid={`baja-estado-${nota.id}`}
                              >
                                {baja.label}
                              </Badge>
                            )}
                          </div>
                          {nota.voidStatus === "REJECTED" && baja?.detalle && (
                            <p className="mt-1 max-w-56 text-[11px] text-red-600 dark:text-red-400">
                              {baja.detalle}
                            </p>
                          )}
                        </TableCell>

                        <TableCell className="text-right">
                          <div className="flex flex-col items-end gap-1">
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 gap-1 text-xs"
                              onClick={() => imprimir(nota)}
                              disabled={!isNotaImprimible(nota) || printingId === nota.id}
                              title={
                                isNotaImprimible(nota)
                                  ? `Imprimir PDF de ${numero}`
                                  : "Disponible cuando SUNAT acepte la nota"
                              }
                            >
                              {printingId === nota.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Printer className="h-3.5 w-3.5" />
                              )}
                              Imprimir PDF
                            </Button>
                            {nota.voidable && (
                              <>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-7 gap-1 border-red-200 text-xs text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950"
                                  onClick={() => setBajaNota(nota)}
                                  data-testid={`dar-de-baja-${nota.id}`}
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                  Dar de baja
                                </Button>
                                <span className="text-[10px] text-muted-foreground">
                                  Plazo hasta {formatVoidDeadline(nota.voidDeadline)}
                                </span>
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {bajaNota && <DarDeBajaModal document={bajaNota} onClose={() => setBajaNota(null)} />}
    </div>
  );
}

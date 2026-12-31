"use client";

import { useQuery } from "@tanstack/react-query";
import { Loader2, Plus, Settings2, Star, Trash2 } from "lucide-react";
import { useState } from "react";
import { BetaBanner } from "@/app/facturacion/components/BetaBanner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { SunatDocumentType } from "@/features/sunat/sunat-document/enums/sunat-document.enums";
import {
  DEFAULT_SUNAT_DOCUMENT_SEQUENCES,
  SUNAT_DOCUMENT_TYPE_LABELS,
} from "@/features/sunat/sunat-document/enums/sunat-document.enums";
import { POS_KEYS } from "@/features/pos/PosUi";
import { SUNAT_DOCUMENT_TYPES } from "@/features/sunat/sunat-document/enums/sunat-document.enums";
import { useAssignPosPoint } from "@/features/sunat/sunat-document-sequence/hooks/use-assign-pos-point";
import { seriesPrefixProblem } from "@/features/sunat/sunat-document-sequence/utils/series-prefix";
import { getSunatDocumentSequenceErrorMessage } from "@/features/sunat/sunat-document-sequence/utils/sunat-document-sequence-error.util";
import { posApi } from "@/services/posService";
import { useSetDefaultSunatDocumentSequence } from "@/features/sunat/sunat-document-sequence/hooks/use-set-default-sunat-document-sequence";
import { useSunatDocumentSequences } from "@/features/sunat/sunat-document-sequence/hooks/use-sunat-document-sequences";
import type { SunatDocumentSequence } from "@/features/sunat/sunat-document-sequence/models/sunat-document-sequence";
import { useSunatProfiles } from "@/features/sunat/sunat-profile/hooks/use-sunat-profiles";
import { getActiveIssuers, getDefaultIssuer } from "@/features/sunat/sunat-profile/utils/issuers";
import { ALL_ISSUERS } from "../IssuerFilterSelect";
import { DeleteSunatDocumentSequenceDialog } from "../modals/DeleteSunatDocumentSequenceDialog";
import { ManageSunatDocumentSequenceModal } from "../modals/ManageSunatDocumentSequenceModal";

/**
 * Deliberately wider than `(typeof DEFAULT_SUNAT_DOCUMENT_SEQUENCES)[number]`
 * (which TS narrows to a union of 4 exact literal shapes because the source
 * array is `as const`). Rows built from an arbitrary backend sequence -
 * e.g. a second invoice series a company configured beyond the 4 defaults -
 * need `series: string`, not one of 4 literal strings, or this won't
 * compile once list-driven "extra" rows are added below.
 */
interface SeriesRowDefinition {
  taxDocumentType: SunatDocumentType;
  series: string;
}

interface SeriesRow {
  definition: SeriesRowDefinition;
  sequence: SunatDocumentSequence | null;
}

function getDocumentTypeLabel(taxDocumentType: SunatDocumentType): string {
  return SUNAT_DOCUMENT_TYPE_LABELS[taxDocumentType];
}

/**
 * Builds the table rows: one per canonical series Powip provisions out of
 * the box (`DEFAULT_SUNAT_DOCUMENT_SEQUENCES`), always shown even when not
 * yet initialized, plus any *other* sequence the company has configured
 * (e.g. a second invoice series) so the table stays correct as companies
 * grow beyond the 4 defaults instead of silently hiding them.
 */
function buildRows(sequences: SunatDocumentSequence[]): SeriesRow[] {
  const bySeriesKey = new Map(
    sequences.map((sequence) => [`${sequence.taxDocumentType}-${sequence.series}`, sequence]),
  );

  const defaultKeys = new Set(
    DEFAULT_SUNAT_DOCUMENT_SEQUENCES.map(
      (definition) => `${definition.taxDocumentType}-${definition.series}`,
    ),
  );

  const canonicalRows: SeriesRow[] = DEFAULT_SUNAT_DOCUMENT_SEQUENCES.map((definition) => ({
    definition,
    sequence: bySeriesKey.get(`${definition.taxDocumentType}-${definition.series}`) ?? null,
  }));

  const extraRows: SeriesRow[] = sequences
    .filter((sequence) => !defaultKeys.has(`${sequence.taxDocumentType}-${sequence.series}`))
    .map((sequence) => ({
      definition: { taxDocumentType: sequence.taxDocumentType, series: sequence.series },
      sequence,
    }));

  return [...canonicalRows, ...extraRows];
}

interface SeriesTabProps {
  /** Multi-RUC: RUC picked in the facturación bar (`ALL_ISSUERS` = the default one). */
  issuerFilter?: string;
}

export function SeriesTab({ issuerFilter = ALL_ISSUERS }: SeriesTabProps = {}) {
  const [selectedDefinition, setSelectedDefinition] = useState<SeriesRowDefinition | null>(null);
  const [isAddingSeries, setIsAddingSeries] = useState(false);
  const [sequenceToDelete, setSequenceToDelete] = useState<SunatDocumentSequence | null>(null);

  // Each RUC has its own series and counters: show the RUC picked in the
  // bar, or the default one when "Todos" is selected.
  const { data: sunatProfiles = [] } = useSunatProfiles();
  const issuers = getActiveIssuers(sunatProfiles);
  const issuer =
    issuers.find((profile) => profile.id === issuerFilter) ?? getDefaultIssuer(sunatProfiles);
  const sunatProfileId = issuer?.id;

  const { data: sequences = [], isLoading, isError } = useSunatDocumentSequences(sunatProfileId);

  const setDefaultSequence = useSetDefaultSunatDocumentSequence();
  const assignPosPoint = useAssignPosPoint();

  // Puntos de venta del POS. Sin el complemento POS la consulta falla o viene vacía: no hay columna.
  const { data: posPoints = [] } = useQuery({
    queryKey: POS_KEYS.puntosVenta,
    queryFn: posApi.puntosVenta,
    retry: false,
  });
  const hasPosPoints = posPoints.length > 0;

  const rows = buildRows(sequences);

  // Default series SUNAT rejects (e.g. EB01 for boletas): nothing can be
  // emitted with them until another series is marked as default.
  const invalidDefaults = sequences.filter(
    (sequence) =>
      sequence.isDefault && seriesPrefixProblem(sequence.taxDocumentType, sequence.series),
  );

  const selectedSequence: SunatDocumentSequence | null = selectedDefinition
    ? (rows.find(
        ({ definition }) =>
          definition.taxDocumentType === selectedDefinition.taxDocumentType &&
          definition.series === selectedDefinition.series,
      )?.sequence ?? null)
    : null;

  function closeManageModal() {
    setSelectedDefinition(null);
    setIsAddingSeries(false);
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold">Series y Correlativos</h2>

        <p className="text-sm text-muted-foreground">
          Mantén actualizado el último correlativo utilizado para cada serie.
        </p>

        {issuers.length > 1 && issuer && (
          <p className="mt-1 text-sm">
            Series de <span className="font-semibold">{issuer.razonSocial}</span> · RUC {issuer.ruc}
            .{" "}
            <span className="text-muted-foreground">
              Cada RUC tiene sus propias series; cámbialo en el filtro &quot;RUC emisor&quot;.
            </span>
          </p>
        )}
      </div>

      <BetaBanner>
        Si emites comprobantes fuera de Powip, debes actualizar manualmente el último correlativo
        utilizado.
      </BetaBanner>

      {invalidDefaults.length > 0 && (
        <div
          role="alert"
          data-testid="series-predeterminadas-invalidas"
          className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {invalidDefaults.map((sequence) => (
            <p key={`${sequence.taxDocumentType}-${sequence.series}`}>
              {seriesPrefixProblem(sequence.taxDocumentType, sequence.series)}
            </p>
          ))}
          <p className="mt-1">
            Mientras sea la predeterminada no se podrá emitir ese comprobante. Agrega una serie
            válida y márcala como predeterminada.
          </p>
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base">Series configuradas</CardTitle>

          <Button size="sm" className="gap-2" onClick={() => setIsAddingSeries(true)}>
            <Plus className="h-4 w-4" />
            Agregar serie
          </Button>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <div className="py-6 text-center text-sm text-muted-foreground">Cargando series...</div>
          ) : isError ? (
            <div className="py-6 text-center text-sm text-red-600">
              No se pudieron cargar las series. Intenta nuevamente en unos momentos.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Serie</TableHead>
                    <TableHead>Tipo de documento</TableHead>
                    <TableHead>Último correlativo</TableHead>
                    <TableHead>Siguiente</TableHead>
                    <TableHead>Predeterminada</TableHead>
                    {hasPosPoints && <TableHead>Punto de venta</TableHead>}
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>

                <TableBody>
                  {rows.map(({ definition, sequence }) => {
                    const nextCorrelative = sequence?.nextCorrelative ?? null;

                    const lastCorrelative =
                      nextCorrelative !== null ? Math.max(0, nextCorrelative - 1) : null;

                    const isSettingThisDefault =
                      setDefaultSequence.isPending &&
                      setDefaultSequence.variables?.taxDocumentType ===
                        definition.taxDocumentType &&
                      setDefaultSequence.variables?.series === definition.series;

                    const seriesProblem = seriesPrefixProblem(
                      definition.taxDocumentType,
                      definition.series,
                    );

                    return (
                      <TableRow key={`${definition.taxDocumentType}-${definition.series}`}>
                        <TableCell className="font-bold">{definition.series}</TableCell>

                        <TableCell className="text-xs">
                          {getDocumentTypeLabel(definition.taxDocumentType)}
                        </TableCell>

                        <TableCell>
                          {lastCorrelative === null ? (
                            <span className="text-muted-foreground">No configurado</span>
                          ) : (
                            lastCorrelative
                          )}
                        </TableCell>

                        <TableCell className="font-mono text-xs">
                          {nextCorrelative === null ? (
                            <span className="text-muted-foreground">No configurado</span>
                          ) : (
                            `${definition.series}-${String(nextCorrelative).padStart(8, "0")}`
                          )}
                        </TableCell>

                        <TableCell>
                          {sequence?.isDefault && seriesProblem ? (
                            <Badge variant="error" title={seriesProblem}>
                              Predeterminada · SUNAT la rechaza
                            </Badge>
                          ) : sequence?.isDefault ? (
                            <Badge variant="secondary">Predeterminada</Badge>
                          ) : sequence && seriesProblem ? (
                            <span className="text-xs text-red-700" title={seriesProblem}>
                              No sirve para emitir
                            </span>
                          ) : sequence ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="gap-1.5 text-muted-foreground"
                              disabled={isSettingThisDefault}
                              onClick={() =>
                                setDefaultSequence.mutate({
                                  taxDocumentType: definition.taxDocumentType,
                                  series: definition.series,
                                  ...(sunatProfileId ? { sunatProfileId } : {}),
                                })
                              }
                            >
                              {isSettingThisDefault ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Star className="h-3.5 w-3.5" />
                              )}
                              Marcar
                            </Button>
                          ) : (
                            <span className="text-muted-foreground">-</span>
                          )}
                        </TableCell>

                        {hasPosPoints && (
                          <TableCell>
                            {sequence &&
                            (definition.taxDocumentType === SUNAT_DOCUMENT_TYPES.SALES_RECEIPT ||
                              definition.taxDocumentType === SUNAT_DOCUMENT_TYPES.INVOICE) ? (
                              <select
                                aria-label={`Punto de venta de la serie ${definition.series}`}
                                data-testid={`serie-punto-${definition.series}`}
                                className="h-8 w-full min-w-40 rounded-md border border-input bg-background px-2 text-xs focus:border-primary focus:outline-none disabled:opacity-50"
                                value={sequence.posPointId ?? ""}
                                disabled={assignPosPoint.isPending}
                                onChange={(event) =>
                                  assignPosPoint.mutate({
                                    taxDocumentType: definition.taxDocumentType,
                                    series: definition.series,
                                    posPointId: event.target.value || null,
                                    ...(sunatProfileId ? { sunatProfileId } : {}),
                                  })
                                }
                              >
                                <option value="">Sin punto (serie general)</option>
                                {posPoints.map((point) => (
                                  <option key={point.id} value={point.id}>
                                    {point.nombre}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-muted-foreground">-</span>
                            )}
                          </TableCell>
                        )}

                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-2"
                              onClick={() => {
                                setIsAddingSeries(false);
                                setSelectedDefinition(definition);
                              }}
                            >
                              <Settings2 className="h-4 w-4" />
                              Gestionar
                            </Button>

                            <Button
                              variant="outline"
                              size="icon-sm"
                              disabled={!sequence}
                              title={
                                sequence
                                  ? "Eliminar serie"
                                  : "No hay nada que eliminar: esta serie no está configurada"
                              }
                              onClick={() => sequence && setSequenceToDelete(sequence)}
                            >
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {hasPosPoints && (
            <p className="mt-3 text-xs text-muted-foreground">
              Un punto de venta usa una sola serie por tipo de comprobante: si ya tenía otra de boleta
              o de factura, esa queda libre y vuelve a ser general. Un punto sin serie asignada emite
              con la serie predeterminada.
            </p>
          )}

          {assignPosPoint.isError && (
            <p role="alert" data-testid="serie-punto-error" className="mt-2 text-sm text-red-600">
              {getSunatDocumentSequenceErrorMessage(assignPosPoint.error)}
            </p>
          )}
        </CardContent>
      </Card>

      <ManageSunatDocumentSequenceModal
        isOpen={selectedDefinition !== null || isAddingSeries}
        onClose={closeManageModal}
        sequence={isAddingSeries ? null : selectedSequence}
        definition={isAddingSeries ? null : selectedDefinition}
        existingSequences={sequences}
        sunatProfileId={sunatProfileId}
      />

      <DeleteSunatDocumentSequenceDialog
        isOpen={sequenceToDelete !== null}
        onClose={() => setSequenceToDelete(null)}
        sequence={sequenceToDelete}
        documentTypeLabel={
          sequenceToDelete ? getDocumentTypeLabel(sequenceToDelete.taxDocumentType) : ""
        }
        sunatProfileId={sunatProfileId}
      />
    </div>
  );
}

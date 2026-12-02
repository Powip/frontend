"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, CircleDashed, Loader2, XCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { SUNAT_DOCUMENT_TYPE_LABELS } from "@/features/sunat/sunat-document/enums/sunat-document.enums";
import { useSunatDocumentSequences } from "@/features/sunat/sunat-document-sequence/hooks/use-sunat-document-sequences";
import { sunatDocumentSequenceKeys } from "@/features/sunat/sunat-document-sequence/keys/sunat-document-sequence.keys";
import {
  initializeSunatDocumentSequence,
  setDefaultSunatDocumentSequence,
} from "@/features/sunat/sunat-document-sequence/services/sunat-document-sequence.service";
import { getSunatDocumentSequenceErrorMessage } from "@/features/sunat/sunat-document-sequence/utils/sunat-document-sequence-error.util";
import type { SolVerificationDto } from "@/features/sunat/sunat-profile/dto/sunat-profile-saved-response.dto";
import { sunatProfileKeys } from "@/features/sunat/sunat-profile/keys/sunat-profile.keys";
import type { SunatProfile } from "@/features/sunat/sunat-profile/models/sunat-profile";
import {
  buildSunatProfileChecklist,
  type ChecklistState,
  requiredSeriesFor,
  seriesLabel,
} from "@/features/sunat/sunat-profile/utils/sunat-profile-checklist";
import { cn } from "@/lib/utils";

const ICONS: Record<ChecklistState, typeof CheckCircle2> = {
  ok: CheckCircle2,
  warn: AlertTriangle,
  bad: XCircle,
  pending: CircleDashed,
};

const ICON_CLASSES: Record<ChecklistState, string> = {
  ok: "text-green-600",
  warn: "text-amber-600",
  bad: "text-destructive",
  pending: "text-muted-foreground",
};

/**
 * "Listo para emitir" checklist of one RUC: certificate, SOL, series and
 * default series, with a one-click (confirmed) setup of F001/B001.
 */
export function SunatProfileChecklist({ profile }: { profile: SunatProfile }) {
  const queryClient = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  // Filled by the create / SOL-update mutations of this session. Never fetched.
  const { data: solVerification } = useQuery<SolVerificationDto | null>({
    queryKey: sunatProfileKeys.solVerification(profile.id),
    queryFn: () => null,
    enabled: false,
    staleTime: Number.POSITIVE_INFINITY,
  });

  const sequencesQuery = useSunatDocumentSequences(profile.id);
  const sequences = sequencesQuery.isError ? [] : sequencesQuery.data;

  const items = buildSunatProfileChecklist(profile, solVerification, sequences);
  const seriesMissing = items.some(
    (item) => (item.key === "series" || item.key === "defaults") && item.state === "bad",
  );
  const noSeriesAtAll = sequences !== undefined && sequences.length === 0;
  const label = seriesLabel(profile);

  async function createDefaultSeries() {
    setCreating(true);

    try {
      const current = sequences ?? [];
      const created: string[] = [];

      for (const definition of requiredSeriesFor(profile)) {
        const ofType = current.filter(
          (sequence) => sequence.taxDocumentType === definition.taxDocumentType,
        );
        let series = ofType[0]?.series;

        if (!series) {
          await initializeSunatDocumentSequence({
            taxDocumentType: definition.taxDocumentType,
            series: definition.series,
            lastCorrelative: 0,
            sunatProfileId: profile.id,
          });
          series = definition.series;
          created.push(definition.series);
        }

        if (!ofType.some((sequence) => sequence.isDefault)) {
          await setDefaultSunatDocumentSequence({
            taxDocumentType: definition.taxDocumentType,
            series,
            sunatProfileId: profile.id,
          });
        }
      }

      toast.success(
        created.length > 0
          ? `Series ${created.join(" y ")} creadas y marcadas como predeterminadas.`
          : "Series marcadas como predeterminadas.",
      );
      setConfirmOpen(false);
    } catch (error) {
      toast.error(getSunatDocumentSequenceErrorMessage(error));
    } finally {
      setCreating(false);
      await queryClient.invalidateQueries({ queryKey: sunatDocumentSequenceKeys.lists() });
    }
  }

  return (
    <div className="mt-6 border-t pt-4" data-testid={`sunat-checklist-${profile.ruc}`}>
      <div className="text-sm font-semibold">Listo para emitir</div>

      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {items.map((item) => {
          const Icon = ICONS[item.state];

          return (
            <li key={item.key} className="flex items-start gap-2" data-state={item.state}>
              <Icon
                className={cn("mt-0.5 h-4 w-4 shrink-0", ICON_CLASSES[item.state])}
                aria-hidden="true"
              />
              <div>
                <div className="text-sm font-medium">{item.label}</div>
                <div className="text-xs text-muted-foreground">{item.detail}</div>
              </div>
            </li>
          );
        })}
      </ul>

      {seriesMissing ? (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/40"
        >
          <span>
            {noSeriesAtAll
              ? `No tienes series: crea ${label} para poder emitir.`
              : `Te falta configurar ${label} para emitir con este RUC.`}
          </span>
          <Button size="sm" onClick={() => setConfirmOpen(true)}>
            {noSeriesAtAll ? `Crear ${label}` : `Completar ${label}`}
          </Button>
        </div>
      ) : null}

      <AlertDialog open={confirmOpen} onOpenChange={(open) => !creating && setConfirmOpen(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Crear las series {label}?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>Para el RUC {profile.ruc} se configurará:</p>
                <ul className="list-disc pl-5">
                  {requiredSeriesFor(profile).map((definition) => (
                    <li key={definition.series}>
                      {SUNAT_DOCUMENT_TYPE_LABELS[definition.taxDocumentType]}: serie{" "}
                      {definition.series} desde el número 1, como predeterminada.
                    </li>
                  ))}
                </ul>
                <p>
                  Si ya emitiste con esas series en otro sistema, no sigas: crea la serie desde la
                  pestaña Series con tu último número.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={creating}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={creating}
              onClick={(event) => {
                event.preventDefault();
                void createDefaultSeries();
              }}
            >
              {creating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Sí, crear {label}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

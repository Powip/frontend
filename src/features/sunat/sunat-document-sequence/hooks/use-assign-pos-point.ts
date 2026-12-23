import { type UseMutationResult, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { AssignPosPointRequestDto } from "../dto/assign-pos-point-request.dto";
import { sunatDocumentSequenceKeys } from "../keys/sunat-document-sequence.keys";
import type { SunatDocumentSequence } from "../models/sunat-document-sequence";
import { assignPosPoint } from "../services/sunat-document-sequence.service";
import { getSunatDocumentSequenceErrorMessage } from "../utils/sunat-document-sequence-error.util";

/** Asigna (o quita) el punto de venta de una serie. El mensaje de error del API se muestra tal cual. */
export function useAssignPosPoint(): UseMutationResult<
  SunatDocumentSequence,
  Error,
  AssignPosPointRequestDto
> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: assignPosPoint,

    onSuccess: async (sequence) => {
      // El backend libera la serie anterior del punto: se recarga la lista entera.
      await queryClient.invalidateQueries({ queryKey: sunatDocumentSequenceKeys.lists() });

      toast.success(
        sequence.posPointId
          ? `Serie ${sequence.series} asignada al punto de venta.`
          : `Serie ${sequence.series} vuelve a ser general.`,
      );
    },

    onError: (error: Error) => {
      toast.error(getSunatDocumentSequenceErrorMessage(error));
    },
  });
}

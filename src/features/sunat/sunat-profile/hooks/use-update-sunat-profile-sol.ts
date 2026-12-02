import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { UpdateSunatProfileSolRequestDto } from "../dto/sunat-profile-saved-response.dto";
import { sunatProfileKeys } from "../keys/sunat-profile.keys";
import type { SunatProfileSaveResult } from "../models/sunat-profile";
import { updateSunatProfileSol } from "../services/sunat-profile.service";

/** Changes SOL user/password of an existing profile. Toasts are up to the caller (it shows field errors too). */
export function useUpdateSunatProfileSol() {
  const queryClient = useQueryClient();

  return useMutation<
    SunatProfileSaveResult,
    Error,
    UpdateSunatProfileSolRequestDto & { id: string }
  >({
    mutationFn: updateSunatProfileSol,

    onSuccess: ({ profile, solVerification }) => {
      queryClient.setQueryData(sunatProfileKeys.detail(profile.id), profile);
      queryClient.setQueryData(sunatProfileKeys.solVerification(profile.id), solVerification);

      queryClient.invalidateQueries({
        queryKey: sunatProfileKeys.lists(),
      });
    },
  });
}

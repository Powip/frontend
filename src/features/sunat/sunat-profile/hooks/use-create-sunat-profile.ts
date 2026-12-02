import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { CreateSunatProfileRequestDto } from "../dto/create-sunat-profile-request.dto";
import { sunatProfileKeys } from "../keys/sunat-profile.keys";
import type { SunatProfileSaveResult } from "../models/sunat-profile";
import { createSunatProfile } from "../services/sunat-profile.service";

export function useCreateSunatProfile() {
  const queryClient = useQueryClient();

  return useMutation<SunatProfileSaveResult, Error, CreateSunatProfileRequestDto>({
    mutationFn: createSunatProfile,

    onSuccess: ({ profile, solVerification }) => {
      queryClient.setQueryData(sunatProfileKeys.detail(profile.id), profile);
      queryClient.setQueryData(sunatProfileKeys.solVerification(profile.id), solVerification);

      queryClient.invalidateQueries({
        queryKey: sunatProfileKeys.lists(),
      });
    },
  });
}

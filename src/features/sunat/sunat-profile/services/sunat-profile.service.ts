import {
  activateSunatProfileApi,
  createSunatProfileApi,
  deactivateSunatProfileApi,
  deleteSunatProfileApi,
  getSunatProfilesApi,
  replaceSunatProfileCertificateApi,
  setDefaultSunatProfileApi,
  updateSunatProfileEstablishmentCodeApi,
  updateSunatProfileSolApi,
  updateSunatProfileTaxRegimeApi,
} from "../api/sunat-profile.api";
import type { CreateSunatProfileRequestDto } from "../dto/create-sunat-profile-request.dto";
import type { ReplaceSunatProfileCertificateInput } from "../dto/replace-sunat-profile-certificate-request.dto";
import type {
  SunatProfileSavedResponseDto,
  UpdateSunatProfileSolRequestDto,
} from "../dto/sunat-profile-saved-response.dto";
import { toSunatProfile } from "../mappers/to-sunat-profile";
import type { SunatProfile, SunatProfileSaveResult } from "../models/sunat-profile";
import type { SunatTaxRegime } from "../utils/tax-regime";

function toSaveResult(response: SunatProfileSavedResponseDto): SunatProfileSaveResult {
  return {
    profile: toSunatProfile(response),
    warnings: response.warnings ?? [],
    solVerification: response.solVerification ?? null,
  };
}

export async function createSunatProfile(
  requestDto: CreateSunatProfileRequestDto,
): Promise<SunatProfileSaveResult> {
  return toSaveResult(await createSunatProfileApi(requestDto));
}

export async function updateSunatProfileSol({
  id,
  ...requestDto
}: UpdateSunatProfileSolRequestDto & { id: string }): Promise<SunatProfileSaveResult> {
  return toSaveResult(await updateSunatProfileSolApi(id, requestDto));
}

export async function getSunatProfiles(): Promise<SunatProfile[]> {
  const responseDto = await getSunatProfilesApi();

  return responseDto.map(toSunatProfile);
}

export async function setDefaultSunatProfile(id: string): Promise<SunatProfile> {
  const responseDto = await setDefaultSunatProfileApi(id);

  return toSunatProfile(responseDto);
}

export async function activateSunatProfile(id: string): Promise<SunatProfile> {
  return toSunatProfile(await activateSunatProfileApi(id));
}

export async function deactivateSunatProfile(id: string): Promise<SunatProfile> {
  return toSunatProfile(await deactivateSunatProfileApi(id));
}

export async function updateSunatProfileEstablishmentCode({
  id,
  establishmentCode,
}: {
  id: string;
  establishmentCode: string;
}): Promise<SunatProfile> {
  const responseDto = await updateSunatProfileEstablishmentCodeApi(id, establishmentCode);

  return toSunatProfile(responseDto);
}

export async function updateSunatProfileTaxRegime({
  id,
  taxRegime,
}: {
  id: string;
  taxRegime: SunatTaxRegime;
}): Promise<SunatProfile> {
  const responseDto = await updateSunatProfileTaxRegimeApi(id, taxRegime);

  return toSunatProfile(responseDto);
}

export async function replaceSunatProfileCertificate({
  id,
  ...requestDto
}: ReplaceSunatProfileCertificateInput): Promise<SunatProfile> {
  const responseDto = await replaceSunatProfileCertificateApi(id, requestDto);

  return toSunatProfile(responseDto);
}

export async function deleteSunatProfile(id: string): Promise<void> {
  await deleteSunatProfileApi(id);
}

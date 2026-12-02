import { API } from "@/lib/api";
import axiosAuth from "@/lib/axiosAuth";
import type { CreateSunatProfileRequestDto } from "../dto/create-sunat-profile-request.dto";
import type { ReplaceSunatProfileCertificateRequestDto } from "../dto/replace-sunat-profile-certificate-request.dto";
import type { SunatProfileResponseDto } from "../dto/sunat-profile-response.dto";
import type {
  SunatProfileSavedResponseDto,
  UpdateSunatProfileSolRequestDto,
} from "../dto/sunat-profile-saved-response.dto";
import type { SunatTaxRegime } from "../utils/tax-regime";

export async function createSunatProfileApi(
  requestDto: CreateSunatProfileRequestDto,
): Promise<SunatProfileSavedResponseDto> {
  const formData = new FormData();

  formData.append("name", requestDto.name);

  if (requestDto.description !== undefined) {
    formData.append("description", requestDto.description);
  }

  formData.append("ruc", requestDto.ruc);
  formData.append("razonSocial", requestDto.razonSocial);
  formData.append("countryCode", requestDto.countryCode);
  formData.append("ubigeo", requestDto.ubigeo);
  formData.append("address", requestDto.address);
  formData.append("establishmentCode", requestDto.establishmentCode);
  formData.append("taxRegime", requestDto.taxRegime);

  formData.append("solUser", requestDto.solUser);
  formData.append("solPassword", requestDto.solPassword);
  formData.append("certificatePassword", requestDto.certificatePassword);

  formData.append("certificate", requestDto.certificate);

  if (requestDto.logo !== undefined) {
    formData.append("logo", requestDto.logo);
  }

  const { data } = await axiosAuth.post<SunatProfileSavedResponseDto>(
    `${API.sunat}/api/v1/sunat-profiles`,
    formData,
  );

  return data;
}

export async function getSunatProfileApi(id: string): Promise<SunatProfileResponseDto> {
  const { data } = await axiosAuth.get<SunatProfileResponseDto>(
    // `${GATEWAY.integrations}/sunat-profiles/${id}`
    `${API.sunat}/api/v1/sunat-profiles/${id}`,
  );

  return data;
}

export async function getSunatProfilesApi(): Promise<SunatProfileResponseDto[]> {
  const { data } = await axiosAuth.get<SunatProfileResponseDto[]>(
    // `${GATEWAY.integrations}/sunat-profiles`
    `${API.sunat}/api/v1/sunat-profiles`,
  );

  return data;
}

export async function setDefaultSunatProfileApi(id: string): Promise<SunatProfileResponseDto> {
  const { data } = await axiosAuth.patch<SunatProfileResponseDto>(
    // `${GATEWAY.integrations}/sunat-profiles/${id}/default`
    `${API.sunat}/api/v1/sunat-profiles/${id}/default`,
  );

  return data;
}

/** Activa un RUC desactivado. Usa un cupo: 402 SUNAT_RUC_LIMIT_REACHED si no hay uno libre. */
export async function activateSunatProfileApi(id: string): Promise<SunatProfileResponseDto> {
  const { data } = await axiosAuth.patch<SunatProfileResponseDto>(
    `${API.sunat}/api/v1/sunat-profiles/${id}/activate`,
  );

  return data;
}

/** Desactiva un RUC (conserva certificado y SOL) y libera su cupo. */
export async function deactivateSunatProfileApi(id: string): Promise<SunatProfileResponseDto> {
  const { data } = await axiosAuth.patch<SunatProfileResponseDto>(
    `${API.sunat}/api/v1/sunat-profiles/${id}/deactivate`,
  );

  return data;
}

export async function updateSunatProfileEstablishmentCodeApi(
  id: string,
  establishmentCode: string,
): Promise<SunatProfileResponseDto> {
  const { data } = await axiosAuth.patch<SunatProfileResponseDto>(
    `${API.sunat}/api/v1/sunat-profiles/${id}`,
    { establishmentCode },
  );

  return data;
}

/** Changes the issuer's tax regime (GENERAL or NUEVO_RUS). */
export async function updateSunatProfileTaxRegimeApi(
  id: string,
  taxRegime: SunatTaxRegime,
): Promise<SunatProfileResponseDto> {
  const { data } = await axiosAuth.patch<SunatProfileResponseDto>(
    `${API.sunat}/api/v1/sunat-profiles/${id}`,
    { taxRegime },
  );

  return data;
}

export async function replaceSunatProfileCertificateApi(
  id: string,
  requestDto: ReplaceSunatProfileCertificateRequestDto,
): Promise<SunatProfileResponseDto> {
  const formData = new FormData();

  formData.append("certificatePassword", requestDto.certificatePassword);
  formData.append("certificate", requestDto.certificate);

  const { data } = await axiosAuth.put<SunatProfileResponseDto>(
    `${API.sunat}/api/v1/sunat-profiles/${id}/certificate`,
    formData,
  );

  return data;
}

/** Changes SOL user and password. ms-sunat checks them with SUNAT first (when enabled). */
export async function updateSunatProfileSolApi(
  id: string,
  requestDto: UpdateSunatProfileSolRequestDto,
): Promise<SunatProfileSavedResponseDto> {
  const { data } = await axiosAuth.patch<SunatProfileSavedResponseDto>(
    `${API.sunat}/api/v1/sunat-profiles/${id}/sol`,
    requestDto,
  );

  return data;
}

export async function deleteSunatProfileApi(id: string): Promise<void> {
  await axiosAuth.delete<void>(`${API.sunat}/api/v1/sunat-profiles/${id}`);
}

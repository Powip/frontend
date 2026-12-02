import type { SunatProfileResponseDto } from "./sunat-profile-response.dto";

/** SOL check done by ms-sunat before saving (never persisted: it lives in this response only). */
export type SolVerificationStatus =
  | "VALID"
  | "INVALID"
  | "NOT_AUTHORIZED"
  | "UNAVAILABLE"
  | "SKIPPED";

export interface SolVerificationDto {
  status: SolVerificationStatus;
  sunatCode: string | null;
  detail: string;
}

/** Something to fix that did not stop the save (e.g. certificate expiring soon, SOL not verified). */
export interface SunatProfileWarningDto {
  code: string;
  message: string;
}

/**
 * Response of POST /sunat-profiles and PATCH /sunat-profiles/:id/sol.
 * `warnings` and `solVerification` are optional: an older ms-sunat doesn't send them.
 */
export interface SunatProfileSavedResponseDto extends SunatProfileResponseDto {
  warnings?: SunatProfileWarningDto[];
  solVerification?: SolVerificationDto | null;
}

export interface UpdateSunatProfileSolRequestDto {
  solUser: string;
  solPassword: string;
}

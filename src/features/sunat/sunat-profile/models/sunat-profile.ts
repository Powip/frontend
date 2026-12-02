import type { CountryCode } from "../../shared/enums/sunat.enums";
import type {
  SolVerificationDto,
  SunatProfileWarningDto,
} from "../dto/sunat-profile-saved-response.dto";
import type { SunatTaxRegime } from "../utils/tax-regime";

/** Motivo por el que el sistema desactivó un RUC (null = lo desactivó el usuario o está activo). */
export type SunatProfileDeactivationReason = "UNPAID";

export interface SunatProfile {
  id: string;
  companyId: string;

  name: string;
  description: string | null;

  ruc: string;
  razonSocial: string;

  countryCode: CountryCode;
  ubigeo: string;
  address: string;
  establishmentCode: string;

  /** GENERAL (con IGV) or NUEVO_RUS (solo boletas, sin IGV). */
  taxRegime: SunatTaxRegime;

  logoUrl: string | null;

  certificateSubject: string | null;
  certificateSerial: string | null;

  certificateValidFrom: Date | null;
  certificateValidUntil: Date | null;

  isDefault: boolean;
  isActive: boolean;
  /** UNPAID: lo apagó el sistema porque había más RUC activos que cupos pagados. */
  deactivationReason: SunatProfileDeactivationReason | null;
  /** Última vez que se activó. Null en RUC activados antes de que existiera el dato: se usa createdAt. */
  activatedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

/** What ms-sunat answers after creating a profile or changing its SOL credentials. */
export interface SunatProfileSaveResult {
  profile: SunatProfile;
  warnings: SunatProfileWarningDto[];
  /** null when ms-sunat is older than the SOL check. */
  solVerification: SolVerificationDto | null;
}

import { z } from "zod";
import { COUNTRY_CODES } from "../../shared/enums/sunat.enums";
import { ESTABLISHMENT_CODE_ERROR, ESTABLISHMENT_CODE_PATTERN } from "../utils/establishment-code";
import { SUNAT_TAX_REGIMES } from "../utils/tax-regime";

/**
 * Same rules and messages as ms-sunat (create-sunat-profile-request.dto):
 * the form stops before sending, and a 400 from an older/other client still
 * reads the same.
 */
function requiredText(message: string) {
  return z.string({ error: message }).trim().min(1, message);
}

export const solUserSchema = requiredText("El usuario SOL es obligatorio");

// Not trimmed: a SOL password may legitimately contain spaces.
export const solPasswordSchema = z
  .string({ error: "La clave SOL es obligatoria" })
  .min(1, "La clave SOL es obligatoria");

export const createSunatProfileSchema = z.object({
  name: z
    .string({ error: "El nombre del perfil es obligatorio" })
    .trim()
    .min(3, "El nombre debe tener al menos 3 caracteres")
    .max(100, "El nombre puede tener como máximo 100 caracteres"),

  description: z.string().optional(),

  ruc: requiredText("El RUC es obligatorio").regex(/^\d{11}$/, "El RUC debe tener 11 dígitos"),

  razonSocial: requiredText("La razón social es obligatoria"),

  countryCode: z.enum(COUNTRY_CODES, {
    error: "El país es obligatorio",
  }),

  ubigeo: requiredText("El ubigeo es obligatorio").regex(
    /^\d{6}$/,
    "El ubigeo debe tener 6 dígitos",
  ),

  address: requiredText("La dirección fiscal es obligatoria"),

  establishmentCode: z
    .string({
      error: "El código de establecimiento es obligatorio",
    })
    .trim()
    .regex(ESTABLISHMENT_CODE_PATTERN, ESTABLISHMENT_CODE_ERROR),

  taxRegime: z.enum(SUNAT_TAX_REGIMES, {
    error: "El régimen tributario es obligatorio",
  }),

  solUser: solUserSchema,

  solPassword: solPasswordSchema,

  certificatePassword: z
    .string({ error: "La clave del certificado es obligatoria" })
    .min(1, "La clave del certificado es obligatoria"),

  certificate: z
    .instanceof(File, {
      error: "Sube el certificado digital (.p12 o .pfx)",
    })
    .refine(
      (file) => /\.(p12|pfx)$/i.test(file.name),
      "El certificado debe ser un archivo .p12 o .pfx",
    ),

  logo: z
    .instanceof(File, {
      error: "El logo debe ser una imagen",
    })
    .optional(),
});

export type CreateSunatProfileFormValues = z.infer<typeof createSunatProfileSchema>;

export const updateSunatProfileSolSchema = z.object({
  solUser: solUserSchema,
  solPassword: solPasswordSchema,
});

export type UpdateSunatProfileSolFormValues = z.infer<typeof updateSunatProfileSolSchema>;

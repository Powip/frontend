import { toast } from "sonner";
import type { SunatProfileSaveResult } from "../models/sunat-profile";

/**
 * Toasts after creating a profile or changing its SOL: one success, then one
 * warning per thing to fix that didn't stop the save (certificate expiring,
 * SOL not verified...).
 */
export function notifySunatProfileSaved(result: SunatProfileSaveResult, successMessage: string) {
  toast.success(successMessage);

  for (const warning of result.warnings) {
    toast.warning(warning.message, { duration: 10_000 });
  }
}

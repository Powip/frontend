import { useQuery } from "@tanstack/react-query";
import { checkSunatDocumentRegisteredApi } from "../api/sunat-document.api";

/**
 * Pregunta a SUNAT si el número del comprobante ya está registrado. Solo corre
 * con `enabled` (al abrir el aviso) y nunca usa caché: cada apertura pregunta de nuevo.
 */
export function useCheckSunatDocumentRegistered(documentId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["sunat-document-registration-check", documentId],
    queryFn: () => checkSunatDocumentRegisteredApi(documentId),
    enabled: enabled && documentId !== "",
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}

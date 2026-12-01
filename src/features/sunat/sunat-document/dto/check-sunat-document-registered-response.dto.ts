/**
 * REGISTERED: SUNAT dice que el número ya existe (ACEPTADO, ANULADO o AUTORIZADO).
 * NOT_REGISTERED: SUNAT dice NO EXISTE. UNKNOWN: la consulta no pudo responder.
 */
export type RegistrationStatusDto = "REGISTERED" | "NOT_REGISTERED" | "UNKNOWN";

export interface CheckSunatDocumentRegisteredResponseDto {
  documentId: string;
  /** "B001-00001501": el número que el usuario busca en SOL. */
  documentNumber: string;
  status: RegistrationStatusDto;
  /** estadoCp de SUNAT cuando respondió; null si no. */
  sunatState: string | null;
  /** Nombre del estado (ACEPTADO...) o el motivo por el que no se pudo consultar. */
  detail: string | null;
}

import { API } from "@/lib/api";
import axiosAuth from "@/lib/axiosAuth";
import type { SunatDocumentRequestDto } from "../sunat-document/dto/create-sunat-documents-request.dto";

// «Notas de crédito requieren aprobación» (opción por empresa en ms-sunat).
// Con la opción activa, quien no es dueño de la cuenta no emite la nota: deja una
// solicitud. La dueña (company.user_id) la aprueba (se emite con el flujo normal)
// o la rechaza con un motivo. El servidor decide quién es dueño; el navegador
// solo muestra lo que el servidor permite.

export const CREDIT_NOTE_REQUEST_STATUSES = {
  PENDING: "PENDING",
  APPROVING: "APPROVING",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
} as const;

export type CreditNoteRequestStatus =
  (typeof CREDIT_NOTE_REQUEST_STATUSES)[keyof typeof CREDIT_NOTE_REQUEST_STATUSES];

export interface CreditNoteApprovalSettings {
  /** La empresa pide aprobación de la dueña para las notas de crédito. */
  approvalRequired: boolean;
  /** Quien mira es la dueña. `null` cuando la opción está apagada. */
  isOwner: boolean | null;
}

export interface CreditNoteRequestActor {
  userId: string;
  email: string | null;
}

export interface CreditNoteRequest {
  id: string;
  referenceDocumentId: string;
  orderId: string;
  series: string;
  reasonCode: string;
  reasonDescription: string;
  currency: string;
  grandTotal: number;
  items: { sku: string; productName: string; quantity: number }[];
  status: CreditNoteRequestStatus;
  requestedBy: CreditNoteRequestActor;
  requestedAt: string;
  resolvedBy: CreditNoteRequestActor | null;
  resolvedAt: string | null;
  rejectionReason: string | null;
  creditNoteDocumentId: string | null;
  lastError: string | null;
}

const BASE = () => `${API.sunat}/api/v1/credit-note-requests`;

export async function getCreditNoteApprovalSettingsApi(
  signal?: AbortSignal,
): Promise<CreditNoteApprovalSettings> {
  const { data } = await axiosAuth.get<CreditNoteApprovalSettings>(`${BASE()}/settings`, {
    signal,
  });
  return data;
}

export async function listCreditNoteRequestsApi(
  signal?: AbortSignal,
): Promise<CreditNoteRequest[]> {
  const { data } = await axiosAuth.get<CreditNoteRequest[]>(BASE(), { signal });
  return data;
}

/** Mismo cuerpo que una nota de POST /sunat-documents. No emite nada. */
export async function createCreditNoteRequestApi(
  request: SunatDocumentRequestDto,
): Promise<CreditNoteRequest> {
  const { data } = await axiosAuth.post<CreditNoteRequest>(BASE(), request);
  return data;
}

export async function approveCreditNoteRequestApi(id: string): Promise<CreditNoteRequest> {
  const { data } = await axiosAuth.post<CreditNoteRequest>(`${BASE()}/${id}/approve`);
  return data;
}

export async function rejectCreditNoteRequestApi(
  id: string,
  reason: string,
): Promise<CreditNoteRequest> {
  const { data } = await axiosAuth.post<CreditNoteRequest>(`${BASE()}/${id}/reject`, { reason });
  return data;
}

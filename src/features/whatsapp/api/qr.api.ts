import { API } from "@/lib/api";
import axiosAuth from "@/lib/axiosAuth";
import { assertWhatsAppContractAvailable } from "../constants/whatsapp-contracts";

/** Conexión no oficial por QR (WhatsApp Web). El servidor decide quién la ve. */
const BASE = `${API.integrations}/wa/qr`;

export type WhatsAppQrStatus =
  | "connecting"
  | "waiting_qr"
  | "connected"
  | "reconnecting"
  | "qr_expired"
  | "logged_out"
  | "disconnected"
  | "failed";

export interface WhatsAppQrSession {
  id: string;
  storeId: string | null;
  phoneNumber: string | null;
  assignedUserId: string | null;
  assignedUserName: string | null;
  status: WhatsAppQrStatus;
  lastError: string | null;
  updatedAt: string;
  /** Solo en GET /sessions/:id mientras espera el escaneo. */
  qrDataUrl?: string | null;
}

/** ¿Este usuario ve «Conectar con QR»? Ante cualquier error, no. */
export async function getWhatsAppQrAccess(): Promise<boolean> {
  try {
    assertWhatsAppContractAvailable("qrConnection");
    const { data } = await axiosAuth.get<{ allowed?: boolean }>(`${BASE}/access`);
    return data?.allowed === true;
  } catch {
    return false;
  }
}

export async function createWhatsAppQrSession(input: {
  storeId: string;
  assignedUserId?: string | null;
  assignedUserName?: string | null;
}): Promise<WhatsAppQrSession> {
  assertWhatsAppContractAvailable("qrConnection");
  const { data } = await axiosAuth.post<WhatsAppQrSession>(`${BASE}/sessions`, input);
  return data;
}

export async function getWhatsAppQrSession(id: string): Promise<WhatsAppQrSession> {
  assertWhatsAppContractAvailable("qrConnection");
  const { data } = await axiosAuth.get<WhatsAppQrSession>(
    `${BASE}/sessions/${encodeURIComponent(id)}`,
  );
  return data;
}

export async function listWhatsAppQrSessions(storeId: string): Promise<WhatsAppQrSession[]> {
  assertWhatsAppContractAvailable("qrConnection");
  const { data } = await axiosAuth.get<WhatsAppQrSession[]>(`${BASE}/sessions`, {
    params: { storeId },
  });
  return Array.isArray(data) ? data : [];
}

export async function disconnectWhatsAppQrSession(id: string): Promise<void> {
  assertWhatsAppContractAvailable("qrConnection");
  await axiosAuth.post(`${BASE}/sessions/${encodeURIComponent(id)}/disconnect`, {});
}

/** Texto y tono de cada estado, para la persona (no técnico). */
export const QR_STATUS_VIEW: Record<
  WhatsAppQrStatus,
  { label: string; tone: "ok" | "warn" | "err" | "neutral" }
> = {
  connecting: { label: "Conectando…", tone: "neutral" },
  waiting_qr: { label: "Esperando escaneo", tone: "warn" },
  connected: { label: "Conectado", tone: "ok" },
  reconnecting: { label: "Reconectando…", tone: "warn" },
  qr_expired: { label: "Vuelve a escanear", tone: "err" },
  logged_out: { label: "Vuelve a escanear", tone: "err" },
  disconnected: { label: "Desconectado", tone: "neutral" },
  failed: { label: "No se pudo conectar", tone: "err" },
};

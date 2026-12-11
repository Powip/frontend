"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { QrCode } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { WaCard, WaCardHeader } from "@/components/whatsapp/ui/WaCard";
import { WaPill } from "@/components/whatsapp/ui/WaPill";
import { waButton } from "@/components/whatsapp/ui/wa-classes";
import {
  disconnectWhatsAppQrSession,
  listWhatsAppQrSessions,
  QR_STATUS_VIEW,
  type WhatsAppQrSession,
} from "@/features/whatsapp/api/qr.api";
import { errorMessage } from "./connection-types";

interface QrSessionsSectionProps {
  storeId: string;
  storeName: string;
  /** Abre el diálogo del QR (también para volver a escanear). */
  onScan: () => void;
}

export const qrSessionsKey = (storeId: string) => ["whatsapp-qr-sessions", storeId] as const;

/** Solo la sesión más reciente de cada número (el servidor las da de la más nueva a la más vieja). */
function latestByPhone(sessions: WhatsAppQrSession[]): WhatsAppQrSession[] {
  const seen = new Set<string>();
  return sessions.filter((session) => {
    const key = session.phoneNumber ?? session.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Números conectados por QR (no oficial): estado de la sesión, desconectar y volver a escanear. */
export function QrSessionsSection({ storeId, storeName, onScan }: QrSessionsSectionProps) {
  const queryClient = useQueryClient();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const query = useQuery({
    queryKey: qrSessionsKey(storeId),
    queryFn: () => listWhatsAppQrSessions(storeId),
    refetchInterval: 5000,
  });
  const sessions = latestByPhone(query.data ?? []);

  const disconnect = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await disconnectWhatsAppQrSession(id);
      await queryClient.invalidateQueries({ queryKey: qrSessionsKey(storeId) });
    } catch (caught) {
      setError(errorMessage(caught, "No se pudo desconectar."));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <WaCard aria-labelledby="qr-sessions-title">
      <WaCardHeader
        titleId="qr-sessions-title"
        title="Números conectados con QR"
        description={`Conexión no oficial, como WhatsApp Web. Solo para responder y escribir uno a uno (${storeName}).`}
        actions={
          <Button type="button" className={waButton({ size: "sm" })} onClick={onScan}>
            <QrCode aria-hidden="true" />
            Conectar con QR
          </Button>
        }
      />
      {query.isLoading ? (
        <p className="m-0 text-[13px] text-wa-muted">Cargando…</p>
      ) : sessions.length === 0 ? (
        <p className="m-0 text-[13px] text-wa-muted">Aún no hay números conectados con QR.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {sessions.map((session) => {
            const view = QR_STATUS_VIEW[session.status];
            const rescan = session.status === "qr_expired" || session.status === "logged_out";
            const live = session.status !== "disconnected" && session.status !== "failed";
            return (
              <li
                key={session.id}
                className="flex flex-wrap items-center gap-2.5 rounded-lg border border-wa-border p-3 text-[13px]"
              >
                <b className="font-semibold">
                  {session.phoneNumber ? `+${session.phoneNumber}` : "Número por vincular"}
                </b>
                <WaPill tone={view.tone}>{view.label}</WaPill>
                <span className="text-wa-muted">
                  {session.assignedUserName
                    ? `Vendedora: ${session.assignedUserName}`
                    : "Bandeja de la tienda"}
                </span>
                <span className="ml-auto flex gap-2">
                  {(rescan || !live) && (
                    <Button type="button" className={waButton({ size: "sm" })} onClick={onScan}>
                      Volver a escanear
                    </Button>
                  )}
                  {live && (
                    <Button
                      type="button"
                      className={waButton({ size: "sm", variant: "ghost-danger" })}
                      disabled={busyId === session.id}
                      onClick={() => void disconnect(session.id)}
                    >
                      Desconectar
                      <span className="sr-only"> el número {session.phoneNumber ?? ""}</span>
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {error && (
        <p role="alert" className="m-0 mt-2 text-[13px] text-wa-red">
          {error}
        </p>
      )}
    </WaCard>
  );
}

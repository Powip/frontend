"use client";

import { CheckCircle2, Loader2, QrCode, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { WaCallout } from "@/components/whatsapp/ui/WaCallout";
import { WaDialogClose } from "@/components/whatsapp/ui/WaDialogClose";
import {
  waButton,
  waDialogBody,
  waDialogContent,
  waDialogHeader,
  waDialogTitle,
} from "@/components/whatsapp/ui/wa-classes";
import {
  createWhatsAppQrSession,
  disconnectWhatsAppQrSession,
  getWhatsAppQrSession,
  listWhatsAppQrSessions,
  type WhatsAppQrSession,
} from "@/features/whatsapp/api/qr.api";
import type { WhatsAppAgentOption } from "@/features/whatsapp/models/conversation.model";
import { cn } from "@/lib/utils";
import { errorMessage, type NumberRole } from "./connection-types";
import { isRoleComplete, NumberRoleField } from "./NumberRoleField";

interface QrConnectDialogProps {
  storeId: string;
  storeName: string;
  agents?: WhatsAppAgentOption[];
  /** Al conectar: recargar los números de la tienda. */
  onConnected?: () => void;
  onClose: () => void;
}

const QR_ROLE_HINTS = {
  store: "Los chats de este número entran a la Bandeja de la tienda.",
  seller: "Los chats de este número entran asignados a la vendedora.",
};

/** Estados en los que el QR sigue vivo y hay que preguntar al servidor cada 2 s. */
const LIVE = new Set(["connecting", "waiting_qr", "reconnecting"]);

/** «Conectar con QR» (no oficial): aviso, QR de WhatsApp Web y estado hasta conectar. */
export function QrConnectDialog({
  storeId,
  storeName,
  agents = [],
  onConnected,
  onClose,
}: QrConnectDialogProps) {
  const [role, setRole] = useState<"store" | "seller">("store");
  const [sellerId, setSellerId] = useState<string | null>(null);
  const [session, setSession] = useState<WhatsAppQrSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const notified = useRef(false);
  const startingRef = useRef(false);
  const openedAt = useRef(Date.now());
  const status = session?.status ?? null;

  useEffect(() => {
    if (!session?.id || !status || !LIVE.has(status)) return;
    const id = session.id;
    let cancelled = false;
    const timer = window.setInterval(() => {
      getWhatsAppQrSession(id)
        .then((next) => {
          if (!cancelled) setSession(next);
        })
        .catch(() => undefined);
    }, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [session?.id, status]);

  // Si esta sesión se cerró pero otra de la misma tienda se conectó mientras el diálogo estaba
  // abierto (p. ej. el QR se pidió dos veces y el servidor dejó solo la última), es un éxito.
  useEffect(() => {
    if (status !== "disconnected" && status !== "failed") return;
    let cancelled = false;
    listWhatsAppQrSessions(storeId)
      .then((all) => {
        const done = all.find(
          (item) =>
            item.status === "connected" && new Date(item.updatedAt).getTime() >= openedAt.current - 5000,
        );
        if (done && !cancelled) setSession(done);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [status, storeId]);

  useEffect(() => {
    if (status === "connected" && !notified.current) {
      notified.current = true;
      onConnected?.();
    }
  }, [status, onConnected]);

  const start = async () => {
    if (startingRef.current || !isRoleComplete(role, sellerId)) return;
    startingRef.current = true;
    setStarting(true);
    setError(null);
    const seller = role === "seller" ? agents.find((agent) => agent.id === sellerId) : null;
    try {
      setSession(
        await createWhatsAppQrSession({
          storeId,
          assignedUserId: seller?.id ?? null,
          assignedUserName: seller?.name ?? null,
        }),
      );
    } catch (caught) {
      setError(errorMessage(caught, "No se pudo generar el QR."));
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  };

  // Cerrar sin terminar de vincular apaga esa sesión: no queda un QR vivo en el servidor.
  const close = () => {
    if (session?.id && status && status !== "connected") {
      void disconnectWhatsAppQrSession(session.id).catch(() => undefined);
    }
    onClose();
  };

  const expired = status === "qr_expired" || status === "logged_out";

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        showCloseButton={false}
        className={cn(waDialogContent, "max-h-[calc(100dvh-2rem)] sm:max-w-[520px]")}
      >
        <DialogHeader className={waDialogHeader}>
          <DialogTitle className={waDialogTitle}>Conectar con QR · {storeName}</DialogTitle>
          <WaDialogClose onClick={close} />
        </DialogHeader>
        <div className={cn(waDialogBody, "flex flex-col gap-3.5 overflow-y-auto")}>
          <DialogDescription className="sr-only">
            Vincula el número como WhatsApp Web, escaneando un QR desde el celular.
          </DialogDescription>
          <WaCallout tone="amber" icon={TriangleAlert}>
            Esta conexión no es oficial. WhatsApp puede bloquear números que envían mensajes
            masivos. Úsala solo para responder y escribir uno a uno.
          </WaCallout>

          {!session && (
            <>
              <NumberRoleField
                storeName={storeName}
                role={role}
                roles={["store", "seller"]}
                hints={QR_ROLE_HINTS}
                onRoleChange={(next: NumberRole) => setRole(next === "seller" ? "seller" : "store")}
                sellerId={sellerId}
                onSellerChange={setSellerId}
                agents={agents}
                disabled={starting}
              />
              <Button
                type="button"
                className={waButton({ variant: "primary" })}
                disabled={starting || !isRoleComplete(role, sellerId)}
                onClick={() => void start()}
              >
                {starting ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : (
                  <QrCode aria-hidden="true" />
                )}
                Entiendo, mostrar el QR
              </Button>
            </>
          )}

          {session && status === "waiting_qr" && session.qrDataUrl && (
            <div className="flex flex-col items-center gap-3">
              {/* biome-ignore lint/performance/noImgElement: data URL del QR, sin optimizar */}
              <img
                src={session.qrDataUrl}
                alt="Código QR para vincular WhatsApp"
                width={280}
                height={280}
                className="rounded-[10px] border border-wa-border bg-white p-2"
              />
              <ol className="m-0 flex flex-col gap-1 pl-5 text-[13px]">
                <li>Abre WhatsApp en el celular del número.</li>
                <li>Toca Ajustes (o ⋮) › Dispositivos vinculados › Vincular un dispositivo.</li>
                <li>Apunta la cámara a este QR.</li>
              </ol>
            </div>
          )}

          {session && LIVE.has(status ?? "") && !(status === "waiting_qr" && session.qrDataUrl) && (
            <WaCallout icon={Loader2} className="[&>svg]:animate-spin" role="status">
              {status === "reconnecting" ? "Reconectando…" : "Preparando el QR…"}
            </WaCallout>
          )}

          {status === "connected" && (
            <div role="status" className="flex flex-col gap-3">
              <WaCallout tone="teal" icon={CheckCircle2}>
                Conectado{session?.phoneNumber ? `: +${session.phoneNumber}` : ""}. Los chats entran
                a la Bandeja. La sesión queda guardada: no hace falta escanear de nuevo.
              </WaCallout>
              <Button type="button" className={waButton({ variant: "whatsapp" })} onClick={onClose}>
                Listo
              </Button>
            </div>
          )}

          {(expired || status === "failed" || status === "disconnected") && (
            <div role="alert" className="flex flex-col gap-3">
              <WaCallout tone="red" icon={TriangleAlert}>
                {expired
                  ? "El QR venció o se cerró la sesión. Vuelve a escanear."
                  : (session?.lastError ?? "No se pudo conectar.")}
              </WaCallout>
              <Button
                type="button"
                className={waButton({ variant: "primary" })}
                disabled={starting}
                onClick={() => void start()}
              >
                <QrCode aria-hidden="true" />
                Generar otro QR
              </Button>
            </div>
          )}

          {error && (
            <p role="alert" className="m-0 text-[13px] text-wa-red">
              {error}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

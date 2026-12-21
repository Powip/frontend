"use client";

import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { API } from "@/lib/api";
import axiosAuth from "@/lib/axiosAuth";
import { trackShalomMassive } from "@/services/shalomService";
import { decideReRegister, type ShalomTrackSnapshot } from "./shalomReRegister";

const MASSIVE_LIMIT = 50;
const UNKNOWN_TEXT = "No pudimos confirmar el estado en Shalom";

/**
 * Estado y hora de registro de las guías, en consultas masivas (nunca una por pedido: Shalom limita).
 * Por número de guía: `undefined` = consultando, `null` = no se pudo saber.
 */
export function useShalomReRegisterSnapshots(
  token: string | undefined,
  orders: Array<{ orderNumber: string; orderCode: string }>,
): Record<string, ShalomTrackSnapshot | null> {
  const signature = JSON.stringify(orders.map((o) => [o.orderNumber, o.orderCode]));
  const [result, setResult] = useState<{ signature: string; byNumber: Record<string, ShalomTrackSnapshot | null> }>({
    signature: "[]",
    byNumber: {},
  });

  useEffect(() => {
    const pairs: Array<[string, string]> = JSON.parse(signature);
    if (!token || pairs.length === 0) return;
    let cancelled = false;
    const load = async () => {
      const byNumber: Record<string, ShalomTrackSnapshot | null> = {};
      for (let i = 0; i < pairs.length; i += MASSIVE_LIMIT) {
        const chunk = pairs.slice(i, i + MASSIVE_LIMIT);
        for (const [orderNumber] of chunk) byNumber[orderNumber] = null;
        try {
          const rows = await trackShalomMassive(
            token,
            chunk.map(([orderNumber, orderCode]) => ({ orderNumber, orderCode })),
          );
          for (const row of rows ?? []) byNumber[row.orderNumber] = row as ShalomTrackSnapshot;
        } catch (error) {
          console.warn("[Shalom] No se pudo consultar el estado de las guías", error);
        }
      }
      if (!cancelled) setResult({ signature, byNumber });
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [signature, token]);

  return result.signature === signature ? result.byNumber : {};
}

interface ShalomReRegisterButtonProps {
  snapshot: ShalomTrackSnapshot | null | undefined;
  companyId: string;
  orderNumber: string;
  orderCode: string;
  orderLabel: string;
  onConfirm: () => void;
}

export default function ShalomReRegisterButton({
  snapshot,
  companyId,
  orderNumber,
  orderCode,
  orderLabel,
  onConfirm,
}: ShalomReRegisterButtonProps) {
  // Lo consultado al hacer clic manda sobre lo que se leyó al abrir la guía.
  const [latest, setLatest] = useState<ShalomTrackSnapshot | null>(null);
  const [checking, setChecking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const busy = useRef(false);

  const current = latest ?? snapshot;
  if (current === undefined) return null;
  const decision = decideReRegister(current, Date.now());

  if (decision.kind === "moved") return null;
  if (decision.kind === "wait") {
    return (
      <span className="text-[11px] text-muted-foreground">
        Volver a registrar: disponible el {format(decision.availableAt, "dd/MM 'a las' HH:mm")}
      </span>
    );
  }
  if (decision.kind === "unknown") {
    return <span className="text-[11px] text-muted-foreground">{UNKNOWN_TEXT}</span>;
  }

  const check = async () => {
    if (busy.current) return;
    busy.current = true;
    setChecking(true);
    try {
      const res = await axiosAuth.post(`${API.integrations}/shalom/track`, {
        companyId,
        orderNumber,
        orderCode,
        refresh: true,
      });
      const fresh = res.data as ShalomTrackSnapshot;
      setLatest(fresh);
      const now = decideReRegister(fresh, Date.now(), { requireFresh: true });
      if (now.kind === "offer") setConfirming(true);
      else if (now.kind === "moved") toast.info("Shalom ya movió este paquete: no se crea otra guía.");
      else toast.info(`${UNKNOWN_TEXT}. Inténtalo en unos minutos.`);
    } catch {
      toast.error(`${UNKNOWN_TEXT}. Inténtalo en unos minutos.`);
    } finally {
      busy.current = false;
      setChecking(false);
    }
  };

  return (
    <>
      <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" disabled={checking} onClick={check}>
        <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />
        Volver a registrar en Shalom
      </Button>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Volver a registrar el pedido {orderLabel}?</AlertDialogTitle>
            <AlertDialogDescription>
              Confirmo que no dejamos este paquete en Shalom. Se creará una guía nueva; si ya lo dejaste, quedarían
              dos guías
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="text-sm text-muted-foreground">
            Guía actual: <span className="font-mono">{orderNumber}</span>
          </p>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={onConfirm}>Sí, crear guía nueva</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

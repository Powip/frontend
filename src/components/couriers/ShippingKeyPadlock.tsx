"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { revealShippingKey } from "@/lib/shippingKeyAccess";

export const SHIPPING_KEY_NOTICE =
  "Estás a punto de revisar la clave secreta de un pedido. Al aceptar, se notificará al administrador que estás viendo la clave.";

/**
 * Candado de la clave secreta para quien no es el dueño del negocio. Pide confirmación; al aceptar, el servidor
 * registra la apertura y avisa al dueño, y recién entonces entrega la clave.
 */
export function ShippingKeyPadlock({
  orderId,
  orderNumber,
  onRevealed,
}: {
  orderId: string;
  orderNumber: string;
  onRevealed: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const accept = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const key = await revealShippingKey(orderId);
      setOpen(false);
      onRevealed(key ?? "");
    } catch (error) {
      const data = (error as { response?: { data?: { code?: string; message?: string } } })?.response?.data;
      toast.error((data?.code === "CLAVE_SOLO_ENVIAR" && data.message) || "No se pudo abrir la clave");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 w-24 gap-1 px-1.5 text-[10px] leading-tight"
        aria-label={`Clave secreta del pedido ${orderNumber}: ver con aviso al administrador`}
        title="Clave secreta: al verla se avisa al administrador."
        onClick={() => setOpen(true)}
      >
        <Lock className="h-3 w-3 shrink-0" />
        <span className="truncate">Ver clave</span>
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clave secreta del pedido {orderNumber}</AlertDialogTitle>
            <AlertDialogDescription>{SHIPPING_KEY_NOTICE}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
            <Button type="button" onClick={accept} disabled={busy}>
              Aceptar
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

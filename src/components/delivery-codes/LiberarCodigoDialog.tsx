"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { releaseDeliveryCode, type DeliveryCodeRow } from "@/services/deliveryCodesService";
import { deliveryLinkError } from "@/services/deliveryLinksService";

interface LiberarCodigoDialogProps {
  row: DeliveryCodeRow | null;
  onClose: () => void;
  onReleased: () => void;
}

/** Liberar = el repartidor entrega sin código. Pide motivo: queda en la auditoría con el usuario del dueño. */
export function LiberarCodigoDialog(props: LiberarCodigoDialogProps) {
  // La clave reinicia el motivo al cambiar de pedido.
  return <LiberarCodigoDialogContent key={props.row?.orderId ?? "none"} {...props} />;
}

function LiberarCodigoDialogContent({ row, onClose, onReleased }: LiberarCodigoDialogProps) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const valid = reason.trim().length >= 3;

  const submit = async () => {
    if (!row || !valid) return;
    setSaving(true);
    try {
      await releaseDeliveryCode(row.orderId, reason.trim());
      toast.success(`Entrega liberada: ${row.orderNumber}`);
      onReleased();
      onClose();
    } catch (error) {
      toast.error(deliveryLinkError(error, "No se pudo liberar la entrega."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={Boolean(row)} onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading">Liberar entrega {row?.orderNumber}</DialogTitle>
          <DialogDescription>
            {row?.driverName ? `${row.driverName} podrá` : "El repartidor podrá"} marcarlo como entregado sin el código del cliente.
            Hazlo solo si confirmaste con el cliente.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="rep-release-reason">Motivo</Label>
          <Textarea
            id="rep-release-reason"
            value={reason}
            maxLength={300}
            placeholder="Ej: El cliente perdió su celular; confirmé por llamada"
            onChange={(event) => setReason(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">Mínimo 3 caracteres. Queda registrado con tu usuario.</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Volver
          </Button>
          <Button onClick={submit} disabled={!valid || saving}>
            {saving && <Loader2 className="animate-spin" />}
            Liberar entrega
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

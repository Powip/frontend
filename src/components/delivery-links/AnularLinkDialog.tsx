"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cancelDeliveryLink, deliveryLinkError, type DeliveryLinkSummary } from "@/services/deliveryLinksService";

interface AnularLinkDialogProps {
  link: DeliveryLinkSummary | null;
  onClose: () => void;
  onCancelled: (link: DeliveryLinkSummary) => void;
}

/** Anular pide motivo (queda en la auditoría). Desde ese momento el repartidor ve «Link no disponible». */
export function AnularLinkDialog(props: AnularLinkDialogProps) {
  // La clave reinicia el motivo al cambiar de link.
  return <AnularLinkDialogContent key={props.link?.id ?? "none"} {...props} />;
}

function AnularLinkDialogContent({ link, onClose, onCancelled }: AnularLinkDialogProps) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const valid = reason.trim().length >= 3;

  const submit = async () => {
    if (!link || !valid) return;
    setSaving(true);
    try {
      const updated = await cancelDeliveryLink(link.id, reason.trim());
      toast.success("Link anulado");
      onCancelled(updated);
      onClose();
    } catch (error) {
      toast.error(deliveryLinkError(error, "No se pudo anular el link."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={Boolean(link)} onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading">Anular link {link?.label}</DialogTitle>
          <DialogDescription>
            {link?.driverName} dejará de ver los pedidos al instante y estos quedarán libres para otro link. No se puede deshacer.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="rep-cancel-reason">Motivo</Label>
          <Textarea
            id="rep-cancel-reason"
            value={reason}
            maxLength={300}
            placeholder="Ej: El repartidor cambió de ruta"
            onChange={(event) => setReason(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">Mínimo 3 caracteres. Queda registrado con tu usuario.</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Volver
          </Button>
          <Button variant="destructive" onClick={submit} disabled={!valid || saving}>
            {saving && <Loader2 className="animate-spin" />}
            Anular link
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

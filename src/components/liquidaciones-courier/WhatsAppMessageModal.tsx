"use client";

import { useState } from "react";
import { Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toWhatsAppDigits } from "@/lib/phone";

export interface WhatsAppRecipient {
  key: string;
  label: string;
  phone: string | null;
  message: string;
}

/**
 * FEAT-36 v3 (D13) — mensaje pre-redactado y editable; se abre en WhatsApp (wa.me) o se copia. El envío lo hace la
 * persona: no hay plantillas de Meta todavía. `onSent` deja constancia en el historial de la liquidación.
 */
export function WhatsAppMessageModal({
  open,
  title,
  description,
  recipients,
  onClose,
  onSent,
}: {
  open: boolean;
  title: string;
  description?: string;
  recipients: WhatsAppRecipient[];
  onClose: () => void;
  onSent?: (keys: string[]) => void;
}) {
  const [drafts, setDrafts] = useState<WhatsAppRecipient[]>(recipients);
  const [sent, setSent] = useState<string[]>([]);
  // Se reinicia solo al abrir (no en cada render del padre, para no pisar lo que se está editando).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDrafts(recipients);
      setSent([]);
    }
  }

  const update = (key: string, patch: Partial<WhatsAppRecipient>) =>
    setDrafts((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const openChat = (r: WhatsAppRecipient) => {
    const digits = toWhatsAppDigits(r.phone);
    if (!digits) {
      toast.error("Falta un teléfono válido para abrir WhatsApp.");
      return;
    }
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(r.message)}`, "_blank", "noopener,noreferrer");
    if (!sent.includes(r.key)) {
      setSent((list) => [...list, r.key]);
      onSent?.([r.key]);
    }
  };
  const copy = async (r: WhatsAppRecipient) => {
    try {
      await navigator.clipboard.writeText(r.message);
      toast.success("Mensaje copiado");
    } catch {
      toast.error("No se pudo copiar el mensaje");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">📲 {title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div className="space-y-4">
          {drafts.map((r) => (
            <div key={r.key} className="space-y-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold">{r.label}</p>
                {sent.includes(r.key) && <span className="text-xs font-medium text-emerald-600">✓ Abierto en WhatsApp</span>}
              </div>
              <Input
                aria-label={`Teléfono de ${r.label}`}
                placeholder="Teléfono (9 dígitos o con código de país)"
                value={r.phone ?? ""}
                onChange={(e) => update(r.key, { phone: e.target.value })}
                className="h-8 text-sm"
              />
              <Textarea
                aria-label={`Mensaje para ${r.label}`}
                value={r.message}
                onChange={(e) => update(r.key, { message: e.target.value })}
                rows={4}
                className="text-sm"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => copy(r)}>
                  <Copy className="mr-1 h-3.5 w-3.5" /> Copiar
                </Button>
                <Button type="button" size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => openChat(r)}>
                  <ExternalLink className="mr-1 h-3.5 w-3.5" /> Abrir WhatsApp
                </Button>
              </div>
            </div>
          ))}
          {!drafts.length && <p className="text-sm text-muted-foreground">No hay destinatarios.</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { WhatsAppIcon } from "@/components/shared/WhatsAppIcon";
import { toWhatsAppDigits } from "@/lib/phone";

export interface WhatsAppRecipient {
  key: string;
  label: string;
  phone: string | null;
  message: string;
}

const GREEN_BTN =
  "inline-flex items-center gap-1.5 rounded-[7px] bg-[#27ae60] px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50";
const GHOST_BTN = "inline-flex items-center gap-1.5 rounded-[7px] border border-border bg-card px-3.5 py-[7px] text-xs text-muted-foreground hover:text-foreground";

/**
 * FEAT-36 v3 (D13) — modal de WhatsApp de liqui.html: vista previa del mensaje (editable) y «Abrir WhatsApp» (wa.me).
 * El envío lo hace la persona: todavía no hay plantillas de Meta. `onSent` deja constancia en el historial.
 */
export function WhatsAppMessageModal({
  open,
  title,
  note,
  recipients,
  onClose,
  onSent,
}: {
  open: boolean;
  title: string;
  note?: string;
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
      toast.error(`Falta un teléfono válido para ${r.label}.`);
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
  const single = drafts.length === 1 ? drafts[0] : null;

  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="max-h-[90vh] gap-0 overflow-hidden rounded-xl p-0 sm:max-w-[440px]">
        <div className="flex items-center gap-2 border-b border-[#a5d6a7] bg-[#e8f5e9] px-[18px] py-[13px] pr-12 dark:border-emerald-500/30 dark:bg-emerald-500/10">
          <WhatsAppIcon className="h-[18px] w-[18px] text-[#27ae60]" />
          <DialogTitle className="text-sm font-bold">{title}</DialogTitle>
        </div>
        <div className="max-h-[60vh] space-y-3 overflow-y-auto px-[18px] py-4">
          <DialogDescription className="text-[11px] text-muted-foreground">Vista previa del mensaje que se enviará (puedes editarlo):</DialogDescription>
          {drafts.map((r) => (
            <div key={r.key} className="space-y-1.5">
              {!single && (
                <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                  <span>{r.label}</span>
                  {sent.includes(r.key) && <span className="text-[11px] font-medium text-[#27ae60]">✓ Abierto en WhatsApp</span>}
                </div>
              )}
              <textarea
                aria-label={`Mensaje para ${r.label}`}
                value={r.message}
                onChange={(e) => update(r.key, { message: e.target.value })}
                rows={Math.min(12, Math.max(4, r.message.split("\n").length + 1))}
                className="w-full resize-y rounded-[10px] border border-border bg-muted/50 px-3.5 py-3 font-mono text-xs leading-[1.7] outline-none focus:border-[#27ae60]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  aria-label={`Teléfono de ${r.label}`}
                  placeholder="Teléfono (9 dígitos o con código de país)"
                  value={r.phone ?? ""}
                  onChange={(e) => update(r.key, { phone: e.target.value })}
                  className="h-8 min-w-0 flex-1 rounded-[7px] border border-border bg-card px-2.5 text-xs outline-none focus:border-[#027778]"
                />
                <button type="button" className={GHOST_BTN} onClick={() => copy(r)}>
                  <Copy className="h-3.5 w-3.5" /> Copiar
                </button>
                {!single && (
                  <button type="button" className={GREEN_BTN} onClick={() => openChat(r)}>
                    <WhatsAppIcon className="h-3.5 w-3.5" /> Abrir
                  </button>
                )}
              </div>
            </div>
          ))}
          {!drafts.length && <p className="text-sm text-muted-foreground">No hay destinatarios.</p>}
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            {note ?? (single ? `Mensaje para ${single.label}.` : `Se abre un chat por destinatario (${drafts.length}). Cada mensaje lleva el detalle de su pedido.`)}
          </p>
        </div>
        <div className="flex justify-end gap-[7px] border-t border-border/60 px-[18px] py-[11px]">
          <button type="button" className={GHOST_BTN} onClick={onClose}>
            {sent.length ? "Cerrar" : "Cancelar"}
          </button>
          {single && (
            <button type="button" className={GREEN_BTN} onClick={() => openChat(single)}>
              <WhatsAppIcon className="h-3.5 w-3.5" /> {sent.includes(single.key) ? "Abrir de nuevo" : "Abrir WhatsApp"}
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export interface NotePromptConfig {
  title: string;
  description?: string;
  confirmLabel: string;
  /** Mínimo de caracteres de la nota (0 = opcional). */
  minLength: number;
  destructive?: boolean;
  /** Pide además un monto (p. ej. el costo del retorno), con su valor inicial. */
  amount?: { label: string; initial: string; optional?: boolean };
  /** Solo confirma: sin nota. */
  sinNota?: boolean;
  onConfirm: (note: string, amount?: string) => Promise<void>;
}

/** Diálogo corto para las acciones que piden un motivo (rechazar, anular, incobrable) o un monto. */
export function NotePrompt({ config, onClose }: { config: NotePromptConfig | null; onClose: () => void }) {
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [current, setCurrent] = useState<NotePromptConfig | null>(null);
  if (config !== current) {
    setCurrent(config);
    setNote("");
    setAmount(config?.amount?.initial ?? "");
  }
  const tooShort = !!config && note.trim().length < config.minLength;
  const badAmount = !!config?.amount && !(config.amount.optional && !amount.trim()) && !/^\d{1,8}(\.\d{1,2})?$/.test(amount.trim());
  const submit = async () => {
    if (!config || tooShort || badAmount) return;
    setSaving(true);
    try {
      await config.onConfirm(note.trim(), config.amount ? amount.trim() : undefined);
      onClose();
    } catch {
      // El llamador ya mostró el error; el diálogo queda abierto para corregir.
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open={!!config} onOpenChange={(value) => !value && !saving && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{config?.title}</DialogTitle>
          {config?.description && <DialogDescription>{config.description}</DialogDescription>}
        </DialogHeader>
        <div className="space-y-3">
          {config?.amount && (
            <div className="space-y-1">
              <Label htmlFor="note-prompt-amount">{config.amount.label}</Label>
              <Input id="note-prompt-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
          )}
          {!config?.sinNota && (
          <div className="space-y-1">
            <Label htmlFor="note-prompt-note">{config?.minLength ? `Motivo (mínimo ${config.minLength} caracteres)` : "Nota (opcional)"}</Label>
            <Textarea id="note-prompt-note" maxLength={400} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
            <p className="text-right text-[11px] text-muted-foreground">{note.length}/400</p>
          </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button
            onClick={submit}
            disabled={tooShort || badAmount || saving}
            className={config?.destructive ? "bg-red-600 text-white hover:bg-red-700" : "bg-[#027778] text-white hover:bg-[#026263]"}
          >
            {saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
            {config?.confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

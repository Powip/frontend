"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, Loader2, Plus, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { crmKeys } from "@/lib/crmSse";
import { crmError, sendImageMessage } from "@/services/crmService";
import type { Message, MessagePage } from "@/types/crm";

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** Fotos por envío: de una en una, en orden. Más de 10 seguidas puede bloquear un número por QR. */
export const MAX_IMAGES_PER_SEND = 10;
const CAPTION_MAX = 1024;

/** Motivo para no aceptar el archivo, o null si se puede enviar. */
export function imageProblem(file: Pick<File, "type" | "size">): string | null {
  if (!IMAGE_TYPES.includes(file.type)) return "Solo se envían fotos JPG, PNG o WebP.";
  if (file.size > MAX_IMAGE_BYTES) return "La foto pesa más de 5 MB.";
  return null;
}

/**
 * Suma los archivos elegidos a los que ya estaban: descarta los que no sirven (con su motivo)
 * y corta en el máximo por envío.
 */
export function addImages(
  current: File[],
  chosen: File[],
  max = MAX_IMAGES_PER_SEND,
): { files: File[]; problems: string[] } {
  const problems: string[] = [];
  const files = [...current];
  for (const file of chosen) {
    const problem = imageProblem(file);
    if (problem) {
      problems.push(`${file.name}: ${problem}`);
      continue;
    }
    if (files.length >= max) {
      problems.push(`Máximo ${max} fotos por envío.`);
      break;
    }
    files.push(file);
  }
  return { files, problems };
}

/** Botón del chat para enviar una o varias fotos (hasta 10); el texto va con la primera. */
export function SendImageButton({
  conversationId,
  disabled,
}: {
  conversationId: string;
  disabled?: boolean;
}) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [caption, setCaption] = useState("");
  const [sending, setSending] = useState<{ done: number; total: number } | null>(null);

  const previews = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files]);
  useEffect(
    () => () => {
      for (const url of previews) URL.revokeObjectURL(url);
    },
    [previews],
  );

  const close = () => {
    setFiles([]);
    setCaption("");
  };

  const pick = (chosen: File[]) => {
    const { files: next, problems } = addImages(files, chosen);
    for (const problem of problems) toast.error(problem);
    setFiles(next);
  };

  const addToChat = (real: Message) => {
    qc.setQueryData<MessagePage>(crmKeys.messages(conversationId), (old) =>
      old && !old.items.some((m) => m.id === real.id) ? { ...old, items: [...old.items, real] } : old,
    );
  };

  /** Envía en orden, una por una. Las que fallan se quedan en la ventana para reintentar. */
  const sendAll = async () => {
    const queue = [...files];
    const failed: File[] = [];
    let sent = 0;
    let captionLeft = caption.trim();
    setSending({ done: 0, total: queue.length });
    for (const file of queue) {
      try {
        // El texto va con la primera foto que sí sale.
        addToChat(await sendImageMessage(conversationId, file, captionLeft));
        captionLeft = "";
        sent += 1;
      } catch (err) {
        const error = crmError(err);
        failed.push(file);
        toast.error(`No se envió ${file.name}: ${error.message}`);
        // Ventana cerrada, número desconectado o límite de envíos: las demás también fallarían.
        if (
          error.code === "WINDOW_CLOSED" ||
          error.code === "CHANNEL_DISCONNECTED" ||
          error.code === "WHATSAPP_RATE_LIMIT"
        ) {
          failed.push(...queue.slice(queue.indexOf(file) + 1));
          break;
        }
      }
      setSending({ done: sent + failed.length, total: queue.length });
    }
    setSending(null);
    qc.invalidateQueries({ queryKey: crmKeys.conversations });
    qc.invalidateQueries({ queryKey: crmKeys.conversation(conversationId) });
    if (sent > 0) toast.success(sent === 1 ? "Foto enviada" : `${sent} fotos enviadas`);
    if (failed.length === 0) close();
    else {
      setFiles(failed);
      setCaption(captionLeft);
    }
  };

  const busy = sending !== null;
  const count = files.length;

  return (
    <>
      <input
        ref={input}
        type="file"
        accept={IMAGE_TYPES.join(",")}
        multiple
        className="hidden"
        data-testid="send-image-input"
        onChange={(e) => {
          const chosen = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (chosen.length) pick(chosen);
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="icon"
        disabled={disabled}
        onClick={() => input.current?.click()}
        aria-label="Enviar foto"
        title="Enviar fotos (hasta 10)"
      >
        <ImagePlus />
      </Button>
      <Dialog open={count > 0} onOpenChange={(open) => !open && !busy && close()}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{count === 1 ? "Enviar foto" : `Enviar ${count} fotos`}</DialogTitle>
            <DialogDescription>
              {count === 1
                ? "El cliente la recibe con el texto que escribas abajo."
                : "El cliente las recibe una por una, en este orden. El texto va con la primera."}
            </DialogDescription>
          </DialogHeader>
          {count === 1 ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previews[0]} alt={files[0].name} className="max-h-72 w-full rounded-md object-contain" />
          ) : (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4" aria-label="Fotos a enviar">
              {files.map((file, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: dos fotos pueden tener el mismo nombre.
                <li key={`${file.name}-${file.lastModified}-${index}`} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={previews[index]} alt={file.name} className="aspect-square w-full rounded-md object-cover" />
                  <span className="absolute left-1 top-1 rounded bg-background/90 px-1 text-xs font-medium">
                    {index + 1}
                  </span>
                  {!busy && (
                    <button
                      type="button"
                      onClick={() => setFiles(files.filter((_, i) => i !== index))}
                      aria-label={`Quitar ${file.name}`}
                      className="absolute right-1 top-1 rounded-full bg-background/90 p-0.5 hover:bg-background"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {count < MAX_IMAGES_PER_SEND && !busy && (
            <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => input.current?.click()}>
              <Plus /> Agregar fotos
            </Button>
          )}
          <Textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value.slice(0, CAPTION_MAX))}
            rows={2}
            placeholder={count === 1 ? "Pie de foto (opcional)" : "Texto con la primera foto (opcional)"}
            aria-label="Pie de foto"
            className="resize-none"
            disabled={busy}
          />
          <DialogFooter>
            <Button variant="outline" onClick={close} disabled={busy}>
              Cancelar
            </Button>
            <Button onClick={() => void sendAll()} disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}
              {busy
                ? `Enviando ${Math.min(sending.done + 1, sending.total)} de ${sending.total}…`
                : count === 1
                  ? "Enviar foto"
                  : `Enviar ${count} fotos`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

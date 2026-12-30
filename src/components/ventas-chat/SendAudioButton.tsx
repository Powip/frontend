"use client";
import { useEffect, useRef, useState } from "react";
import { FileAudio, Loader2, Mic, Square } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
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
import { crmKeys } from "@/lib/crmSse";
import { crmError, sendAudioMessage } from "@/services/crmService";
import type { Conversation, Message, MessagePage } from "@/types/crm";

export const MAX_AUDIO_BYTES = 16 * 1024 * 1024;
/** Una nota de voz larga pesa mucho y el cliente no la escucha: tope de 5 minutos. */
export const MAX_RECORDING_SECONDS = 5 * 60;
export const AUDIO_ACCEPT = "audio/mpeg,audio/mp3,audio/ogg,audio/opus,audio/mp4,audio/x-m4a,audio/aac,audio/webm,.mp3,.ogg,.opus,.m4a,.webm";

/** Instagram no acepta Ogg, Opus ni WebM. */
export const INSTAGRAM_AUDIO_ACCEPT = "audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,audio/aac,.mp3,.m4a,.mp4";

/** Motivo para no aceptar el archivo, o null si se puede enviar (el servidor revisa el formato real). */
export function audioProblem(
  file: Pick<File, "type" | "size" | "name">,
  channel?: Conversation["channel"],
): string | null {
  if (file.size === 0) return "El audio está vacío.";
  if (file.size > MAX_AUDIO_BYTES) return "El audio pesa más de 16 MB.";
  const isAudio = file.type.startsWith("audio/") || /\.(mp3|ogg|opus|m4a|mp4|aac|webm)$/i.test(file.name);
  if (!isAudio) return "Solo se envían audios MP3, M4A, MP4 u OGG.";
  if (channel === "instagram" && (/ogg|opus|webm/i.test(file.type) || /\.(ogg|opus|webm)$/i.test(file.name))) {
    return "Instagram solo acepta audios MP3, M4A o MP4.";
  }
  return null;
}

/** Formato de grabación que entiende el navegador, en orden de preferencia para WhatsApp. */
export function pickRecordingMime(
  isSupported: (mime: string) => boolean = (mime) =>
    typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(mime),
): string {
  const options = ["audio/ogg;codecs=opus", "audio/webm;codecs=opus", "audio/mp4", "audio/webm"];
  return options.find((mime) => isSupported(mime)) ?? "";
}

function extensionOf(mime: string): string {
  if (mime.startsWith("audio/ogg")) return "ogg";
  if (mime.startsWith("audio/mp4")) return "m4a";
  return "webm";
}

export function formatSeconds(total: number): string {
  const minutes = Math.floor(total / 60);
  const seconds = Math.floor(total % 60);
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

/** Botón del chat para grabar una nota de voz o elegir un audio y enviarlo. */
export function SendAudioButton({
  conversationId,
  channel,
  disabled,
}: {
  conversationId: string;
  channel: Conversation["channel"];
  disabled?: boolean;
}) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  /** Número del intento de grabación vigente; al cancelar cambia y lo anterior se descarta. */
  const attempt = useRef(0);
  /** Pidiendo permiso o grabando: evita abrir dos micrófonos. */
  const busy = useRef(false);
  const [open, setOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: stopRecording solo usa refs.
  useEffect(() => {
    if (recording && seconds >= MAX_RECORDING_SECONDS) stopRecording();
  }, [recording, seconds]);

  // Al cambiar de chat o desmontar, se descarta la grabación y se cierra el diálogo.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset solo usa refs y setters.
  useEffect(() => () => reset(), [conversationId]);

  function stopTracks(media: MediaStream) {
    for (const track of media.getTracks()) track.stop();
  }

  /** Detiene y conserva lo grabado. */
  function stopRecording() {
    busy.current = false;
    if (recorder.current?.state === "recording") recorder.current.stop();
    setRecording(false);
  }

  /** Detiene y descarta: ni el permiso ni el `onstop` que lleguen tarde hacen algo. */
  function discardRecording() {
    attempt.current += 1;
    stopRecording();
  }

  function reset() {
    discardRecording();
    setOpen(false);
    setFile(null);
    setPreview(null);
    setSeconds(0);
  }

  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error("Este navegador no puede grabar audio. Elige un archivo.");
      return;
    }
    if (busy.current) return;
    busy.current = true;
    attempt.current += 1;
    const current = attempt.current;
    let media: MediaStream;
    try {
      media = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
    } catch {
      if (current !== attempt.current) return;
      busy.current = false;
      toast.error("Permite el uso del micrófono en el navegador para grabar.");
      return;
    }
    if (current !== attempt.current) {
      stopTracks(media);
      return;
    }
    const mimeType = pickRecordingMime();
    const fail = () => {
      stopTracks(media);
      busy.current = false;
      toast.error("No se pudo iniciar la grabación. Elige un archivo.");
    };
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(media, mimeType ? { mimeType } : undefined);
    } catch {
      fail();
      return;
    }
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size > 0 && parts.push(e.data);
    rec.onstop = () => {
      stopTracks(media);
      if (current !== attempt.current) return;
      const type = rec.mimeType || mimeType || "audio/webm";
      const blob = new Blob(parts, { type });
      if (blob.size === 0) {
        toast.error("No se grabó nada. Revisa el micrófono.");
        return;
      }
      setFile(new File([blob], `nota-de-voz.${extensionOf(type)}`, { type }));
    };
    recorder.current = rec;
    setFile(null);
    setSeconds(0);
    try {
      rec.start();
    } catch {
      fail();
      return;
    }
    setRecording(true);
  }

  const send = useMutation({
    mutationFn: () => sendAudioMessage(conversationId, file as File),
    onSuccess: (real: Message) => {
      qc.setQueryData<MessagePage>(crmKeys.messages(conversationId), (old) =>
        old && !old.items.some((m) => m.id === real.id) ? { ...old, items: [...old.items, real] } : old,
      );
      qc.invalidateQueries({ queryKey: crmKeys.conversations });
      qc.invalidateQueries({ queryKey: crmKeys.conversation(conversationId) });
      toast.success("Audio enviado");
      reset();
    },
    onError: (err) => toast.error(crmError(err).message),
  });

  // Instagram no acepta notas de voz Ogg: ahí solo se envían archivos.
  const instagram = channel === "instagram";

  return (
    <>
      <input
        ref={input}
        type="file"
        accept={instagram ? INSTAGRAM_AUDIO_ACCEPT : AUDIO_ACCEPT}
        className="hidden"
        data-testid="send-audio-input"
        onChange={(e) => {
          const chosen = e.target.files?.[0];
          e.target.value = "";
          if (!chosen) return;
          const problem = audioProblem(chosen, channel);
          if (problem) {
            toast.error(problem);
            return;
          }
          discardRecording();
          setFile(chosen);
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="icon"
        disabled={disabled}
        onClick={() => setOpen(true)}
        aria-label="Enviar audio"
        title={instagram ? "Enviar un audio" : "Grabar o enviar un audio"}
      >
        {instagram ? <FileAudio /> : <Mic />}
      </Button>
      <Dialog open={open} onOpenChange={(next) => !next && !send.isPending && reset()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Enviar audio</DialogTitle>
            <DialogDescription>
              {instagram
                ? "Elige un audio (MP3, M4A o MP4, hasta 16 MB). El cliente lo recibe como audio."
                : "Graba una nota de voz o elige un audio (MP3, M4A u OGG, hasta 16 MB). El cliente lo recibe como audio."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            {instagram ? null : recording ? (
              <Button type="button" variant="destructive" onClick={stopRecording}>
                <Square /> Detener ({formatSeconds(seconds)})
              </Button>
            ) : (
              <Button type="button" variant="outline" onClick={() => void startRecording()} disabled={send.isPending}>
                <Mic /> {file ? "Grabar de nuevo" : "Grabar"}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => input.current?.click()}
              disabled={recording || send.isPending}
            >
              <FileAudio /> Elegir archivo
            </Button>
          </div>
          {recording && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <span className="h-2 w-2 animate-pulse rounded-full bg-destructive" aria-hidden /> Grabando…
              máximo {formatSeconds(MAX_RECORDING_SECONDS)}
            </p>
          )}
          {file && preview && !recording && (
            <div className="space-y-1">
              <audio controls src={preview} className="w-full" data-testid="send-audio-preview">
                <track kind="captions" />
              </audio>
              <p className="truncate text-xs text-muted-foreground">{file.name}</p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={reset} disabled={send.isPending}>
              Cancelar
            </Button>
            <Button onClick={() => send.mutate()} disabled={!file || recording || send.isPending}>
              {send.isPending && <Loader2 className="animate-spin" />}
              Enviar audio
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

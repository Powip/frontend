"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, Printer } from "lucide-react";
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

/**
 * FEAT-40 F0 — vista previa de la etiqueta de un pedido. Lo que se ve en el
 * iframe es exactamente lo que se imprime (el mismo documento). Abrir o
 * cerrar la vista previa no cambia nada; el cambio de estado, si lo hay, lo
 * hace quien la abre en `onBeforePrint`.
 */
export interface OrderLabelPreviewDialogProps {
  open: boolean;
  /** Documento completo; se arma al abrir. */
  buildDocument: () => Promise<string>;
  /** Se corre al tocar «Imprimir etiqueta»; `false` = no imprimir. */
  onBeforePrint?: () => Promise<boolean>;
  /** `false` = la sesión o el pedido cambiaron: no imprimir. */
  isCurrent?: () => boolean;
  onClose: () => void;
}

type PreviewState =
  | { status: "loading" }
  | { status: "ready"; html: string }
  | { status: "error"; reason: string };

export function OrderLabelPreviewDialog({
  open,
  buildDocument,
  onBeforePrint,
  isCurrent,
  onClose,
}: OrderLabelPreviewDialogProps) {
  const [preview, setPreview] = useState<PreviewState>({ status: "loading" });
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [printing, setPrinting] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);
  const buildRef = useRef(buildDocument);

  useEffect(() => {
    buildRef.current = buildDocument;
  }, [buildDocument]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadPreview = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    const isStale = () => requestId !== requestIdRef.current;
    setPreview({ status: "loading" });
    setFrameLoaded(false);
    try {
      const html = await buildRef.current();
      if (isStale()) return;
      setPreview({ status: "ready", html });
    } catch (error) {
      if (isStale()) return;
      console.error("Error generando la vista previa de la etiqueta", error);
      setPreview({
        status: "error",
        reason: error instanceof Error && error.message ? error.message : "Error desconocido",
      });
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadPreview();
    return () => {
      requestIdRef.current++;
      setPreview({ status: "loading" });
      setFrameLoaded(false);
      setPrinting(false);
    };
  }, [open, loadPreview]);

  const handlePrint = async () => {
    if (printing) return;
    if (isCurrent && !isCurrent()) {
      toast.error("El pedido cambió. Vuelve a abrir la vista previa para imprimir.");
      return;
    }
    setPrinting(true);
    try {
      if (onBeforePrint && !(await onBeforePrint())) return;
      if (!mountedRef.current || (isCurrent && !isCurrent())) return;
      const frameWindow = iframeRef.current?.contentWindow;
      if (!frameWindow) {
        toast.error("No se pudo acceder a la vista previa para imprimir.");
        return;
      }
      try {
        frameWindow.focus();
        frameWindow.print();
      } catch (error) {
        console.error("Error abriendo el diálogo de impresión", error);
        toast.error("No se pudo abrir el diálogo de impresión del navegador.");
      }
    } finally {
      if (mountedRef.current) setPrinting(false);
    }
  };

  const canPrint = preview.status === "ready" && frameLoaded && !printing;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="flex max-h-[95vh] flex-col sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Vista previa de la etiqueta</DialogTitle>
          <DialogDescription>
            Revisa la etiqueta antes de imprimirla o guardarla como PDF. Se
            imprime exactamente lo que ves.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1">
          {preview.status === "loading" && (
            <div
              role="status"
              className="flex h-[60vh] flex-col items-center justify-center gap-2 text-sm text-muted-foreground"
            >
              <Loader2 className="h-6 w-6 animate-spin" />
              Generando etiqueta…
            </div>
          )}

          {preview.status === "error" && (
            <div
              role="alert"
              className="flex flex-col items-center justify-center gap-3 rounded-md border border-destructive/30 bg-destructive/5 p-6 text-center text-sm"
            >
              <AlertTriangle className="h-6 w-6 text-destructive" />
              <p>No se pudo generar la etiqueta.</p>
              <p className="text-xs text-muted-foreground">Motivo: {preview.reason}</p>
              <Button variant="outline" onClick={() => void loadPreview()}>
                Reintentar
              </Button>
            </div>
          )}

          {preview.status === "ready" && (
            <iframe
              ref={iframeRef}
              title="Vista previa de la etiqueta"
              srcDoc={preview.html}
              onLoad={() => setFrameLoaded(true)}
              className="h-[65vh] w-full rounded-md border bg-white"
            />
          )}
        </div>

        <DialogFooter className="flex-wrap gap-2">
          <Button variant="outline" onClick={onClose}>
            Cerrar vista previa
          </Button>
          <Button onClick={() => void handlePrint()} disabled={!canPrint}>
            {printing ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Printer className="mr-2 h-4 w-4" />
            )}
            Imprimir etiqueta
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

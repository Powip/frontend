"use client";

import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/** Llegó el paquete que retornaba: el negocio decide si el pedido se anula o vuelve a salir. */
export function RetornoRecibidoDialog({ orderNumber, nota, onClose, onAnular, onReenviar }: {
  orderNumber: string | null; nota?: string; onClose: () => void; onAnular: () => void; onReenviar: () => void;
}) {
  return (
    <AlertDialog open={orderNumber !== null} onOpenChange={(abierto) => !abierto && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Qué hacemos con {orderNumber}?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2">
              {nota && <p>{nota}</p>}
              <p><b>Volver a enviar:</b> el pedido regresa a Pendiente, sin la guía anterior, para prepararlo otra vez.</p>
              <p><b>Anular el pedido:</b> queda anulado como devuelto por el courier. No se puede deshacer.</p>
              <p>En los dos casos el retorno queda anotado y el paquete queda por recibir en Inventario › Recepciones.</p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction className="border bg-background text-foreground hover:bg-muted" onClick={onAnular}>Anular el pedido</AlertDialogAction>
          <AlertDialogAction onClick={onReenviar}>Volver a enviar</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

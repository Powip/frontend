import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Ventana de una acción del retorno. Se desmonta al cerrar: cada vez empieza limpia. */
export function Ventana({ titulo, pedido, ocupado, onClose, children }: {
  titulo: ReactNode; pedido: string; ocupado?: boolean; onClose: () => void; children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(abierto) => { if (!abierto && !ocupado) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>{pedido}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">{children}</div>
      </DialogContent>
    </Dialog>
  );
}

export const campoSelect = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
export const leerMonto = (texto: string): number | null => {
  const limpio = texto.trim().replace(",", ".");
  return /^\d{1,4}(\.\d{1,2})?$/.test(limpio) ? Number(limpio) : null;
};

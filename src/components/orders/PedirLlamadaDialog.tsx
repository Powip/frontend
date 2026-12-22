"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorMessage } from "@/lib/orderStock";
import { pedirLlamadaOps } from "@/services/codService";

const MOTIVOS = ["Dirección no ubicada", "Coordinar horario de entrega", "Agencia cerrada o cambio de agencia", "Confirmar que sigue queriendo el pedido"];

/** FEAT-42 T7 · Operaciones pide que Atención al cliente llame antes de salir a ruta. */
export function PedirLlamadaDialog({ pedido, onClose }: { pedido: { id: string; orderNumber: string }; onClose: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const pedir = async () => {
    setGuardando(true);
    try {
      await pedirLlamadaOps(pedido.id, motivo.trim());
      toast.success(`Llamada pedida: ${pedido.orderNumber}`, { description: "Atención al cliente la ve en «Llamadas de Operaciones»." });
      onClose();
    } catch (e) { toast.error(apiErrorMessage(e, "No se pudo pedir la llamada.")); } finally { setGuardando(false); }
  };
  return (
    <Dialog open onOpenChange={(abierto) => { if (!abierto && !guardando) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Pedir llamada al cliente: {pedido.orderNumber}</DialogTitle>
          <DialogDescription>Atención al cliente lo llama antes de que salga a ruta. Cuando confirme, el pedido queda como «Contactado».</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          {MOTIVOS.map((m) => <Button key={m} type="button" size="sm" variant={motivo === m ? "default" : "outline"} onClick={() => setMotivo(m)}>{m}</Button>)}
        </div>
        <div className="space-y-1">
          <Label htmlFor="pedir-llamada-motivo">Motivo</Label>
          <Textarea id="pedir-llamada-motivo" maxLength={300} value={motivo} placeholder="Qué tiene que preguntar o confirmar" onChange={(e) => setMotivo(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={guardando} onClick={onClose}>Volver</Button>
          <Button disabled={guardando || !motivo.trim()} onClick={() => void pedir()}>{guardando ? "Pidiendo…" : "Pedir llamada"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

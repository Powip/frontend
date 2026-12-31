"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { limaToday, soles } from "@/components/liquidaciones-courier/liquidationFormat";
import { usePaymentProofPolicy } from "@/hooks/usePaymentProofPolicy";
import { useAccionRetorno } from "@/hooks/useRetornos";
import { proofDuplicateMessage, useOperationCheck } from "@/lib/paymentProofDuplicate";
import { enlazarPagoRetorno, registrarPagoPedido, type Retorno } from "@/services/retornosService";
import { campoSelect, Ventana } from "./Ventana";

const digitos = (t: string) => t.replace(/\D/g, "");

/** §7 — el cliente ya pagó el nuevo envío. Lo valida Finanzas, como cualquier pago. */
export function PagoRetornoDialog({ retorno: r, onClose, onListo }: { retorno: Retorno; onClose: () => void; onListo?: (r: Retorno) => void }) {
  const [metodo, setMetodo] = useState("YAPE");
  const [operacion, setOperacion] = useState("");
  const [archivo, setArchivo] = useState<File | null>(null);
  const revision = useOperationCheck(metodo, operacion);
  // La misma regla que en Validar pagos: la captura es obligatoria, salvo el rol exceptuado por la empresa.
  const { exempt } = usePaymentProofPolicy();
  const { ocupado, hacer } = useAccionRetorno();
  const monto = r.nuevo?.monto ?? 0;
  const repetido = revision.state === "duplicate";
  const falta = digitos(operacion).length < 5 ? "El Nº de operación tiene al menos 5 dígitos." : null;
  const guardar = async () => {
    const hecho = await hacer(async () => {
      let pago: { id: string };
      try {
        pago = await registrarPagoPedido(r.orderId, { monto, metodo, operacion: operacion.trim(), archivo, fecha: limaToday() });
      } catch (error) {
        const texto = proofDuplicateMessage(error);
        throw texto ? { response: { data: { message: texto } } } : error;
      }
      // El pago ya quedó guardado: si esto falla, se enlaza solo por el monto al volver a cargar la lista.
      return enlazarPagoRetorno(r.id, pago.id).catch(() => r);
    });
    if (hecho) {
      toast.success("Pago registrado. Falta que Finanzas lo valide");
      onListo?.(hecho);
      onClose();
    }
  };
  return (
    <Ventana titulo="Registrar pago del nuevo envío" pedido={[r.orderNumber, r.cliente].filter(Boolean).join(" · ")} ocupado={ocupado} onClose={onClose}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="pag-monto">Monto</Label><Input id="pag-monto" readOnly value={soles(monto)} className="bg-muted" /></div>
        <div className="space-y-1">
          <Label htmlFor="pag-metodo">Método</Label>
          <select id="pag-metodo" className={campoSelect} value={metodo} onChange={(e) => setMetodo(e.target.value)}>
            <option value="YAPE">Yape</option><option value="PLIN">Plin</option><option value="TRANSFERENCIA">Transferencia</option>
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="pag-operacion">Nº de operación *</Label>
          <Input id="pag-operacion" inputMode="numeric" maxLength={24} autoComplete="off" value={operacion} onChange={(e) => setOperacion(e.target.value)} />
          {repetido ? <p role="alert" className="text-xs text-destructive">Ese Nº de operación ya está registrado en otro pago.</p> : operacion && falta && <p className="text-xs text-muted-foreground">{falta}</p>}
        </div>
        <div className="space-y-1"><Label htmlFor="pag-archivo">Comprobante{exempt ? "" : " *"}</Label><Input id="pag-archivo" type="file" accept="image/*" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} /></div>
      </div>
      <p className="text-xs text-muted-foreground">Lo valida Finanzas en Validar pagos. Después el pedido puede volver a Operaciones.</p>
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={ocupado} onClick={onClose}>Cancelar</Button>
        <Button disabled={!!falta || (!exempt && !archivo) || repetido || ocupado} onClick={() => void guardar()}>{ocupado ? "Guardando..." : "Registrar pago"}</Button>
      </div>
    </Ventana>
  );
}

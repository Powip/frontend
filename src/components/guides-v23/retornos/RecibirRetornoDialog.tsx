"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { soles } from "@/components/liquidaciones-courier/liquidationFormat";
import { useCompanyWarehouses } from "@/hooks/useCompanyWarehouses";
import { useAccionRetorno } from "@/hooks/useRetornos";
import { recibirRetorno, type Retorno } from "@/services/retornosService";
import { Opcion } from "../piezas";
import { campoSelect, Ventana } from "./Ventana";

/** §6 — cómo llegó cada producto. Nada entra al stock antes de esto. */
export function RecibirRetornoDialog({ retorno: r, onClose, onListo }: { retorno: Retorno; onClose: () => void; onListo?: (r: Retorno) => void }) {
  const [danados, setDanados] = useState<Record<string, number>>({});
  const [elegido, setElegido] = useState<Record<string, boolean>>({});
  const [almacen, setAlmacen] = useState("");
  const { warehouses } = useCompanyWarehouses();
  const { ocupado, hacer } = useAccionRetorno();
  const activos = warehouses.filter((w) => w.status !== false);
  const soloReenvio = r.origen === "solicitud_destino";
  const notaBueno = r.orderStatus === "ANULADO" || r.decision === "anulado" ? "Vuelve al stock."
    : r.decision === "nuevo_envio" ? "Queda separado para el nuevo envío." : "Queda separado hasta que decidas. Si se anula, vuelve al stock.";
  const falta = r.productos.some((p) => elegido[p.itemId] === undefined);

  const guardar = async () => {
    const lineas = r.productos.flatMap((p) => {
      const mal = elegido[p.itemId] ? 0 : Math.min(p.cantidad, danados[p.itemId] ?? p.cantidad);
      return [
        ...(p.cantidad > mal ? [{ order_item_id: p.itemId, cantidad: p.cantidad - mal, recepcion: "bueno" as const }] : []),
        ...(mal > 0 ? [{ order_item_id: p.itemId, cantidad: mal, recepcion: "danado" as const }] : []),
      ];
    });
    const hecho = await hacer(() => recibirRetorno(r.id, { lineas, ...(almacen ? { almacen_id: almacen } : {}) }),
      (x) => x.estado === "cerrado" ? `${r.orderNumber}: cerrado` : `${r.orderNumber} está de vuelta. Falta resolverlo`);
    if (hecho) { onListo?.(hecho); onClose(); }
  };

  return (
    <Ventana titulo="¿Cómo llegó el producto?" pedido={[r.orderNumber, r.cliente].filter(Boolean).join(" · ")} ocupado={ocupado} onClose={onClose}>
      {r.productos.map((p) => (
        <fieldset key={p.itemId} className="space-y-2">
          <legend className="text-sm font-semibold">{p.nombre}{p.cantidad > 1 ? ` × ${p.cantidad}` : ""}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <Opcion activa={elegido[p.itemId] === true} titulo="En buen estado" nota={notaBueno} onClick={() => setElegido((v) => ({ ...v, [p.itemId]: true }))} />
            {!soloReenvio && <Opcion activa={elegido[p.itemId] === false} titulo="Dañado o incompleto" nota={`Va a Merma${p.costo ? `: ${soles(p.costo * Math.min(p.cantidad, danados[p.itemId] ?? p.cantidad))}` : ""}.`} onClick={() => setElegido((v) => ({ ...v, [p.itemId]: false }))} />}
          </div>
          {elegido[p.itemId] === false && p.cantidad > 1 && (
            <div className="flex items-center gap-2 text-sm">
              <Label htmlFor={`mal-${p.itemId}`}>¿Cuántos llegaron mal?</Label>
              <Input id={`mal-${p.itemId}`} type="number" min={1} max={p.cantidad} className="h-8 w-20" value={danados[p.itemId] ?? p.cantidad}
                onChange={(e) => setDanados((v) => ({ ...v, [p.itemId]: Math.max(1, Math.min(p.cantidad, Math.trunc(Number(e.target.value)) || 1)) }))} />
              <span className="text-muted-foreground">de {p.cantidad}</span>
            </div>
          )}
        </fieldset>
      ))}
      {soloReenvio && <p className="text-xs text-muted-foreground">Vuelve a Preparados con la agencia corregida. Si llegó dañado, ciérralo desde Solicitudes.</p>}
      {activos.length > 1 && !soloReenvio && (
        <div className="space-y-1">
          <Label htmlFor="ret-almacen">Almacén que recibe</Label>
          <select id="ret-almacen" className={campoSelect} value={almacen} onChange={(e) => setAlmacen(e.target.value)}>
            <option value="">El mismo del pedido</option>
            {activos.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </div>
      )}
      {r.costos.gastado > 0 && (
        <p className="text-xs text-muted-foreground">
          Envío de ida y retorno: {soles(r.costos.gastado)}{r.costos.retornoEstimado ? " (el retorno es estimado)" : ", traído por la API del courier"}. Se suma como costo de envío.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={ocupado} onClick={onClose}>Cancelar</Button>
        <Button disabled={falta || ocupado} onClick={() => void guardar()}>{ocupado ? "Guardando..." : "Ya lo recibí"}</Button>
      </div>
    </Ventana>
  );
}

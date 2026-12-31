"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { limaToday } from "@/components/liquidaciones-courier/liquidationFormat";
import { useAccionRetorno } from "@/hooks/useRetornos";
import { confirmarRetorno, type ResultadoConfirmar } from "@/services/retornosService";
import { copiarTexto } from "../MensajeCliente";
import { Aviso, Opcion } from "../piezas";
import { plural } from "../pickupKeys";
import { dondeSePide } from "./textos";
import { Ventana } from "./Ventana";

export interface PedidoRetorno {
  orderId: string; orderNumber: string; cliente: string | null; courier: string; guia: string | null; codigo?: string | null; agencia: string | null; entregado: boolean;
}
const linea = (p: PedidoRetorno) =>
  [p.orderNumber, p.guia && `Guía ${p.guia}`, p.codigo && `Código ${p.codigo}`, p.agencia, p.cliente].filter(Boolean).join(" · ");

/** §4 — el retorno se pide en el courier; aquí se confirma que ya se pidió. */
export function ConfirmarRetornoDialog({ pedidos, onClose, onListo }: { pedidos: PedidoRetorno[]; onClose: () => void; onListo: (r: ResultadoConfirmar[], yaPedido: boolean) => void }) {
  const [ya, setYa] = useState<boolean | null>(null);
  const [fecha, setFecha] = useState("");
  const [numero, setNumero] = useState("");
  const { ocupado, hacer } = useAccionRetorno();
  const lugares = [...new Set(pedidos.map((p) => dondeSePide(p.courier)))];
  const entregados = pedidos.filter((p) => p.entregado).length;
  const hoy = limaToday();
  const fechaMala = !!ya && (!fecha || fecha > hoy);

  const guardar = async () => {
    if (ya === null || fechaMala) return;
    const resultados = await hacer(() => confirmarRetorno({
      pedido_ids: pedidos.map((p) => p.orderId), ya_pedido: ya,
      ...(ya ? { pedido_en: fecha, ...(numero.trim() ? { nro_solicitud: numero.trim() } : {}) } : {}),
    }));
    if (!resultados) return;
    const bien = resultados.filter((r) => r.ok);
    const mal = resultados.filter((r) => !r.ok);
    if (bien.length) {
      const quien = bien.length === 1 ? bien[0].orderNumber ?? "El pedido" : `${bien.length} pedidos`;
      toast.success(ya ? `${quien} ${bien.length === 1 ? "pasó" : "pasaron"} a Retornos pedidos` : `${quien} ${bien.length === 1 ? "sigue" : "siguen"} en la lista: falta pedir el retorno`);
    }
    if (mal.length) toast.warning(mal.map((r) => `${r.orderNumber ?? "Pedido"}: ${r.message ?? "no se pudo guardar"}`).join(" · "));
    onListo(resultados, ya);
    onClose();
  };

  return (
    <Ventana titulo={`¿Ya pediste el retorno en ${lugares.length === 1 ? lugares[0] : "cada courier"}?`} pedido={pedidos.length === 1 ? pedidos[0].orderNumber : plural(pedidos.length, "pedido", "pedidos")} ocupado={ocupado} onClose={onClose}>
      <div className="rounded-lg border bg-muted/40 p-3 text-sm">
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold">Datos para pedirlo</p>
          <Button size="sm" variant="outline" className="h-7 gap-1" onClick={() => void copiarTexto(pedidos.map(linea).join("\n")).then((ok) => { if (ok) toast.success("Datos copiados"); })}>
            <Copy className="h-3.5 w-3.5" /> Copiar
          </Button>
        </div>
        <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto break-words text-xs">{pedidos.map((p) => <li key={p.orderId}>{linea(p)}</li>)}</ul>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Opcion activa={ya === true} titulo="Sí, ya lo pedí" nota="Pasa a Retornos pedidos para seguirlo." onClick={() => setYa(true)} />
        <Opcion activa={ya === false} titulo="Todavía no" nota="Se queda en la lista con el aviso de que falta pedirlo." onClick={() => setYa(false)} />
      </div>
      {ya && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="ret-fecha">Fecha en que lo pediste *</Label>
              <Input id="ret-fecha" type="date" max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ret-numero">Nº de solicitud</Label>
              <Input id="ret-numero" maxLength={60} placeholder="Opcional" value={numero} onChange={(e) => setNumero(e.target.value)} />
            </div>
          </div>
          {entregados > 0 && (
            <Aviso icono="⚠️" titulo={entregados === 1 ? (pedidos.length === 1 ? "Este pedido figura como ENTREGADO." : "1 pedido figura como ENTREGADO.") : `${entregados} pedidos figuran como ENTREGADO.`}>
              {entregados === 1 ? "Pasa a EN RETORNO y deja de contar como venta entregada." : "Pasan a EN RETORNO y dejan de contar como venta entregada."}
            </Aviso>
          )}
        </>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={ocupado} onClick={onClose}>Cancelar</Button>
        <Button disabled={ya === null || fechaMala || ocupado} onClick={() => void guardar()}>{ocupado ? "Guardando..." : ya === false ? "Dejar pendiente" : "Confirmar retorno"}</Button>
      </div>
    </Ventana>
  );
}

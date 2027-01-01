"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PowipPulseLoader } from "@/components/shared/PowipPulseLoader";
import { soles } from "@/components/liquidaciones-courier/liquidationFormat";
import { useAccionRetorno, useRetornosPedido } from "@/hooks/useRetornos";
import { perderEnAgencia, perderRetorno, type Retorno } from "@/services/retornosService";
import { type DatosDinero, DineroRetorno, useDineroRetorno } from "./DineroRetorno";
import { Ventana } from "./Ventana";

interface Props {
  pedido: { orderId: string; orderNumber: string; courier: string | null; costoProducto?: number | null };
  /** Con el retorno ya pedido. Sin él, el paquete todavía figura en la agencia. */
  retorno?: Retorno;
  onClose: () => void;
  onListo?: (r: Retorno) => void;
}

/** §9 — el courier ya no tiene el paquete: se anula y va a Merma. Solo el administrador. */
export function PerdidoRetornoDialog({ pedido, retorno, onClose, onListo }: Props) {
  const { data, isError, refetch } = useRetornosPedido(pedido.orderId);
  const r = retorno ?? data?.retornos.find((x) => x.estado === "por_pedir");
  if (!data)
    return (
      <Ventana titulo="El paquete se perdió" pedido={pedido.orderNumber} onClose={onClose}>
        {isError ? <p role="alert" className="text-sm">No se pudo cargar lo que pagó el cliente. <Button size="sm" variant="outline" onClick={() => void refetch()}>Reintentar</Button></p> : <PowipPulseLoader label="Cargando..." />}
      </Ventana>
    );
  const datos: DatosDinero = {
    orderId: pedido.orderId,
    pagado: r?.dinero.pagado ?? data.pedido?.pagado ?? 0, porValidar: r?.dinero.porValidar ?? data.pedido?.porValidar ?? 0,
    // El paquete no volvió: solo se gastó la ida.
    gastado: r && r.estado !== "por_pedir" ? r.costos.gastado : data.pedido?.gastado ?? 0, config: data.config,
  };
  return <Formulario pedido={pedido} retorno={retorno} datos={datos} admin={data.permisos.anular} onClose={onClose} onListo={onListo} />;
}

function Formulario({ pedido, retorno, datos, admin, onClose, onListo }: Props & { datos: DatosDinero; admin: boolean }) {
  const [respuesta, setRespuesta] = useState("");
  const yaAnulado = retorno?.decision === "anulado";
  const dinero = useDineroRetorno(datos);
  const { ocupado, hacer } = useAccionRetorno();
  const falta = respuesta.trim().length < 3 ? "Escribe qué respondió el courier." : yaAnulado ? null : dinero.falta;
  const guardar = async () => {
    const cuerpo = { motivo: "El courier perdió el paquete", respuesta_courier: respuesta.trim(), ...(yaAnulado ? {} : dinero.cuerpo()) };
    const hecho = await hacer(() => retorno ? perderRetorno(retorno.id, cuerpo) : perderEnAgencia(pedido.orderId, cuerpo), `${pedido.orderNumber} anulado. El producto pasó a Merma`);
    if (hecho) { onListo?.(hecho); onClose(); }
  };
  return (
    <Ventana titulo="El paquete se perdió" pedido={pedido.orderNumber} ocupado={ocupado} onClose={onClose}>
      <p className="text-sm">
        Úsalo solo si {pedido.courier ?? "el courier"} confirma que ya no lo tiene. {!admin && <b>Solo el administrador puede hacerlo. </b>}
        El pedido se anula y el producto pasa a Merma{pedido.costoProducto ? `: ${soles(pedido.costoProducto)}` : ""}.
      </p>
      {admin && (
        <>
          <div className="space-y-1">
            <Label htmlFor="per-respuesta">Qué respondió el courier *</Label>
            <Input id="per-respuesta" maxLength={300} placeholder="Ej.: lo destruyeron el 15/12" value={respuesta} onChange={(e) => setRespuesta(e.target.value)} />
          </div>
          {!yaAnulado && <DineroRetorno datos={datos} estado={dinero} />}
          {datos.porValidar > 0 && !yaAnulado && <p role="alert" className="text-sm text-destructive">{dinero.falta}</p>}
        </>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={ocupado} onClick={onClose}>Cancelar</Button>
        <Button variant="destructive" disabled={!admin || !!falta || ocupado} onClick={() => void guardar()}>{ocupado ? "Guardando..." : "Anular y pasar a Merma"}</Button>
      </div>
    </Ventana>
  );
}

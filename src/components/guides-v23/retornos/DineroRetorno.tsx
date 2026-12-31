"use client";

import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { soles } from "@/components/liquidaciones-courier/liquidationFormat";
import { useOrderCreditStatus } from "@/features/sunat/sunat-document/hooks/use-order-credit-status";
import { fullNumber } from "@/features/sunat/sunat-document/utils/order-credit-status";
import type { ConfigRetornos, DestinoDinero, DineroInput } from "@/services/retornosService";
import { Opcion } from "../piezas";
import { DESTINOS, resumenDinero } from "./textos";
import { campoSelect, leerMonto } from "./Ventana";

export interface DatosDinero { orderId: string; pagado: number; porValidar: number; gastado: number; config: ConfigRetornos }

/** §8 — qué pasa con lo que pagó el cliente cuando el pedido se anula. */
export function useDineroRetorno({ orderId, pagado, porValidar, config }: DatosDinero) {
  const [destino, setDestino] = useState<DestinoDinero>(config.destinoDinero);
  const [monto, setMonto] = useState(pagado.toFixed(2));
  const [medio, setMedio] = useState("");
  const [operacion, setOperacion] = useState("");
  const [marcada, setNota] = useState(false);
  // Si Powip sabe qué comprobante tiene, no se pregunta. `null` = no se pudo saber: lo marca la persona.
  const comprobantes = useOrderCreditStatus(pagado > 0)(orderId);
  const comprobante = comprobantes?.comprobante ? fullNumber(comprobantes.comprobante) : null;
  const nota = comprobantes ? !!comprobante : marcada;
  const valor = leerMonto(monto);
  const conMonto = destino !== "NEGOCIO";
  const falta = porValidar > 0 ? `Primero Finanzas debe validar o rechazar el pago de ${soles(porValidar)}.`
    : pagado > 0 && conMonto && (valor === null || valor <= 0 || valor > pagado) ? `Escribe un monto entre S/ 0.01 y ${soles(pagado)}.` : null;
  const cuerpo = (): Omit<DineroInput, "motivo"> => pagado <= 0 ? {} : {
    destino,
    ...(conMonto ? { monto: valor ?? undefined, nota_credito: nota } : {}),
    ...(destino === "DEVOLVER" ? { ...(medio ? { medio } : {}), ...(operacion.trim() ? { operacion: operacion.trim() } : {}) } : {}),
  };
  return { destino, setDestino, monto, setMonto, medio, setMedio, operacion, setOperacion, nota, setNota, sabe: !!comprobantes, comprobante, valor, conMonto, falta, cuerpo };
}

export function DineroRetorno({ datos: { pagado, gastado, config }, estado: d }: { datos: DatosDinero; estado: ReturnType<typeof useDineroRetorno> }) {
  if (pagado <= 0) return <p className="rounded-lg border bg-muted/40 p-3 text-sm">El cliente no pagó nada. El negocio pierde {soles(gastado)} de envío.</p>;
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold">El cliente pagó {soles(pagado)}. ¿Qué pasa con ese dinero?</p>
      <div className="grid gap-2">
        {(Object.keys(DESTINOS) as DestinoDinero[]).map((k) => (
          <Opcion key={k} activa={d.destino === k} titulo={DESTINOS[k].titulo} nota={DESTINOS[k].nota(config.creditoDias)} onClick={() => d.setDestino(k)} />
        ))}
      </div>
      {d.conMonto && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="din-monto">{d.destino === "CREDITO" ? "Monto del crédito *" : "Monto que le devuelves *"}</Label>
            <Input id="din-monto" inputMode="decimal" value={d.monto} onChange={(e) => d.setMonto(e.target.value)} />
          </div>
          {d.destino === "DEVOLVER" && (
            <>
              <div className="space-y-1">
                <Label htmlFor="din-medio">Cómo se le devuelve</Label>
                <select id="din-medio" className={campoSelect} value={d.medio} onChange={(e) => d.setMedio(e.target.value)}>
                  <option value="">Todavía no se le devolvió</option>
                  <option value="YAPE">Yape</option><option value="PLIN">Plin</option><option value="TRANSFERENCIA">Transferencia</option>
                </select>
              </div>
              {d.medio && (
                <div className="space-y-1">
                  <Label htmlFor="din-operacion">Nº de operación</Label>
                  <Input id="din-operacion" maxLength={60} value={d.operacion} onChange={(e) => d.setOperacion(e.target.value)} />
                </div>
              )}
            </>
          )}
        </div>
      )}
      <dl className="rounded-lg border bg-muted/40 p-3 text-sm">
        {resumenDinero(pagado, gastado, d.destino, d.valor ?? 0).map((f, i, todas) => (
          <div key={f.titulo} className={`flex justify-between gap-3 ${i === todas.length - 1 ? "mt-1 border-t pt-1 font-bold" : ""}`}><dt>{f.titulo}</dt><dd className="tabular-nums">{f.valor}</dd></div>
        ))}
      </dl>
      {d.conMonto && !d.sabe && (
        <label className="flex items-center gap-2 text-sm"><Checkbox checked={d.nota} onCheckedChange={(v) => d.setNota(v === true)} /> Tiene boleta o factura: hay que emitir la nota de crédito</label>
      )}
      {d.comprobante ? (
        <p className="rounded-lg border bg-muted/40 p-3 text-sm">
          <b>Tiene el comprobante {d.comprobante}.</b>{" "}
          {d.conMonto ? "Al anular, te llevamos a emitir su nota de crédito desde Cerrados, con el monto ya puesto." : "No se genera una nota de crédito sola: consúltalo con tu contador."}
        </p>
      ) : !d.sabe && (
        <p className="text-xs text-muted-foreground">Si tiene boleta o factura: con crédito o devolución va una nota de crédito. Si queda en el negocio, consúltalo con tu contador.</p>
      )}
    </div>
  );
}

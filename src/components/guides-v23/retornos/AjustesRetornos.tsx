"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAccionRetorno } from "@/hooks/useRetornos";
import { type ConfigRetornos, type DestinoDinero, guardarConfigRetornos } from "@/services/retornosService";
import { DESTINOS } from "./textos";
import { campoSelect, Ventana } from "./Ventana";

/** Solo el administrador: cuándo avisa un paquete sin resolver y qué pasa con el dinero al anular. */
export function AjustesRetornos({ config, onClose }: { config: ConfigRetornos; onClose: () => void }) {
  const [sinResolver, setSinResolver] = useState(String(config.diasSinResolver));
  const [credito, setCredito] = useState(String(config.creditoDias));
  const [destino, setDestino] = useState<DestinoDinero>(config.destinoDinero);
  const { ocupado, hacer } = useAccionRetorno();
  const valido = (texto: string, max: number) => /^\d{1,3}$/.test(texto) && Number(texto) >= 1 && Number(texto) <= max;
  const guardar = async () => {
    const hecho = await hacer(() => guardarConfigRetornos({ dias_sin_resolver: Number(sinResolver), credito_dias: Number(credito), destino_dinero: destino }), "Ajustes guardados");
    if (hecho) onClose();
  };
  return (
    <Ventana titulo="Ajustes de retornos" pedido="Valen para toda la empresa." ocupado={ocupado} onClose={onClose}>
      <div className="space-y-1">
        <Label htmlFor="aju-resolver">Avisar si un paquete de vuelta lleva sin resolver (días)</Label>
        <Input id="aju-resolver" inputMode="numeric" value={sinResolver} onChange={(e) => setSinResolver(e.target.value.trim())} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="aju-credito">El crédito para el próximo pedido vence en (días)</Label>
        <Input id="aju-credito" inputMode="numeric" value={credito} onChange={(e) => setCredito(e.target.value.trim())} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="aju-dinero">Al anular, lo que pagó el cliente</Label>
        <select id="aju-dinero" className={campoSelect} value={destino} onChange={(e) => setDestino(e.target.value as DestinoDinero)}>
          {(Object.keys(DESTINOS) as DestinoDinero[]).map((d) => <option key={d} value={d}>{DESTINOS[d].titulo}</option>)}
        </select>
        <p className="text-xs text-muted-foreground">Es lo que aparece elegido. Se puede cambiar en cada pedido.</p>
      </div>
      <p className="text-xs text-muted-foreground">Los días para reclamar un retorno se cambian en la ficha de cada courier.</p>
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={ocupado} onClick={onClose}>Cancelar</Button>
        <Button disabled={ocupado || !valido(sinResolver, 60) || !valido(credito, 730)} onClick={() => void guardar()}>Guardar</Button>
      </div>
    </Ventana>
  );
}

"use client";

import { useEffect, useState } from "react";
import { PowipPulseLoader } from "@/components/shared/PowipPulseLoader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useDevoluciones } from "@/hooks/useCambios";
import { type Devolucion, type EtapaDevolucion, guardarLimites, type LimitesDevolucion } from "@/services/cambiosService";
import { dateTimeLabel } from "@/components/liquidaciones-courier/liquidationFormat";
import { alertaShalom, ETAPAS, guiaDe, listaRecoge } from "./cambios";
import { agenciaParaCliente } from "./agenciaParaCliente";
import { Chip, Indicadores, Pildora } from "./piezas";
import { type AbrirCaso, SiguientePaso } from "./SiguientePaso";
import { useAccionCambio, usePermisosCambio } from "./useAccionCambio";

const ZONAS = [["", "Todas"], ["provincia", "Provincia"], ["lima", "Lima"]] as const;

/** FEAT-44 T3 (§7) — lo que el cliente tiene que devolver. Sale de aquí solo cuando almacén lo recibe. */
export function DevolucionesPorLlegar({ onAbrir }: { onAbrir: (a: AbrirCaso) => void }) {
  const { data, isError, refetch } = useDevoluciones();
  const permisos = usePermisosCambio();
  const accion = useAccionCambio();
  const [zona, setZona] = useState<Devolucion["zona"] | "">("");
  if (isError && !data)
    return (
      <div role="alert" className="flex flex-col items-center gap-3 py-10 text-sm text-muted-foreground">
        No se pudieron cargar las devoluciones.
        <Button variant="outline" size="sm" onClick={() => void refetch()}>Reintentar</Button>
      </div>
    );
  if (!data) return <PowipPulseLoader label="Cargando devoluciones..." />;
  const lista = data.items.filter((d) => !zona || d.zona === zona);
  const en = (...etapas: EtapaDevolucion[]) => data.items.filter((d) => etapas.includes(d.etapa)).length;
  return (
    <div className="mt-4">
      <p className="text-sm text-muted-foreground">Productos que un cliente debe devolver por un cambio. Salen de aquí solo cuando almacén los recibe.</p>
      <Indicadores items={[
        { titulo: "Falta que lo envíen", valor: en("espera"), nota: "provincia" },
        { titulo: "En camino", valor: en("transito"), nota: "por Shalom" },
        { titulo: "Llegaron", valor: en("agencia", "retorno"), nota: "por recoger en agencia" },
        { titulo: "Con el repartidor", valor: en("puerta", "repartidor", "diferencia"), nota: "Lima y otros couriers" },
      ]} />
      <div className="mb-3 flex flex-wrap gap-2">
        {ZONAS.map(([z, titulo]) => <Chip key={titulo} activo={zona === z} cantidad={data.items.filter((d) => !z || d.zona === z).length} onClick={() => setZona(z)}>{titulo}</Chip>)}
      </div>
      {lista.length ? (
        <div className="overflow-x-auto rounded-xl border">
          <Table className="min-w-[860px]">
            <TableHeader><TableRow>{["Debe volver", "Pedido", "Dónde está", "Días", "Avisos"].map((t) => <TableHead key={t}>{t}</TableHead>)}<TableHead><span className="sr-only">Acciones</span></TableHead></TableRow></TableHeader>
            <TableBody>
              {lista.map((d) => (
                <TableRow key={d.id} data-testid={`devolucion-${d.codigo}`}>
                  <TableCell className="whitespace-normal"><b>{listaRecoge(d)}</b><br /><span className="text-xs text-muted-foreground">{d.zona === "lima" ? "Lima" : "Provincia"}</span></TableCell>
                  <TableCell>
                    <Button variant="link" className="h-auto px-0" onClick={() => onAbrir({ orderId: d.orderId, cambioId: d.id })}>{d.codigo}</Button><br />
                    <span className="text-xs text-muted-foreground">{[d.cliente, d.telefono].filter(Boolean).join(" · ")}</span>
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {d.porAgencia && d.etapa === "espera" ? d.estadoTexto : ETAPAS[d.etapa].texto}<br />
                    <span className="text-xs text-muted-foreground">{d.devolucion
                      ? [guiaDe(d), d.devolucion.guia ? agenciaParaCliente(d.devolucion.agencia) : `Destino ${agenciaParaCliente(d.devolucion.agencia)}`].filter(Boolean).join(" · ")
                      : [d.vinculadoCourier, d.vinculado].filter(Boolean).join(" · ")}</span>
                    {d.devolucion?.consultadoEn && <><br /><span className="text-xs text-muted-foreground">Consultado a Shalom: {dateTimeLabel(d.devolucion.consultadoEn)}</span></>}
                    {alertaShalom(d) && <><br /><b className="text-xs text-destructive">{alertaShalom(d)}</b></>}
                  </TableCell>
                  <TableCell>{d.atrasada ? <Pildora tono="rojo">{d.etapa === "diferencia" ? "Revisar" : `${d.dias} de ${d.limite}`}</Pildora> : `${d.dias} de ${d.limite}`}</TableCell>
                  <TableCell>{d.avisos ?? 0}</TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-2">
                      {permisos.crear && <Button size="sm" variant={d.atrasada ? "outline" : "link"} disabled={accion.ocupado} aria-label={`${ETAPAS[d.etapa].boton} ${d.codigo}`} onClick={() => void accion.avisar(d)}>{ETAPAS[d.etapa].boton}</Button>}
                      <SiguientePaso c={d} permisos={permisos} onAbrir={onAbrir} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : <p className="rounded-xl border border-dashed py-9 text-center text-sm text-muted-foreground">Nada pendiente de volver.</p>}
      <Limites limites={data.limites} admin={permisos.admin} accion={accion} />
    </div>
  );
}

const LIMITES: Array<[keyof LimitesDevolucion, string]> = [
  ["espera", "El cliente no lo envía"], ["transito", "En camino y no llega"], ["agencia", "En agencia sin recoger"], ["repartidor", "El repartidor no lo entrega"],
];
function Limites({ limites, admin, accion }: { limites: LimitesDevolucion; admin: boolean; accion: Pick<ReturnType<typeof useAccionCambio>, "hacer" | "ocupado"> }) {
  const deTexto = (l: LimitesDevolucion) => Object.fromEntries(LIMITES.map(([k]) => [k, String(l[k])])) as Record<keyof LimitesDevolucion, string>;
  const [valores, setValores] = useState(() => deTexto(limites));
  const guardados = JSON.stringify(limites);
  useEffect(() => setValores(deTexto(JSON.parse(guardados))), [guardados]);
  const bien = LIMITES.every(([k]) => /^\d+$/.test(valores[k]) && Number(valores[k]) >= 1 && Number(valores[k]) <= 60);
  const cambio = LIMITES.some(([k]) => Number(valores[k]) !== limites[k]);
  return (
    <details className="mt-4 rounded-lg border px-4 py-3 text-sm">
      <summary className="cursor-pointer font-semibold">Días para avisar</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {LIMITES.map(([k, titulo]) => (
          <div key={k} className="space-y-1">
            <Label htmlFor={`lim-${k}`}>{titulo}</Label>
            <Input id={`lim-${k}`} type="number" min={1} max={60} disabled={!admin || accion.ocupado} value={valores[k]} onChange={(e) => setValores((v) => ({ ...v, [k]: e.target.value }))} />
          </div>
        ))}
      </div>
      <p className="mt-3 text-muted-foreground">Los cambia el administrador. Cuentan desde que empieza cada etapa.</p>
      {admin && cambio && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={!bien || accion.ocupado}
            onClick={() => void accion.hacer(() => guardarLimites(Object.fromEntries(LIMITES.map(([k]) => [k, Number(valores[k])])) as LimitesDevolucion), "Días guardados.")}>Guardar días</Button>
          {!bien && <span role="alert" className="text-destructive">Usa de 1 a 60 días.</span>}
        </div>
      )}
    </details>
  );
}

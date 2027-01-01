"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { limaToday } from "@/lib/flowMigration";
import { cn } from "@/lib/utils";
import {
  agruparMotivos,
  cambiarEstado,
  simularEstado,
  type CobroMotorizado,
  type EstadoDestino,
  type EstadoOmitido,
} from "./estadoManual";

const soles = (value: number) => `S/ ${value.toFixed(2)}`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Opcion({ name, checked, title, text, disabled, onSelect }: {
  name: string; checked: boolean; title: string; text: string; disabled: boolean; onSelect: () => void;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition-colors",
        checked ? "border-primary bg-primary/5" : "hover:bg-muted/40",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      <input type="radio" name={name} className="mt-0.5 h-4 w-4 accent-primary" checked={checked} disabled={disabled} onChange={onSelect} />
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="block text-muted-foreground">{text}</span>
      </span>
    </label>
  );
}

function NoCambian({ omitidos }: { omitidos: EstadoOmitido[] }) {
  if (!omitidos.length) return null;
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
      <b>{plural(omitidos.length, "no cambia", "no cambian")}:</b>
      <ul>
        {agruparMotivos(omitidos).map(({ motivo, pedidos }) => (
          <li key={motivo}>{motivo}: {pedidos}</li>
        ))}
      </ul>
    </div>
  );
}

interface Props {
  orderIds: string[];
  onClose: () => void;
  /** Se llama una vez, cuando algo pudo haber cambiado. */
  onChanged: () => void;
}

/** FEAT-43 T1d — cambia a mano el estado de los pedidos marcados. Montarla solo mientras está abierta. */
export default function CambiarEstadoModal({ orderIds, onClose, onChanged }: Props) {
  // La selección se fija al abrir: la pantalla de atrás se puede recargar mientras tanto.
  const [ids] = useState(() => [...new Set(orderIds)]);
  const [hoy] = useState(() => limaToday(new Date()));
  const [estado, setEstado] = useState<EstadoDestino>("DESPACHADO");
  const [fecha, setFecha] = useState(hoy);
  const [cobro, setCobro] = useState<CobroMotorizado | null>(null);
  const [avance, setAvance] = useState<number | null>(null);
  const [resultado, setResultado] = useState<{ cambiados: number; omitidos: EstadoOmitido[]; sinRespuesta: number } | null>(null);
  const deshacibles = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const fechaOk = /^\d{4}-\d{2}-\d{2}$/.test(fecha) && fecha <= hoy;
  const fechaEntrega = estado === "ENTREGADO" && fechaOk ? fecha : undefined;
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ["estado-manual", "simular", ids, estado, fechaEntrega],
    queryFn: ({ signal }) => simularEstado(ids, { estado, fechaEntrega }, signal),
    enabled: avance === null && resultado === null,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  if (data) deshacibles.current = data.resumen.deshacibles;

  const cambian = data?.cambiados.length ?? 0;
  const resumen = data?.resumen;
  const motorizado = resumen?.motorizado.total ?? 0;
  const guardando = avance !== null;
  const listo = !!data && !isFetching && cambian > 0 && !guardando
    && (estado !== "ENTREGADO" || (fechaOk && (!motorizado || !!cobro)));
  const accion = estado === "DESHACER" ? "Deshacer" : `Pasar a ${estado}`;
  const couriers = useMemo(() => resumen?.sinConfirmar.couriers.join(" y ") ?? "", [resumen]);

  const guardar = async () => {
    if (!listo || !data) return;
    setAvance(0);
    const { cambiados, omitidos, sinRespuesta } = await cambiarEstado(
      data.cambiados,
      { estado, fechaEntrega, ...(estado === "ENTREGADO" && motorizado && cobro ? { cobroMotorizado: cobro } : {}) },
      (hechos) => { if (mounted.current) setAvance(hechos); },
    );
    onChanged();
    const texto = estado === "DESHACER"
      ? `${plural(cambiados.length, "pedido volvió", "pedidos volvieron")} a su estado anterior.`
      : `${plural(cambiados.length, "pedido pasó", "pedidos pasaron")} a ${estado}.`;
    if (cambiados.length) toast.success(texto);
    if (!mounted.current) return;
    setAvance(null);
    if (!omitidos.length && !sinRespuesta) onClose();
    else setResultado({ cambiados: cambiados.length, omitidos, sinRespuesta });
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !guardando) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Cambiar estado</DialogTitle>
          <DialogDescription>{plural(ids.length, "pedido marcado", "pedidos marcados")}</DialogDescription>
        </DialogHeader>

        {resultado ? (
          <div className="space-y-3 text-sm" role="status">
            <p><b>{plural(resultado.cambiados, "pedido cambió", "pedidos cambiaron")}.</b></p>
            <NoCambian omitidos={resultado.omitidos} />
            {resultado.sinRespuesta > 0 && (
              <p className="text-destructive">
                No hubo respuesta para {plural(resultado.sinRespuesta, "pedido", "pedidos")}. Revisa su estado antes de intentar otra vez.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2.5" role="radiogroup" aria-label="Estado nuevo">
              <Opcion name="estado" checked={estado === "DESPACHADO"} disabled={guardando} onSelect={() => setEstado("DESPACHADO")}
                title="DESPACHADO" text="Ya dejé los paquetes en el courier." />
              <Opcion name="estado" checked={estado === "ENTREGADO"} disabled={guardando} onSelect={() => setEstado("ENTREGADO")}
                title="ENTREGADO" text="El cliente ya recibió su pedido." />
              {(deshacibles.current > 0 || estado === "DESHACER") && (
                <Opcion name="estado" checked={estado === "DESHACER"} disabled={guardando} onSelect={() => setEstado("DESHACER")}
                  title="Deshacer" text="Quita lo marcado a mano y vuelve al estado que informa el courier." />
              )}
            </div>

            {isError ? (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 p-3 text-sm" role="alert">
                No se pudo revisar los pedidos.
                <Button size="sm" variant="outline" onClick={() => void refetch()}>Reintentar</Button>
              </div>
            ) : !data ? (
              <p className="flex items-center gap-2 rounded-lg border p-3 text-sm text-muted-foreground" role="status">
                <Loader2 className="h-4 w-4 animate-spin" /> Revisando los pedidos…
              </p>
            ) : (
              <div className={cn("rounded-lg border p-3 text-sm", cambian > 0 && "border-[#bfe8cd] bg-[#effaf2] dark:border-emerald-500/30 dark:bg-emerald-500/10")}>
                <b>{plural(cambian, "pedido cambia", "pedidos cambian")}</b>
              </div>
            )}
            {estado === "ENTREGADO" && (
              <div className="max-w-[220px] space-y-1">
                <Label htmlFor="estado-manual-fecha">Fecha de entrega</Label>
                <Input id="estado-manual-fecha" type="date" max={hoy} value={fecha} disabled={guardando} aria-invalid={!fechaOk}
                  onChange={(event) => setFecha(event.target.value)} />
                {!fechaOk && <p className="text-xs text-destructive">Elige una fecha que no sea futura.</p>}
              </div>
            )}

            {resumen && motorizado > 0 && (
              <div className="space-y-2 text-sm">
                <p className="font-semibold">
                  {plural(motorizado, "pedido lo llevó", "pedidos los llevó")} un motorizado y {motorizado === 1 ? "tiene" : "tienen"} saldo:{" "}
                  {soles(resumen.motorizado.saldo)}. ¿Lo cobró?
                </p>
                <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="¿El motorizado cobró?">
                  <Opcion name="cobro" checked={cobro === "cobrado"} disabled={guardando} onSelect={() => setCobro("cobrado")}
                    title="Sí, cobró todo" text="Queda por rendir en Liquidaciones." />
                  <Opcion name="cobro" checked={cobro === "no_cobrado"} disabled={guardando} onSelect={() => setCobro("no_cobrado")}
                    title="No cobró" text="Sigue como saldo del cliente." />
                </div>
              </div>
            )}

            {data && <NoCambian omitidos={data.omitidos} />}

            {resumen && resumen.sinIngreso > 0 && (
              <p className="text-sm text-muted-foreground">
                Shalom confirma el ingreso. Si en 24 horas no lo recibe, el registro vence, aunque aquí diga DESPACHADO.
              </p>
            )}
            {resumen && estado === "ENTREGADO" && cambian > 0 && (
              <p className="text-sm text-muted-foreground">
                {resumen.sinConfirmar.total > 0 &&
                  `${couriers} todavía no confirma ${plural(resumen.sinConfirmar.total, "entrega", "entregas")}. Su estado se sigue viendo al lado. `}
                Cuentan como venta entregada en Administración.
                {resumen.conSaldo.total > 0 && (
                  <b className="text-amber-700 dark:text-amber-300">
                    {" "}{plural(resumen.conSaldo.total, "sigue", "siguen")} con saldo por cobrar: {soles(resumen.conSaldo.saldo)}.
                  </b>
                )}
              </p>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={guardando}>{resultado ? "Cerrar" : "Cancelar"}</Button>
          {!resultado && (
            <Button onClick={() => void guardar()} disabled={!listo}>
              {guardando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {guardando ? `Cambiando ${avance} de ${cambian}…` : `${accion} (${cambian})`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

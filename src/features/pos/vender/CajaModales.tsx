"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Lock, LockOpen, Save, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { errorTexto, Pastilla, Vacio } from "@/features/equipo/EquipoUi";
import { cn } from "@/lib/utils";
import {
  type PosAcceso,
  type PosCaja,
  type PosConteo,
  type PosLectura,
  type PosPuntoVenta,
  type PosSurtidor,
  posApi,
} from "@/services/posService";
import { AvisoCobroPendiente, esCobroPendiente } from "../AvisoCobroPos";
import { Campo, inputCls, PinDialog, POS_KEYS, rubroLabel } from "../PosUi";
import { BILLETES, fechaHora, MONEDAS, metodoLabel, r2, soles, totalConteo } from "../posCalc";
import type { Carrito, CarritoEstado } from "./carrito";

/** Conteo de efectivo por denominación (billetes y monedas), como el arqueo del mockup. */
export function ConteoGrid({
  conteo,
  onChange,
}: {
  conteo: PosConteo;
  onChange: (c: PosConteo) => void;
}) {
  const fila = (d: number) => (
    <label key={d} className="flex items-center gap-2 text-sm">
      <span className="w-16 font-medium text-foreground">
        {d >= 1 ? `S/ ${d}` : `S/ ${d.toFixed(2)}`}
      </span>
      <input
        type="number"
        min={0}
        step={1}
        inputMode="numeric"
        aria-label={`Cantidad de ${d >= 10 ? "billetes" : "monedas"} de ${d} soles`}
        value={conteo[String(d)] ?? ""}
        placeholder="0"
        onChange={(e) =>
          onChange({ ...conteo, [String(d)]: Math.max(0, Math.trunc(Number(e.target.value) || 0)) })
        }
        className={cn(inputCls, "w-20")}
      />
      <span className="ml-auto text-xs text-muted-foreground">
        {soles(d * (conteo[String(d)] || 0))}
      </span>
    </label>
  );
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Billetes
        </p>
        {BILLETES.map(fila)}
      </div>
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Monedas
        </p>
        {MONEDAS.map(fila)}
      </div>
    </div>
  );
}

/** Grifo: totalizador de cada surtidor y grado, al abrir y al cerrar el turno. */
function LecturasTurno({
  surtidores,
  valores,
  onChange,
}: {
  surtidores: PosSurtidor[];
  valores: Record<string, string>;
  onChange: (v: Record<string, string>) => void;
}) {
  return (
    <div className="space-y-2">
      {surtidores.flatMap((s) =>
        s.grados.map((g) => {
          const k = `${s.id}|${g.variantId}`;
          return (
            <label key={k} className="flex items-center gap-2 text-sm">
              <span className="flex-1 text-foreground">
                {s.nombre} · {g.nombre}
              </span>
              <input
                type="number"
                min={0}
                step={0.001}
                aria-label={`Lectura de ${s.nombre} ${g.nombre}`}
                placeholder="0.000"
                value={valores[k] ?? ""}
                onChange={(e) => onChange({ ...valores, [k]: e.target.value })}
                className={cn(inputCls, "w-32")}
              />
            </label>
          );
        }),
      )}
    </div>
  );
}

const lecturasDe = (surtidores: PosSurtidor[], valores: Record<string, string>): PosLectura[] =>
  surtidores.flatMap((s) =>
    s.grados
      .filter(
        (g) =>
          valores[`${s.id}|${g.variantId}`] !== undefined &&
          valores[`${s.id}|${g.variantId}`] !== "",
      )
      .map((g) => ({
        surtidorId: s.id,
        variantId: g.variantId,
        grado: g.nombre,
        lectura: Number(valores[`${s.id}|${g.variantId}`]) || 0,
      })),
  );

function useSurtidores(pv: PosPuntoVenta | null | undefined, activo: boolean) {
  return useQuery({
    queryKey: POS_KEYS.surtidores(pv?.id),
    queryFn: () => posApi.surtidores(pv?.id as string),
    enabled: activo && !!pv && pv.rubro === "GRIFO",
  });
}

export function AbrirCajaDialog({
  open,
  onClose,
  puntos,
  acceso,
}: {
  open: boolean;
  onClose: () => void;
  puntos: PosPuntoVenta[];
  acceso: PosAcceso;
}) {
  const qc = useQueryClient();
  const [pvId, setPvId] = useState("");
  const [conteo, setConteo] = useState<PosConteo>({});
  const [lecturas, setLecturas] = useState<Record<string, string>>({});
  const pv = puntos.find((p) => p.id === pvId) ?? null;
  const surtidores = useSurtidores(pv, open);
  // biome-ignore lint/correctness/useExhaustiveDependencies: se reinicia cada vez que se abre
  useEffect(() => {
    if (!open) return;
    setConteo({});
    setLecturas({});
    setPvId(puntos.find((p) => p.activo && !p.cajaAbierta)?.id ?? "");
  }, [open]);
  const abrir = useMutation({
    mutationFn: () =>
      posApi.abrirCaja({
        puntoVentaId: pvId,
        montoInicial: totalConteo(conteo),
        conteo,
        ...(surtidores.data?.length ? { lecturas: lecturasDe(surtidores.data, lecturas) } : {}),
      }),
    onSuccess: () => {
      toast.success("Caja abierta.");
      qc.invalidateQueries({ queryKey: ["pos"] });
      onClose();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo abrir la caja.")),
  });
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-montserrat">Abrir caja</DialogTitle>
          <DialogDescription>
            Elige el punto de venta y cuenta el efectivo inicial por denominación.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">Punto de venta</p>
            {puntos.length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {puntos.map((p) => {
                  const bloqueado = !p.activo || !!p.cajaAbierta;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={bloqueado}
                      onClick={() => setPvId(p.id)}
                      className={cn(
                        "rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                        pvId === p.id ? "border-primary bg-primary/5" : "hover:bg-muted/50",
                      )}
                    >
                      <p className="text-sm font-semibold text-foreground">{p.nombre}</p>
                      <p className="text-xs text-muted-foreground">
                        {rubroLabel(p.rubro)} · Almacén: {p.inventoryName ?? "—"}
                      </p>
                      {p.cajaAbierta && (
                        <p className="mt-1 text-xs text-yellow-700 dark:text-yellow-300">
                          Caja abierta por {p.cajaAbierta.cajeroNombre}
                        </p>
                      )}
                      {!p.activo && <p className="mt-1 text-xs text-muted-foreground">Inactivo</p>}
                    </button>
                  );
                })}
              </div>
            ) : (
              <Vacio texto="Todavía no tienes un punto de venta asignado. Créalo en «Puntos de Venta»." />
            )}
          </div>
          <Campo label="Cajero">
            <input value={acceso.userName} readOnly className={inputCls} />
          </Campo>
          {!!surtidores.data?.length && (
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                Lectura de turno (totalizador de cada surtidor y grado, al abrir)
              </p>
              <LecturasTurno
                surtidores={surtidores.data}
                valores={lecturas}
                onChange={setLecturas}
              />
            </div>
          )}
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">
              Conteo de efectivo inicial
            </p>
            <ConteoGrid conteo={conteo} onChange={setConteo} />
            <p className="mt-3 text-right text-sm">
              Monto inicial:{" "}
              <b className="font-montserrat text-lg text-primary">{soles(totalConteo(conteo))}</b>
            </p>
          </div>
        </div>
        {esCobroPendiente(abrir.error) && <AvisoCobroPendiente />}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={() => abrir.mutate()} disabled={!pvId || abrir.isPending}>
            {abrir.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <LockOpen className="h-4 w-4" />
            )}{" "}
            Abrir caja e iniciar venta
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const Fila = ({ label, valor, fuerte }: { label: string; valor: string; fuerte?: boolean }) => (
  <div
    className={cn("flex justify-between gap-2 text-sm", fuerte && "font-semibold text-foreground")}
  >
    <span className={fuerte ? "" : "text-muted-foreground"}>{label}</span>
    <span>{valor}</span>
  </div>
);

export function CerrarCajaDialog({
  open,
  onClose,
  caja,
  pv,
  acceso,
}: {
  open: boolean;
  onClose: () => void;
  caja: PosCaja;
  pv: PosPuntoVenta | null;
  acceso: PosAcceso;
}) {
  const qc = useQueryClient();
  const [conteo, setConteo] = useState<PosConteo>({});
  const [lecturas, setLecturas] = useState<Record<string, string>>({});
  const [observacion, setObservacion] = useState("");
  const [pedirPin, setPedirPin] = useState(false);
  const resumen = useQuery({
    queryKey: POS_KEYS.resumenCaja(caja.id),
    queryFn: () => posApi.resumenCaja(caja.id),
    enabled: open,
    staleTime: 0,
  });
  const surtidores = useSurtidores(pv, open);
  useEffect(() => {
    if (!open) return;
    setConteo({});
    setLecturas({});
    setObservacion("");
  }, [open]);
  const contado = totalConteo(conteo);
  const esperado = resumen.data?.efectivoEsperado ?? 0;
  const diferencia = r2(contado - esperado);
  const fueraDeTope = Math.abs(diferencia) > acceso.config.diferenciaMaxCaja;
  const hayDiferencia = Math.abs(diferencia) >= 0.01;
  const faltaObservacion = hayDiferencia && observacion.trim().length < 3;
  const cerrar = useMutation({
    mutationFn: (pin?: string) =>
      posApi.cerrarCaja(caja.id, {
        efectivoContado: contado,
        conteo,
        ...(observacion.trim() ? { observacion: observacion.trim() } : {}),
        ...(pin ? { pin } : {}),
        ...(surtidores.data?.length ? { lecturas: lecturasDe(surtidores.data, lecturas) } : {}),
      }),
    onSuccess: () => {
      toast.success("Caja cerrada.");
      qc.invalidateQueries({ queryKey: ["pos"] });
      setPedirPin(false);
      onClose();
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo cerrar la caja.")),
  });
  const r = resumen.data;
  return (
    <>
      <Dialog open={open && !pedirPin} onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-montserrat">Cerrar caja</DialogTitle>
            <DialogDescription>
              Resumen de la sesión y arqueo de efectivo por denominación.
            </DialogDescription>
          </DialogHeader>
          {resumen.isLoading || !r ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Calculando el resumen…
            </p>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 rounded-lg border p-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Fila label="Ventas" valor={`${r.ventas} (${r.anuladas} anuladas)`} />
                  <Fila label="Total vendido" valor={soles(r.totalVentas)} fuerte />
                  {r.porMetodo.map((m) => (
                    <Fila
                      key={m.metodo}
                      label={`· ${metodoLabel(m.metodo)} (${m.n})`}
                      valor={soles(m.monto)}
                    />
                  ))}
                  <Fila label="Ventas al crédito" valor={soles(r.ventasCredito)} />
                  <Fila label="Descuentos" valor={soles(r.descuentos)} />
                  {r.propinas > 0 && <Fila label="Propinas" valor={soles(r.propinas)} />}
                </div>
                <div className="space-y-1">
                  <Fila label="Monto inicial" valor={soles(r.caja.montoInicial)} />
                  <Fila label="+ Ventas en efectivo" valor={soles(r.efectivoVentas)} />
                  <Fila label="+ Ingresos de caja" valor={soles(r.ingresos)} />
                  <Fila label="+ Abonos en efectivo" valor={soles(r.abonosEfectivo)} />
                  <Fila label="− Egresos de caja" valor={soles(r.egresos)} />
                  <Fila label="− Reembolsos" valor={soles(r.reembolsos)} />
                  <Fila label="Efectivo esperado" valor={soles(r.efectivoEsperado)} fuerte />
                </div>
              </div>
              {!!surtidores.data?.length && (
                <div>
                  <p className="mb-2 text-xs font-medium text-muted-foreground">
                    Lectura de turno (totalizador final): se compara contra lo despachado
                  </p>
                  <LecturasTurno
                    surtidores={surtidores.data}
                    valores={lecturas}
                    onChange={setLecturas}
                  />
                </div>
              )}
              <div>
                <p className="mb-2 text-xs font-medium text-muted-foreground">
                  Conteo de efectivo físico (arqueo)
                </p>
                <ConteoGrid conteo={conteo} onChange={setConteo} />
              </div>
              <div
                className={cn(
                  "rounded-lg border p-3 text-sm",
                  diferencia === 0
                    ? "border-green-200 bg-green-50 text-green-800 dark:border-green-500/30 dark:bg-green-500/10 dark:text-green-300"
                    : "border-yellow-200 bg-yellow-50 text-yellow-800 dark:border-yellow-500/30 dark:bg-yellow-500/10 dark:text-yellow-300",
                )}
              >
                <Fila label="Contado" valor={soles(contado)} fuerte />
                <Fila label="Esperado" valor={soles(esperado)} fuerte />
                <Fila
                  label={
                    diferencia === 0 ? "Caja cuadrada" : diferencia > 0 ? "Sobrante" : "Faltante"
                  }
                  valor={soles(Math.abs(diferencia))}
                  fuerte
                />
                {hayDiferencia && (
                  <p className="mt-2 text-xs">
                    {fueraDeTope
                      ? `La diferencia supera ${soles(acceso.config.diferenciaMaxCaja)}: escribe una observación y pide el PIN del supervisor.`
                      : "Hay diferencia: escribe una observación que explique el faltante o sobrante."}
                  </p>
                )}
              </div>
              <Campo label={hayDiferencia ? "Observación (obligatoria)" : "Observación (opcional)"}>
                <textarea
                  value={observacion}
                  onChange={(e) => setObservacion(e.target.value)}
                  maxLength={500}
                  rows={2}
                  data-testid="pos-cierre-observacion"
                  placeholder={
                    hayDiferencia
                      ? "Explica por qué falta o sobra dinero"
                      : "Si quieres, deja una nota del cierre"
                  }
                  className={cn(inputCls, "h-auto py-2")}
                />
              </Campo>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              data-testid="pos-confirmar-cierre"
              disabled={!r || cerrar.isPending || faltaObservacion}
              onClick={() => (fueraDeTope ? setPedirPin(true) : cerrar.mutate(undefined))}
            >
              {cerrar.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Lock className="h-4 w-4" />
              )}{" "}
              Confirmar cierre de caja
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <PinDialog
        open={pedirPin}
        detalle={`Cierre con diferencia de ${soles(Math.abs(diferencia))}.`}
        onClose={() => setPedirPin(false)}
        onOk={(pin) => cerrar.mutate(pin)}
      />
    </>
  );
}

const MOTIVOS = [
  "Fondo de sencillo (ingreso)",
  "Retiro parcial a bóveda",
  "Pago a proveedor",
  "Pago de delivery / courier",
  "Compra de insumos",
  "Otro",
];

export function MovimientoDialog({
  open,
  onClose,
  caja,
}: {
  open: boolean;
  onClose: () => void;
  caja: PosCaja;
}) {
  const qc = useQueryClient();
  const [tipo, setTipo] = useState<"INGRESO" | "EGRESO">("INGRESO");
  const [monto, setMonto] = useState("");
  const [motivo, setMotivo] = useState(MOTIVOS[0]);
  const [nota, setNota] = useState("");
  const lista = useQuery({
    queryKey: POS_KEYS.movimientos(caja.id),
    queryFn: () => posApi.movimientos(caja.id),
    enabled: open,
  });
  useEffect(() => {
    if (open) {
      setMonto("");
      setNota("");
    }
  }, [open]);
  const guardar = useMutation({
    mutationFn: () =>
      posApi.crearMovimiento(caja.id, {
        tipo,
        motivo,
        monto: r2(Number(monto)),
        ...(nota.trim() ? { nota: nota.trim() } : {}),
      }),
    onSuccess: (filas) => {
      toast.success("Movimiento registrado.");
      qc.setQueryData(POS_KEYS.movimientos(caja.id), filas);
      qc.invalidateQueries({ queryKey: POS_KEYS.resumenCaja(caja.id) });
      setMonto("");
      setNota("");
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo registrar el movimiento.")),
  });
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-montserrat">Movimiento de caja</DialogTitle>
          <DialogDescription>
            Registra dinero que entra o sale de la caja fuera de una venta (sencillo, pago a
            proveedor, retiro parcial).
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex gap-2">
            <Pastilla activa={tipo === "INGRESO"} onClick={() => setTipo("INGRESO")}>
              Ingreso de efectivo
            </Pastilla>
            <Pastilla activa={tipo === "EGRESO"} onClick={() => setTipo("EGRESO")}>
              Egreso / retiro
            </Pastilla>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo label="Monto (S/)">
              <input
                type="number"
                min={0}
                step={0.01}
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
                placeholder="0.00"
                className={inputCls}
              />
            </Campo>
            <Campo label="Motivo">
              <select
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                className={inputCls}
              >
                {MOTIVOS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </Campo>
          </div>
          <Campo label="Nota (opcional)">
            <input
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              maxLength={500}
              className={inputCls}
            />
          </Campo>
          <Button
            onClick={() => guardar.mutate()}
            disabled={!(Number(monto) > 0) || guardar.isPending}
            className="w-full"
          >
            {guardar.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}{" "}
            Registrar movimiento
          </Button>
          {!!lista.data?.length && (
            <div className="space-y-1 border-t pt-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Movimientos de esta caja
              </p>
              {lista.data.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate">
                    <Badge variant={m.tipo === "INGRESO" ? "success" : "warning"}>
                      {m.tipo === "INGRESO" ? "Ingreso" : "Egreso"}
                    </Badge>{" "}
                    {m.motivo}
                    <span className="text-xs text-muted-foreground">
                      {" "}
                      · {fechaHora(m.creadoEn)}
                    </span>
                  </span>
                  <span className="font-medium">{soles(m.monto)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function RetenidasDialog({
  open,
  onClose,
  pv,
  carrito,
}: {
  open: boolean;
  onClose: () => void;
  pv: PosPuntoVenta;
  carrito: Carrito;
}) {
  const qc = useQueryClient();
  const lista = useQuery({
    queryKey: POS_KEYS.suspendidas(pv.id),
    queryFn: () => posApi.suspendidas(pv.id),
    enabled: open,
  });
  const borrar = useMutation({
    mutationFn: (id: string) => posApi.borrarSuspendida(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: POS_KEYS.suspendidas(pv.id) }),
    onError: (e) => toast.error(errorTexto(e)),
  });
  const filas = useMemo(() => lista.data ?? [], [lista.data]);
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-montserrat">Ventas retenidas</DialogTitle>
          <DialogDescription>
            Carritos guardados en espera. Retómalos para seguir cobrándolos.
          </DialogDescription>
        </DialogHeader>
        {filas.length ? (
          <div className="space-y-2">
            {filas.map((s) => {
              const estado = s.carrito as unknown as CarritoEstado;
              const n = estado.lineas?.length ?? 0;
              return (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-lg border p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {s.etiqueta || "Venta retenida"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {n} producto(s) · {s.userName} · {fechaHora(s.creadaEn)}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button
                      size="sm"
                      disabled={carrito.e.lineas.length > 0}
                      title={
                        carrito.e.lineas.length > 0
                          ? "Vacía o suspende la venta actual primero"
                          : undefined
                      }
                      onClick={() => {
                        carrito.setE({ ...estado, pagos: [] });
                        borrar.mutate(s.id);
                        onClose();
                      }}
                    >
                      Retomar
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="outline"
                      aria-label="Eliminar venta retenida"
                      onClick={() => borrar.mutate(s.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <Vacio texto="No hay ventas retenidas." />
        )}
      </DialogContent>
    </Dialog>
  );
}

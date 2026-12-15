"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import {
  Banknote,
  Loader2,
  MonitorSmartphone,
  Receipt,
  RefreshCw,
  ShieldAlert,
  Store,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { errorTexto, Pastilla } from "@/features/equipo/EquipoUi";
import { exportToExcel } from "@/lib/excel";
import { cn } from "@/lib/utils";
import { type PosAcceso, type PosPlanId, type PosRango, posApi } from "@/services/posService";
import { RANGOS, type RangoTipo, rangoFechas, soles } from "./posCalc";

export const POS_KEYS = {
  acceso: (userId?: string, companyId?: string) => ["pos", "acceso", userId, companyId] as const,
  puntosVenta: ["pos", "puntos-venta"] as const,
  cajaActual: ["pos", "caja-actual"] as const,
  resumenCaja: (id?: string) => ["pos", "resumen-caja", id] as const,
  movimientos: (id?: string) => ["pos", "movimientos", id] as const,
  suspendidas: (pv?: string) => ["pos", "suspendidas", pv] as const,
  cajas: (r?: PosRango) => ["pos", "cajas", r] as const,
  ventas: (r?: PosRango) => ["pos", "ventas", r] as const,
  reporte: (r?: PosRango) => ["pos", "reporte", r] as const,
  cxc: (r?: PosRango) => ["pos", "cxc", r] as const,
  cajaChica: (r?: PosRango) => ["pos", "caja-chica", r] as const,
  auditoria: (r?: PosRango) => ["pos", "auditoria", r] as const,
  plan: ["pos", "plan"] as const,
  productoConfig: ["pos", "producto-config"] as const,
  surtidores: (pv?: string) => ["pos", "surtidores", pv] as const,
  mesas: (pv?: string) => ["pos", "mesas", pv] as const,
  comandas: (pv?: string) => ["pos", "comandas", pv] as const,
  recojos: (pv?: string) => ["pos", "recojos", pv] as const,
  promos: ["pos", "promos-puntos-venta"] as const,
};

/** Acceso al módulo: lo decide ms-ventas (GET /pos/acceso). Sin acceso responde 403 y el menú no lo muestra. */
export function usePosAcceso(enabled = true) {
  const { auth } = useAuth();
  return useQuery({
    queryKey: POS_KEYS.acceso(auth?.user.id, auth?.company?.id),
    queryFn: posApi.acceso,
    enabled: enabled && !!auth?.accessToken,
    retry: false,
    staleTime: 5 * 60_000,
  });
}

export const inputCls =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm focus:border-primary focus:outline-none disabled:opacity-50";

export function Campo({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: el control llega como hijo
    <label className={cn("block space-y-1 text-xs font-medium text-muted-foreground", className)}>
      <span>{label}</span>
      {children}
    </label>
  );
}

function AvisoCentro({
  titulo,
  texto,
  children,
}: {
  titulo: string;
  texto: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <Card className="max-w-md rounded-xl">
        <CardContent className="space-y-3 p-6 text-center">
          <ShieldAlert className="mx-auto h-8 w-8 text-primary" />
          <h2 className="font-montserrat text-lg font-bold text-foreground">{titulo}</h2>
          <p className="text-sm text-muted-foreground">{texto}</p>
          {children}
        </CardContent>
      </Card>
    </div>
  );
}

const BENEFICIOS = [
  {
    icono: MonitorSmartphone,
    titulo: "Venta de mostrador (POS)",
    texto: "Cobro rápido con lector de código de barras y ticket al instante.",
  },
  {
    icono: Banknote,
    titulo: "Cajas con arqueo",
    texto: "Apertura y cierre por denominación, movimientos de efectivo y cuadre por sede.",
  },
  {
    icono: Store,
    titulo: "Multi-sucursal",
    texto:
      "Cada tienda es un Punto de Venta con su caja, sus vendedores y sus reportes, ligado al mismo inventario.",
  },
  {
    icono: Receipt,
    titulo: "Comprobante",
    texto:
      "Boleta, Factura y Nota de Venta con IGV y serie por local. Notas de crédito y ventas al crédito.",
  },
  {
    icono: RefreshCw,
    titulo: "Todo cuadra con tu Powip",
    texto: "Una venta en tienda descuenta el mismo inventario y aparece en «Todas las Ventas».",
  },
];

/** Pantalla «Activar add-on» del mockup. Solo el administrador puede activarlo. */
function Activacion({ acceso }: { acceso: PosAcceso }) {
  const qc = useQueryClient();
  const [plan, setPlan] = useState<PosPlanId>("ARRANQUE");
  const activar = useMutation({
    mutationFn: () => posApi.activar(plan),
    onSuccess: () => {
      toast.success("Punto de Venta activado.");
      qc.invalidateQueries({ queryKey: ["pos"] });
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo activar el Punto de Venta.")),
  });
  return (
    <div className="mx-auto w-full max-w-3xl p-4 md:p-6">
      <Card className="rounded-xl">
        <CardContent className="space-y-4 p-6">
          <span className="inline-block rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
            ADD-ON
          </span>
          <h1 className="font-montserrat text-2xl font-bold text-foreground">
            Punto de Venta para Powip
          </h1>
          <p className="text-sm text-muted-foreground">
            Vende también en tu tienda física, sin salir de Powip. Ideal para negocios que venden
            por redes sociales y además tienen uno o varios locales.
          </p>
          <ul className="space-y-3">
            {BENEFICIOS.map((b) => (
              <li key={b.titulo} className="flex gap-3">
                <b.icono className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                <div>
                  <p className="text-sm font-semibold text-foreground">{b.titulo}</p>
                  <p className="text-sm text-muted-foreground">{b.texto}</p>
                </div>
              </li>
            ))}
          </ul>
          <div className="rounded-lg border bg-muted/40 p-4">
            <p className="font-montserrat text-2xl font-bold text-primary">
              {soles(acceso.precioAddon)}
            </p>
            <p className="text-xs text-muted-foreground">
              por punto de venta / mes · precio referencial, además de tu plan Powip base
            </p>
          </div>
          {acceso.esAdmin ? (
            <>
              <div className="grid gap-2 sm:grid-cols-3">
                {(Object.keys(acceso.planes) as PosPlanId[]).map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPlan(id)}
                    className={cn(
                      "rounded-lg border p-3 text-left transition-colors",
                      plan === id ? "border-primary bg-primary/5" : "hover:bg-muted/50",
                    )}
                  >
                    <p className="text-sm font-semibold text-foreground">
                      {acceso.planes[id].nombre}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {acceso.planes[id].precio
                        ? `${soles(acceso.planes[id].precio)} / mes`
                        : "Gratis"}{" "}
                      · {acceso.planes[id].tope} comprobantes
                    </p>
                  </button>
                ))}
              </div>
              <Button onClick={() => activar.mutate()} disabled={activar.isPending}>
                {activar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Activar add-on
                Punto de Venta
              </Button>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Pide a la persona administradora de tu cuenta que active el Punto de Venta.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

interface FrameProps {
  titulo: string;
  descripcion?: string;
  /** Pantallas del administrador (Reportes, Dashboard, Puntos de Venta, Caja Chica, Auditoría, Mi Plan). */
  soloAdmin?: boolean;
  acciones?: ReactNode;
  /** Vender usa todo el ancho. */
  ancho?: boolean;
  children: ReactNode | ((acceso: PosAcceso) => ReactNode);
}

/** Marco común: valida el acceso con ms-ventas, muestra la activación si el add-on está apagado y las acciones. */
export function PosFrame({
  titulo,
  descripcion,
  soloAdmin,
  acciones,
  ancho,
  children,
}: FrameProps) {
  const acceso = usePosAcceso();
  if (acceso.isLoading)
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Cargando módulo…
      </div>
    );
  if (acceso.isError || !acceso.data) {
    const sinAcceso = isAxiosError(acceso.error) && acceso.error.response?.status === 403;
    return (
      <AvisoCentro
        titulo={sinAcceso ? "Módulo no habilitado" : "No se pudo abrir el Punto de Venta"}
        texto={
          sinAcceso
            ? "El Punto de Venta todavía no está disponible para tu cuenta."
            : "Revisa tu conexión y vuelve a intentar."
        }
      />
    );
  }
  if (!acceso.data.config.addonActive) return <Activacion acceso={acceso.data} />;
  if (soloAdmin && !acceso.data.esAdmin)
    return (
      <AvisoCentro
        titulo="Solo para administradores"
        texto="Esta pantalla la ve la persona administradora de la cuenta."
      />
    );
  return (
    <div className={cn("mx-auto w-full space-y-4 p-4 md:p-6", !ancho && "max-w-[1400px]")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-montserrat text-xl font-bold text-foreground md:text-2xl">
            {titulo}
          </h1>
          {descripcion && <p className="mt-0.5 text-sm text-muted-foreground">{descripcion}</p>}
        </div>
        {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
      </div>
      {typeof children === "function" ? children(acceso.data) : children}
    </div>
  );
}

/** Filtro de fechas de los reportes: Hoy, Ayer, 7 días, Mes o rango a mano. */
export function useRango(inicial: RangoTipo = "hoy") {
  const [tipo, setTipo] = useState<RangoTipo>(inicial);
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const rango = useMemo(() => rangoFechas(tipo, desde, hasta), [tipo, desde, hasta]);
  return { tipo, setTipo, desde, setDesde, hasta, setHasta, rango };
}

export function FiltroRango({ f }: { f: ReturnType<typeof useRango> }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {RANGOS.map((r) => (
        <Pastilla key={r.id} activa={f.tipo === r.id} onClick={() => f.setTipo(r.id)}>
          {r.label}
        </Pastilla>
      ))}
      {f.tipo === "custom" && (
        <>
          <input
            type="date"
            aria-label="Desde"
            value={f.desde}
            onChange={(e) => f.setDesde(e.target.value)}
            className={cn(inputCls, "w-auto")}
          />
          <input
            type="date"
            aria-label="Hasta"
            value={f.hasta}
            onChange={(e) => f.setHasta(e.target.value)}
            className={cn(inputCls, "w-auto")}
          />
        </>
      )}
    </div>
  );
}

interface PinProps {
  open: boolean;
  titulo?: string;
  detalle?: string;
  onClose: () => void;
  /** Recibe el PIN ya validado; quien llama lo manda al servidor con la acción. */
  onOk: (pin: string, supervisor: string) => void;
}

/** «Autorización de supervisor» del mockup: valida el PIN con el servidor antes de seguir. */
export function PinDialog({
  open,
  titulo = "Autorización de supervisor",
  detalle,
  onClose,
  onOk,
}: PinProps) {
  const [pin, setPin] = useState("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: se limpia cada vez que se abre
  useEffect(() => setPin(""), [open]);
  const validar = useMutation({
    mutationFn: () => posApi.validarPin(pin),
    onSuccess: (r) => onOk(pin, r.supervisor),
    onError: (e) => toast.error(errorTexto(e, "PIN incorrecto.")),
  });
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-montserrat">{titulo}</DialogTitle>
          <DialogDescription>
            {detalle ?? "Esta acción necesita el PIN de un supervisor."}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (pin.length >= 4) validar.mutate();
          }}
          className="space-y-4"
        >
          <input
            autoFocus
            type="password"
            inputMode="numeric"
            autoComplete="off"
            aria-label="PIN de supervisor"
            placeholder="PIN"
            maxLength={8}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            className={cn(inputCls, "h-12 text-center text-xl tracking-[0.5em]")}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pin.length < 4 || validar.isPending}>
              {validar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Autorizar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Excel con las filas tal como se ven en pantalla. */
export function exportarExcel(filas: Array<Record<string, unknown>>, nombre: string) {
  if (!filas.length) return toast.info("No hay filas para exportar.");
  exportToExcel(filas, nombre);
}

export function exportarCsv(filas: Array<Record<string, unknown>>, nombre: string) {
  if (!filas.length) return toast.info("No hay filas para exportar.");
  const columnas = Object.keys(filas[0]);
  const celda = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [
    columnas.map(celda).join(","),
    ...filas.map((f) => columnas.map((c) => celda(f[c])).join(",")),
  ].join("\n");
  const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${nombre}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export const RUBROS = [
  { id: "GENERAL", label: "Tienda / general" },
  { id: "GRIFO", label: "Grifo (combustible)" },
  { id: "FARMACIA", label: "Farmacia / botica" },
  { id: "MINIMARKET", label: "Minimarket / bodega" },
  { id: "RESTAURANTE", label: "Restaurante" },
] as const;
export const rubroLabel = (id: string) => RUBROS.find((r) => r.id === id)?.label ?? id;

export interface Columna<T> {
  titulo: string;
  celda: (fila: T) => ReactNode;
  derecha?: boolean;
}

/** Tabla simple del módulo: mismas clases que las tablas de Equipo. */
export function Tabla<T>({
  columnas,
  filas,
  clave,
  vacio = "Sin registros en este rango.",
  onFila,
  minimo = 640,
}: {
  columnas: Array<Columna<T>>;
  filas: T[];
  clave: (fila: T) => string;
  vacio?: string;
  onFila?: (fila: T) => void;
  minimo?: number;
}) {
  if (!filas.length)
    return <p className="py-6 text-center text-sm text-muted-foreground">{vacio}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" style={{ minWidth: minimo }}>
        <thead>
          <tr className="border-b text-left text-[11px] uppercase tracking-wide text-muted-foreground">
            {columnas.map((c) => (
              <th
                key={c.titulo}
                className={cn("px-2 py-2 font-semibold", c.derecha && "text-right")}
              >
                {c.titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr
              key={clave(f)}
              onClick={onFila ? () => onFila(f) : undefined}
              className={cn("border-b last:border-0", onFila && "cursor-pointer hover:bg-muted/50")}
            >
              {columnas.map((c) => (
                <td
                  key={c.titulo}
                  className={cn(
                    "px-2 py-2.5 text-foreground [&>b]:whitespace-nowrap",
                    c.derecha && "whitespace-nowrap text-right",
                  )}
                >
                  {c.celda(f)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

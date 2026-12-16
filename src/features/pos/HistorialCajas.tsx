"use client";

import { useQuery } from "@tanstack/react-query";
import { Download, Lock } from "lucide-react";
import { useState } from "react";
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
import { Kpi, Seccion } from "@/features/equipo/EquipoUi";
import { type PosCaja, posApi } from "@/services/posService";
import {
  exportarCsv,
  exportarExcel,
  FiltroRango,
  POS_KEYS,
  Tabla,
  usePosAcceso,
  useRango,
} from "./PosUi";
import { fechaHora, metodoLabel, soles } from "./posCalc";
import { CerrarCajaDialog } from "./vender/CajaModales";

const sesion = (c: PosCaja) => c.id.slice(0, 8).toUpperCase();
const monto = (n: number | null | undefined) => (n === null || n === undefined ? "—" : soles(n));

function ResumenCajaDialog({ caja, onClose }: { caja: PosCaja | null; onClose: () => void }) {
  const resumen = useQuery({
    queryKey: POS_KEYS.resumenCaja(caja?.id),
    queryFn: () => posApi.resumenCaja((caja as PosCaja).id),
    enabled: !!caja,
  });
  const r = resumen.data;
  const acceso = usePosAcceso(!!caja);
  const puntos = useQuery({
    queryKey: POS_KEYS.puntosVenta,
    queryFn: posApi.puntosVenta,
    enabled: !!caja,
  });
  const [cerrando, setCerrando] = useState(false);
  const abierta = caja?.estado === "ABIERTA";
  const pv = puntos.data?.find((p) => p.id === caja?.puntoVentaId) ?? null;
  return (
    <>
      <Dialog open={!!caja && !cerrando} onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-montserrat">
              Arqueo de la sesión {caja ? sesion(caja) : ""}
            </DialogTitle>
            <DialogDescription>
              {caja?.puntoVentaNombre} · {caja?.cajeroNombre} ·{" "}
              {caja ? fechaHora(caja.abiertaEn) : ""}
              {caja?.cerradaEn ? ` a ${fechaHora(caja.cerradaEn)}` : " · abierta"}
            </DialogDescription>
          </DialogHeader>
          {!r ? (
            <p className="py-4 text-sm text-muted-foreground">
              {resumen.isError ? "No se pudo cargar el arqueo." : "Cargando…"}
            </p>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Kpi
                  label="Ventas"
                  valor={String(r.ventas)}
                  detalle={r.anuladas ? `${r.anuladas} anulada(s)` : undefined}
                />
                <Kpi label="Total vendido" valor={soles(r.totalVentas)} tono="brand" />
                <Kpi label="Efectivo esperado" valor={soles(r.efectivoEsperado)} />
                <Kpi
                  label="Diferencia"
                  valor={monto(r.caja.diferencia)}
                  tono={
                    r.caja.diferencia === null
                      ? "default"
                      : Math.abs(r.caja.diferencia) < 0.01
                        ? "ok"
                        : "bad"
                  }
                  detalle={
                    r.caja.efectivoContado === null
                      ? undefined
                      : `Contado ${soles(r.caja.efectivoContado)}`
                  }
                />
              </div>
              <Tabla
                minimo={320}
                filas={r.porMetodo}
                clave={(m) => m.metodo}
                vacio="Sin ventas en esta sesión."
                columnas={[
                  { titulo: "Método", celda: (m) => metodoLabel(m.metodo) },
                  { titulo: "Operaciones", celda: (m) => m.n, derecha: true },
                  { titulo: "Monto", celda: (m) => soles(m.monto), derecha: true },
                ]}
              />
              <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
                {(
                  [
                    ["Monto inicial", r.caja.montoInicial],
                    ["Ventas en efectivo", r.efectivoVentas],
                    ["Ingresos de caja", r.ingresos],
                    ["Egresos de caja", r.egresos],
                    ["Reembolsos", r.reembolsos],
                    ["Abonos en efectivo", r.abonosEfectivo],
                    ["Ventas al crédito", r.ventasCredito],
                    ["Descuentos", r.descuentos],
                    ["Propinas", r.propinas],
                  ] as const
                ).map(([label, valor]) => (
                  <div key={label} className="flex justify-between gap-2 border-b py-1">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="font-medium text-foreground">{soles(valor)}</dd>
                  </div>
                ))}
              </dl>
              {r.lecturas.length > 0 && (
                <Tabla
                  minimo={320}
                  filas={r.lecturas}
                  clave={(l) => `${l.surtidorId}-${l.variantId}`}
                  columnas={[
                    { titulo: "Surtidor", celda: (l) => `${l.surtidor ?? ""} ${l.grado ?? ""}` },
                    {
                      titulo: "Lectura inicial",
                      celda: (l) => l.lecturaInicial ?? "—",
                      derecha: true,
                    },
                    { titulo: "Lectura final", celda: (l) => l.lecturaFinal ?? "—", derecha: true },
                    {
                      titulo: "Despachado (gal)",
                      celda: (l) => l.despachado ?? "—",
                      derecha: true,
                    },
                  ]}
                />
              )}
              {r.caja.observacion && (
                <p className="text-sm text-foreground">
                  <b>Observación:</b> {r.caja.observacion}
                  {r.caja.autorizadoPor ? ` · autorizó ${r.caja.autorizadoPor}` : ""}
                </p>
              )}
            </div>
          )}
          {abierta && (
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                Cerrar
              </Button>
              <Button
                data-testid="pos-arqueo-confirmar"
                disabled={!r || !acceso.data}
                onClick={() => setCerrando(true)}
              >
                <Lock className="h-4 w-4" /> Confirmar arqueo y cerrar caja
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
      {caja && abierta && acceso.data && (
        <CerrarCajaDialog
          open={cerrando}
          onClose={() => {
            setCerrando(false);
            onClose();
          }}
          caja={caja}
          pv={pv}
          acceso={acceso.data}
        />
      )}
    </>
  );
}

/** Cierres de caja con su arqueo. Lo usan «Vender» (caja cerrada) y «Cajas y arqueo». */
export function HistorialCajas() {
  const f = useRango("7d");
  const cajas = useQuery({
    queryKey: POS_KEYS.cajas(f.rango),
    queryFn: () => posApi.cajas(f.rango),
  });
  const [detalle, setDetalle] = useState<PosCaja | null>(null);
  const filas = cajas.data ?? [];
  const paraExportar = () =>
    filas.map((c) => ({
      Sesión: sesion(c),
      "Punto de venta": c.puntoVentaNombre ?? "",
      Cajero: c.cajeroNombre,
      Apertura: fechaHora(c.abiertaEn),
      Cierre: c.cerradaEn ? fechaHora(c.cerradaEn) : "Abierta",
      Ventas: c.ventas ?? 0,
      "Total vendido": c.totalVentas ?? 0,
      "Monto inicial": c.montoInicial,
      "Efectivo esperado": c.efectivoEsperado ?? "",
      Contado: c.efectivoContado ?? "",
      Diferencia: c.diferencia ?? "",
    }));
  return (
    <Seccion
      titulo="Historial de cajas (cierres)"
      extra={
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => exportarExcel(paraExportar(), "cajas-pos")}
          >
            <Download className="h-4 w-4" /> Excel
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => exportarCsv(paraExportar(), "cajas-pos")}
          >
            <Download className="h-4 w-4" /> CSV
          </Button>
        </div>
      }
    >
      <FiltroRango f={f} />
      <div className="mt-3">
        {cajas.isLoading ? (
          <p className="py-4 text-sm text-muted-foreground">Cargando…</p>
        ) : (
          <Tabla
            minimo={960}
            filas={filas}
            clave={(c) => c.id}
            onFila={setDetalle}
            vacio="Sin cajas en este rango."
            columnas={[
              { titulo: "Sesión", celda: (c) => <b>{sesion(c)}</b> },
              { titulo: "Punto de venta", celda: (c) => c.puntoVentaNombre ?? "—" },
              { titulo: "Cajero", celda: (c) => c.cajeroNombre },
              { titulo: "Apertura", celda: (c) => fechaHora(c.abiertaEn) },
              {
                titulo: "Cierre",
                celda: (c) =>
                  c.cerradaEn ? fechaHora(c.cerradaEn) : <Badge variant="success">Abierta</Badge>,
              },
              {
                titulo: "Ventas",
                celda: (c) => `${c.ventas ?? 0} · ${soles(c.totalVentas ?? 0)}`,
                derecha: true,
              },
              { titulo: "Monto inicial", celda: (c) => soles(c.montoInicial), derecha: true },
              {
                titulo: "Efectivo esperado",
                celda: (c) => monto(c.efectivoEsperado),
                derecha: true,
              },
              { titulo: "Contado", celda: (c) => monto(c.efectivoContado), derecha: true },
              {
                titulo: "Diferencia",
                derecha: true,
                celda: (c) =>
                  c.diferencia === null ? (
                    "—"
                  ) : (
                    <Badge variant={Math.abs(c.diferencia) < 0.01 ? "success" : "error"}>
                      {soles(c.diferencia)}
                    </Badge>
                  ),
              },
            ]}
          />
        )}
      </div>
      <ResumenCajaDialog caja={detalle} onClose={() => setDetalle(null)} />
    </Seccion>
  );
}

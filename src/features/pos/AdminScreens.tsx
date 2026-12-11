"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
import { Barra, errorTexto, Kpi, Pastilla, Seccion } from "@/features/equipo/EquipoUi";
import { cn } from "@/lib/utils";
import { type PosCxc, type PosMetodo, type PosPlanId, posApi } from "@/services/posService";
import {
  Campo,
  exportarCsv,
  exportarExcel,
  FiltroRango,
  inputCls,
  POS_KEYS,
  PosFrame,
  Tabla,
  useRango,
} from "./PosUi";
import { fechaHora, METODOS, metodoLabel, r2, soles, soloFecha } from "./posCalc";
import { FiltroPuntoVenta } from "./ReportesScreen";

function Descargas({
  filas,
  nombre,
}: {
  filas: () => Array<Record<string, unknown>>;
  nombre: string;
}) {
  return (
    <div className="flex gap-2">
      <Button size="sm" variant="outline" onClick={() => exportarExcel(filas(), nombre)}>
        <Download className="h-4 w-4" /> Excel
      </Button>
      <Button size="sm" variant="outline" onClick={() => exportarCsv(filas(), nombre)}>
        <Download className="h-4 w-4" /> CSV
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------- Caja Chica

const FILAS_CAJA = [
  { id: "FACTURA", label: "Facturas" },
  { id: "BOLETA", label: "Boletas" },
  { id: "NOTA_VENTA", label: "Notas de Venta" },
] as const;

function CajaChica() {
  const f = useRango("hoy");
  const [pv, setPv] = useState("");
  const rango = useMemo(() => ({ ...f.rango, ...(pv ? { puntoVentaId: pv } : {}) }), [f.rango, pv]);
  const ventas = useQuery({
    queryKey: POS_KEYS.ventas(rango),
    queryFn: () => posApi.ventas(rango),
  });
  const movimientos = useQuery({
    queryKey: POS_KEYS.cajaChica(rango),
    queryFn: () => posApi.cajaChica(rango),
  });

  const cuadro = useMemo(() => {
    const b: Record<string, { efectivo: number; digital: number }> = {
      FACTURA: { efectivo: 0, digital: 0 },
      BOLETA: { efectivo: 0, digital: 0 },
      NOTA_VENTA: { efectivo: 0, digital: 0 },
    };
    let credito = 0;
    for (const v of ventas.data ?? []) {
      if (v.estado === "ANULADA") continue;
      let pagado = 0;
      for (const p of v.pagos) {
        const monto = p.aplicado ?? p.monto;
        pagado += monto;
        if (p.metodo === "VALE") continue;
        b[v.comprobanteTipo][p.metodo === "EFECTIVO" ? "efectivo" : "digital"] += monto;
      }
      if (v.esCredito) credito += Math.max(0, v.total - pagado);
    }
    const efectivo = r2(FILAS_CAJA.reduce((s, x) => s + b[x.id].efectivo, 0));
    const digital = r2(FILAS_CAJA.reduce((s, x) => s + b[x.id].digital, 0));
    return { b, credito: r2(credito), efectivo, digital };
  }, [ventas.data]);

  const movs = movimientos.data ?? [];
  const suma = (tipo: string) =>
    r2(movs.filter((m) => m.tipo === tipo).reduce((s, m) => s + m.monto, 0));
  const filasCuadro = () => [
    ...FILAS_CAJA.map((x) => ({
      Comprobantes: x.label,
      "Cash / Efectivo": r2(cuadro.b[x.id].efectivo),
      "Tarjeta / Transf / Yape / Plin": r2(cuadro.b[x.id].digital),
    })),
    {
      Comprobantes: "Cuentas x Cobrar",
      "Cash / Efectivo": "",
      "Tarjeta / Transf / Yape / Plin": cuadro.credito,
    },
    {
      Comprobantes: "SubTotales",
      "Cash / Efectivo": cuadro.efectivo,
      "Tarjeta / Transf / Yape / Plin": r2(cuadro.digital + cuadro.credito),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <FiltroRango f={f} />
        <FiltroPuntoVenta valor={pv} onValor={setPv} />
      </div>
      <Seccion
        titulo="Ventas por comprobante y método"
        extra={<Descargas filas={filasCuadro} nombre="caja-chica-pos" />}
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="border-b text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="py-2 pr-3">Comprobantes</th>
                <th className="py-2 pr-3 text-right">Cash / Efectivo</th>
                <th className="py-2 text-right">Tarjeta / Transf / Yape / Plin</th>
              </tr>
            </thead>
            <tbody>
              {FILAS_CAJA.map((x) => (
                <tr key={x.id} className="border-b">
                  <td className="py-2 pr-3 text-foreground">{x.label}</td>
                  <td className="py-2 pr-3 text-right">{soles(cuadro.b[x.id].efectivo)}</td>
                  <td className="py-2 text-right">{soles(cuadro.b[x.id].digital)}</td>
                </tr>
              ))}
              <tr className="border-b">
                <td className="py-2 pr-3 text-foreground">Cuentas x Cobrar</td>
                <td className="py-2 pr-3 text-right">—</td>
                <td className="py-2 text-right">{soles(cuadro.credito)}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr className="bg-muted/50 font-bold text-foreground">
                <td className="py-2 pr-3">SubTotales</td>
                <td className="py-2 pr-3 text-right">{soles(cuadro.efectivo)}</td>
                <td className="py-2 text-right">{soles(cuadro.digital + cuadro.credito)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="mt-3 flex flex-wrap justify-end gap-6 text-sm font-bold text-foreground">
          <span>
            Ingresos Caja:{" "}
            <span className="text-green-700 dark:text-green-300">{soles(suma("INGRESO"))}</span>
          </span>
          <span>
            Egresos Caja:{" "}
            <span className="text-red-700 dark:text-red-300">
              {soles(r2(suma("EGRESO") + suma("REEMBOLSO")))}
            </span>
          </span>
        </div>
      </Seccion>
      <Seccion
        titulo="Movimientos de caja"
        extra={
          <Descargas
            nombre="movimientos-caja-pos"
            filas={() =>
              movs.map((m) => ({
                Fecha: fechaHora(m.creadoEn),
                "Punto de venta": m.puntoVentaNombre ?? "",
                Cajero: m.cajeroNombre ?? m.userName,
                Tipo: m.tipo,
                Motivo: m.motivo,
                Monto: m.monto,
                Nota: m.nota ?? "",
              }))
            }
          />
        }
      >
        <Tabla
          filas={movs}
          clave={(m) => m.id}
          vacio="Sin movimientos de caja en este rango."
          columnas={[
            { titulo: "Fecha", celda: (m) => fechaHora(m.creadoEn) },
            { titulo: "Punto de venta", celda: (m) => m.puntoVentaNombre ?? "—" },
            { titulo: "Cajero", celda: (m) => m.cajeroNombre ?? m.userName },
            {
              titulo: "Tipo",
              celda: (m) => (
                <Badge variant={m.tipo === "INGRESO" ? "success" : "error"}>
                  {m.tipo === "INGRESO" ? "Ingreso" : m.tipo === "EGRESO" ? "Egreso" : "Reembolso"}
                </Badge>
              ),
            },
            { titulo: "Motivo", celda: (m) => `${m.motivo}${m.nota ? ` · ${m.nota}` : ""}` },
            { titulo: "Monto", celda: (m) => soles(m.monto), derecha: true },
          ]}
        />
      </Seccion>
    </div>
  );
}

export function CajaChicaScreen() {
  return (
    <PosFrame
      titulo="Caja Chica"
      descripcion="Cuadre por comprobante y método, y movimientos de efectivo de las cajas."
      soloAdmin
    >
      <CajaChica />
    </PosFrame>
  );
}

// ---------------------------------------------------------------- Auditoría

function Auditoria() {
  const f = useRango("7d");
  const [texto, setTexto] = useState("");
  const [q, setQ] = useState("");
  const rango = useMemo(() => ({ ...f.rango, ...(q ? { q } : {}) }), [f.rango, q]);
  const auditoria = useQuery({
    queryKey: POS_KEYS.auditoria(rango),
    queryFn: () => posApi.auditoria(rango),
  });
  const filas = auditoria.data ?? [];
  return (
    <Seccion
      titulo="Registro de auditoría"
      extra={
        <Descargas
          nombre="auditoria-pos"
          filas={() =>
            filas.map((a) => ({
              "Fecha / hora": fechaHora(a.creadoEn),
              Acción: a.detalle,
              Usuario: a.userName,
              "Autorizado por": a.autorizadoPor ?? "—",
              "Punto de venta": a.puntoVentaNombre ?? "",
            }))
          }
        />
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <FiltroRango f={f} />
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setQ(texto.trim());
          }}
        >
          <input
            aria-label="Buscar en auditoría"
            placeholder="Buscar acción o usuario"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            className={cn(inputCls, "w-56")}
          />
          <Button size="sm" type="submit" variant="outline">
            Buscar
          </Button>
        </form>
      </div>
      {auditoria.isLoading ? (
        <p className="py-4 text-sm text-muted-foreground">Cargando…</p>
      ) : (
        <Tabla
          minimo={760}
          filas={filas}
          clave={(a) => a.id}
          vacio="Sin registros de auditoría todavía"
          columnas={[
            { titulo: "Fecha / hora", celda: (a) => fechaHora(a.creadoEn) },
            {
              titulo: "Acción",
              celda: (a) => <span data-testid="pos-auditoria-fila">{a.detalle}</span>,
            },
            { titulo: "Usuario", celda: (a) => a.userName },
            { titulo: "Autorizado por", celda: (a) => a.autorizadoPor ?? "—" },
            { titulo: "Punto de venta", celda: (a) => a.puntoVentaNombre ?? "—" },
          ]}
        />
      )}
    </Seccion>
  );
}

export function AuditoriaScreen() {
  return (
    <PosFrame
      titulo="Auditoría"
      descripcion="Descuentos, anulaciones, devoluciones, movimientos de caja y todo lo que pidió PIN de supervisor."
      soloAdmin
    >
      <Auditoria />
    </PosFrame>
  );
}

// ---------------------------------------------------------------- Mi Plan

const PLAN_INFO: Record<PosPlanId, { tag: string; features: string[]; destacado?: boolean }> = {
  ARRANQUE: {
    tag: "Para probar sin tarjeta",
    features: [
      "1 caja / 1 usuario",
      "Comprobantes SUNAT (boleta/factura)",
      "Sin permanencia, cancela cuando quieras",
    ],
  },
  NEGOCIO: {
    tag: "El más elegido",
    destacado: true,
    features: [
      "2 cajas / usuarios",
      "Alertas de stock y vencimientos",
      "Reportes básicos de venta",
    ],
  },
  NEGOCIO_PLUS: {
    tag: "Para negocios en crecimiento",
    features: ["Cajas ilimitadas", "Multi-almacén y traspasos", "Cuentas por pagar a proveedores"],
  },
};

function MiPlan() {
  const qc = useQueryClient();
  const plan = useQuery({ queryKey: POS_KEYS.plan, queryFn: posApi.plan });
  const cambiar = useMutation({
    mutationFn: (id: PosPlanId) => posApi.guardarConfig({ plan: id }),
    onSuccess: () => {
      toast.success("Plan actualizado.");
      qc.invalidateQueries({ queryKey: ["pos"] });
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo cambiar el plan.")),
  });
  const p = plan.data;
  if (!p)
    return (
      <p className="text-sm text-muted-foreground">
        {plan.isError ? "No se pudo cargar el plan." : "Cargando…"}
      </p>
    );
  const u = p.uso;
  const pct = Math.min(100, Math.round((u.usados / Math.max(1, u.tope)) * 100));
  const costoUnitario = u.excedente > 0 ? u.costoExcedente / u.excedente : null;
  return (
    <div className="space-y-4">
      <p
        data-testid="pos-plan-actual"
        className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm text-foreground"
      >
        Estás en el plan <b>{u.nombre}</b> ({u.precio ? `${soles(u.precio)}/mes` : "gratis"}, hasta{" "}
        {u.tope} comprobantes/mes). Puedes cambiar de plan cuando quieras, sin perder historial ni
        configuración.
      </p>
      <Seccion titulo="Uso de este mes">
        <div className="mb-2 flex justify-between text-sm">
          <span className="text-foreground">
            {u.usados} de {u.tope} comprobantes usados
          </span>
          <span className="text-muted-foreground">{pct}%</span>
        </div>
        <Barra pct={pct} estado={pct >= 90 ? "en_riesgo" : undefined} />
        {pct >= 80 && (
          <p className="mt-2 text-xs text-red-700 dark:text-red-300">
            {u.excedente > 0 ? "Superaste el tope de tu plan." : "Estás cerca del tope de tu plan."}{" "}
            El excedente se cobra por comprobante — o puedes subir de plan.
          </p>
        )}
        {u.excedente > 0 && (
          <p className="mt-2 text-sm text-foreground">
            Excedente: {u.excedente} comprobante(s) · {soles(u.costoExcedente)}
          </p>
        )}
      </Seccion>
      <Seccion titulo="Planes disponibles">
        <p className="-mt-1 mb-3 text-sm text-muted-foreground">
          Tarifa fija por rango de comprobantes al mes — sin metering, sin sorpresas. Precio
          redondo, sin permanencia, cancela cuando quieras.
        </p>
        <div className="grid gap-4 md:grid-cols-3">
          {(Object.keys(p.planes) as PosPlanId[]).map((id) => {
            const actual = id === u.plan;
            const info = PLAN_INFO[id];
            return (
              <Card
                key={id}
                className={cn("rounded-xl border-2", actual ? "border-primary" : "border-border")}
              >
                <CardContent className="space-y-2 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-montserrat font-bold text-foreground">
                      {p.planes[id].nombre}
                    </h3>
                    {actual ? (
                      <Badge>Tu plan actual</Badge>
                    ) : info.destacado ? (
                      <Badge variant="info">Más elegido</Badge>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">{info.tag}</p>
                  <p className="font-montserrat text-2xl font-bold text-foreground">
                    {soles(p.planes[id].precio)}
                    <span className="text-sm font-semibold text-muted-foreground">/mes</span>
                  </p>
                  <p className="text-sm text-foreground">
                    hasta <b>{p.planes[id].tope}</b> comprobantes/mes
                  </p>
                  <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
                    {info.features.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                  <Button
                    className="w-full"
                    variant={actual ? "outline" : "default"}
                    disabled={actual || cambiar.isPending}
                    onClick={() => cambiar.mutate(id)}
                  >
                    {actual ? "Plan actual" : "Cambiar a este plan"}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
        <p data-testid="pos-plan-addon" className="mt-3 text-xs text-muted-foreground">
          Add-on Punto de Venta: {soles(p.precioAddon)} por punto de venta / mes (precio
          referencial). Se factura por cada punto de venta activo, además de tu plan Powip base.
          Tienes {p.puntosVentaActivos}{" "}
          {p.puntosVentaActivos === 1 ? "punto de venta activo" : "puntos de venta activos"}:{" "}
          {soles(p.cobroAddon)} al mes.
          {costoUnitario !== null &&
            ` Excedente fuera de tope: ${soles(costoUnitario)} por comprobante extra.`}
        </p>
      </Seccion>
    </div>
  );
}

export function MiPlanScreen() {
  return (
    <PosFrame
      titulo="Mi Plan"
      descripcion="Plan del Punto de Venta y comprobantes usados este mes."
      soloAdmin
    >
      <MiPlan />
    </PosFrame>
  );
}

// ---------------------------------------------------------------- Cuentas por cobrar

const METODOS_ABONO = METODOS.filter((m) => m.id !== "VALE") as Array<{
  id: Exclude<PosMetodo, "VALE">;
  label: string;
}>;

function AbonoDialog({ cuenta, onClose }: { cuenta: PosCxc | null; onClose: () => void }) {
  const qc = useQueryClient();
  const caja = useQuery({
    queryKey: POS_KEYS.cajaActual,
    queryFn: posApi.cajaActual,
    enabled: !!cuenta,
  });
  const [metodo, setMetodo] = useState<Exclude<PosMetodo, "VALE">>("EFECTIVO");
  const [monto, setMonto] = useState("");
  const [error, setError] = useState("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: se reinicia con cada cuenta
  useEffect(() => {
    setMonto(cuenta ? String(cuenta.saldo) : "");
    setMetodo("EFECTIVO");
    setError("");
  }, [cuenta?.id]);
  const abonar = useMutation({
    mutationFn: () =>
      posApi.abonar((cuenta as PosCxc).id, {
        monto: Number(monto),
        metodo,
        cajaId: caja.data?.caja?.id,
      }),
    onSuccess: () => {
      toast.success("Abono registrado.");
      qc.invalidateQueries({ queryKey: ["pos"] });
      onClose();
    },
    onError: (e) => setError(errorTexto(e, "No se pudo registrar el abono.")),
  });
  const confirmar = () => {
    const n = Number(monto);
    if (!cuenta || !(n > 0) || n > cuenta.saldo + 0.001)
      return setError("El abono debe ser mayor a 0 y no mayor al saldo.");
    if (metodo === "EFECTIVO" && !caja.data?.caja)
      return setError("Para recibir efectivo abre primero tu caja en «Vender».");
    setError("");
    abonar.mutate();
  };
  return (
    <Dialog open={!!cuenta} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-montserrat">Registrar abono</DialogTitle>
          <DialogDescription>
            {cuenta?.comprobante} · {cuenta?.clienteNombre} · saldo{" "}
            {cuenta ? soles(cuenta.saldo) : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {METODOS_ABONO.map((m) => (
              <Pastilla key={m.id} activa={metodo === m.id} onClick={() => setMetodo(m.id)}>
                {m.label}
              </Pastilla>
            ))}
          </div>
          <Campo label="Monto del abono (S/)">
            <input
              data-testid="pos-abono-monto"
              type="number"
              min="0"
              step="0.01"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              className={inputCls}
            />
          </Campo>
          {error && (
            <p data-testid="pos-abono-error" className="text-sm text-red-700 dark:text-red-300">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button data-testid="pos-abono-confirmar" onClick={confirmar} disabled={abonar.isPending}>
            {abonar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Registrar abono
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Cxc() {
  const cxc = useQuery({ queryKey: POS_KEYS.cxc(undefined), queryFn: () => posApi.cxc() });
  const [abono, setAbono] = useState<PosCxc | null>(null);
  const filas = cxc.data ?? [];
  const total = r2(filas.reduce((s, c) => s + c.total, 0));
  const deuda = r2(filas.reduce((s, c) => s + c.saldo, 0));
  const estado = (c: PosCxc) => (c.saldo <= 0 ? "Pagada" : c.vencida ? "Vencida" : "Pendiente");
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi label="Total venta" valor={soles(total)} tono="brand" />
        <Kpi label="Abono total" valor={soles(r2(total - deuda))} tono="ok" />
        <Kpi label="Total deuda" valor={soles(deuda)} tono={deuda > 0 ? "bad" : "default"} />
      </div>
      <Seccion
        titulo="Cuentas por cobrar"
        extra={
          <Descargas
            nombre="cuentas-por-cobrar-pos"
            filas={() =>
              filas.map((c) => ({
                ID: c.numeroVenta,
                Comprobante: c.comprobante,
                Cliente: c.clienteNombre,
                Documento: c.clienteDoc ?? "",
                "Punto de venta": c.puntoVentaNombre,
                Fecha: soloFecha(c.creadaEn),
                Vence: c.venceEn ? soloFecha(c.venceEn) : "",
                Total: c.total,
                Abonado: r2(c.total - c.saldo),
                Saldo: c.saldo,
                Estado: estado(c),
              }))
            }
          />
        }
      >
        {cxc.isLoading ? (
          <p className="py-4 text-sm text-muted-foreground">Cargando…</p>
        ) : (
          <Tabla
            minimo={1040}
            filas={filas}
            clave={(c) => c.id}
            vacio="Sin cuentas por cobrar"
            columnas={[
              { titulo: "ID", celda: (c) => <b>{c.numeroVenta}</b> },
              { titulo: "Comprobante", celda: (c) => c.comprobante },
              {
                titulo: "Cliente",
                celda: (c) => (
                  <>
                    {c.clienteNombre}
                    {c.clienteDoc && (
                      <span className="block text-[11px] text-muted-foreground">
                        {c.clienteDoc}
                      </span>
                    )}
                  </>
                ),
              },
              { titulo: "Punto de venta", celda: (c) => c.puntoVentaNombre },
              { titulo: "Fecha", celda: (c) => soloFecha(c.creadaEn) },
              { titulo: "Vence", celda: (c) => (c.venceEn ? soloFecha(c.venceEn) : "—") },
              { titulo: "Total", celda: (c) => soles(c.total), derecha: true },
              {
                titulo: "Abonado",
                celda: (c) => (
                  <span className="text-green-700 dark:text-green-300">
                    {soles(r2(c.total - c.saldo))}
                  </span>
                ),
                derecha: true,
              },
              {
                titulo: "Saldo",
                derecha: true,
                celda: (c) => (
                  <b
                    className={
                      c.saldo > 0
                        ? "text-red-700 dark:text-red-300"
                        : "text-green-700 dark:text-green-300"
                    }
                  >
                    {soles(c.saldo)}
                  </b>
                ),
              },
              {
                titulo: "Estado",
                celda: (c) => (
                  <Badge variant={c.saldo <= 0 ? "success" : c.vencida ? "error" : "warning"}>
                    {estado(c)}
                  </Badge>
                ),
              },
              {
                titulo: "Acción",
                derecha: true,
                celda: (c) =>
                  c.saldo > 0 ? (
                    <Button
                      size="sm"
                      variant="outline"
                      data-testid="pos-abonar"
                      onClick={() => setAbono(c)}
                    >
                      Registrar abono
                    </Button>
                  ) : (
                    <span
                      className="text-xs text-muted-foreground"
                      title={c.abonos
                        .map((a) => `${soles(a.monto)} ${metodoLabel(a.metodo)}`)
                        .join(" · ")}
                    >
                      {c.abonos.length} abono(s)
                    </span>
                  ),
              },
            ]}
          />
        )}
      </Seccion>
      <AbonoDialog cuenta={abono} onClose={() => setAbono(null)} />
    </div>
  );
}

export function CxcScreen() {
  return (
    <PosFrame
      titulo="Cuentas por Cobrar"
      descripcion="Ventas al crédito del mostrador y sus abonos."
    >
      <Cxc />
    </PosFrame>
  );
}

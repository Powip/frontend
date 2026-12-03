"use client";

import { type ReactNode, useEffect, useState } from "react";
import { AdminTable, type ColumnaTabla } from "@/app/administracion/_components/ui";
import { formatNumber, formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import {
  useComisionesMp,
  useCouriersIntegrados,
  useCrearConvenio,
  useEditarConvenio,
  useEliminarLiquidacion,
  useGuardarLiquidacion,
  useLiquidacionCourier,
  useLiquidaciones,
  useLiquidar,
  useRecalcularLiquidacion,
} from "@/hooks/useIngresosIntegraciones";
import { descargarHojas } from "@/lib/superadmin/excel";
import { diaCorto, hoyLima } from "@/lib/superadmin/fechas";
import {
  type ComisionesMp,
  type ConvenioCourier,
  type CourierIntegrado,
  convenioVigente,
  ESTADO_LIQUIDACION,
  esMontoConvenio,
  estadoPagoMp,
  type LiquidacionCourier,
  type LiquidacionGuardada,
  mesDe,
  montoConvenio,
  type PagoComisionMp,
  type PedidoLiquidacion,
  type Periodo,
  problemaPeriodo,
  type TiendaComisionMp,
  type TiendaLiquidacion,
} from "@/lib/superadmin/integraciones";
import { Bloque, BotonExcel, Pastilla, SuperKpi } from "./ui";

// Superadmin > Ingresos > Ingresos por integraciones: convenio por courier (monto fijo por pedido entregado desde
// una fecha), pre-liquidación por courier y periodo, y comisión de Powip en los cobros con Mercado Pago del rastreo.
// Nada se cobra desde aquí: solo se calcula, se exporta y se marca como liquidado.

const MONEY = '"S/" #,##0.00';
const CAMPO =
  "h-9 rounded-lg border border-pc-border bg-pc-card px-3 text-[13px] text-pc-text outline-none focus-visible:ring-2 focus-visible:ring-pc-primary";
const BOTON_CHICO =
  "rounded-lg border border-pc-border bg-pc-card px-2 py-1 text-[12px] font-semibold text-pc-text outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary disabled:opacity-50";
const BOTON_PRIMARIO =
  "rounded-lg bg-pc-primary px-3 py-1.5 text-[12px] font-semibold text-white outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-pc-primary focus-visible:ring-offset-2 disabled:opacity-50";

function Tarjeta({ titulo, subtitulo, acciones, children }: { titulo: string; subtitulo?: ReactNode; acciones?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="min-w-0 rounded-2xl border border-pc-border bg-pc-card p-4 shadow-[0_1px_2px_rgba(16,32,42,0.04)] sm:p-5">
      <header className="mb-3 flex flex-wrap items-start gap-2">
        <div className="min-w-[min(100%,14rem)] flex-1">
          <h3 className="text-sm font-semibold text-pc-text">{titulo}</h3>
          {subtitulo && <p className="mt-0.5 text-xs text-pc-text-muted">{subtitulo}</p>}
        </div>
        {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
      </header>
      {children}
    </section>
  );
}

function Nota({ tono = "neutro", children }: { tono?: "neutro" | "warn"; children: ReactNode }) {
  const color = tono === "warn" ? "border-pc-warn/30 bg-pc-warn-soft text-pc-warn" : "border-pc-border-soft bg-pc-bg text-pc-text-muted";
  return <p className={`rounded-lg border px-3 py-2 text-[12px] ${color}`}>{children}</p>;
}

const tienda = (t: { storeName: string | null; companyName: string | null }) => t.storeName ?? t.companyName ?? "Sin tienda";
const periodoTexto = (p: Periodo) => `${diaCorto(p.from, true)} al ${diaCorto(p.to, true)}`;

// ---- Excel ----------------------------------------------------------------------------------

function excelLiquidacion(l: LiquidacionCourier, estado: string) {
  return descargarHojas({
    titulo: `Superadmin - Liquidacion ${l.courierName}`,
    filtros: [
      ["Courier", l.courierName],
      ["Periodo", periodoTexto(l)],
      ["Estado", estado],
      ["Pedidos entregados con convenio", String(l.deliveries)],
      ["Monto para Powip", formatSolesDecimales(l.amount)],
      ["Entregados sin convenio (no suman)", String(l.uncovered)],
    ],
    hojas: [
      {
        hoja: "Tiendas",
        columnas: [
          { header: "Empresa", key: "empresa", width: 30 },
          { header: "Tienda", key: "tienda", width: 26 },
          { header: "Pedidos entregados", key: "pedidos", width: 18 },
          { header: "Monto para Powip", key: "monto", width: 18, numFmt: MONEY },
        ],
        filas: l.stores.map((t) => ({ empresa: t.companyName ?? "", tienda: t.storeName ?? "", pedidos: t.deliveries, monto: t.amount })),
      },
      {
        hoja: "Pedidos",
        columnas: [
          { header: "Entregado", key: "dia", width: 12 },
          { header: "Pedido", key: "pedido", width: 16 },
          { header: "Guía del courier", key: "guia", width: 20 },
          { header: "Empresa", key: "empresa", width: 30 },
          { header: "Tienda", key: "tienda", width: 26 },
          { header: "Monto para Powip", key: "monto", width: 18, numFmt: MONEY },
          { header: "Convenio", key: "convenio", width: 14 },
        ],
        filas: l.orders.map((o) => ({
          dia: o.deliveredDay,
          pedido: o.orderNumber ?? "",
          guia: o.trackingCode,
          empresa: o.companyName ?? "",
          tienda: o.storeName ?? "",
          monto: o.amount,
          convenio: o.amount === null ? "Sin convenio" : "Sí",
        })),
      },
    ],
  });
}

function excelComisiones(c: ComisionesMp) {
  return descargarHojas({
    titulo: "Superadmin - Comision Mercado Pago",
    filtros: [
      ["Periodo", periodoTexto(c)],
      ["Pagos aprobados", String(c.payments)],
      ["Cobrado", formatSolesDecimales(c.charged)],
      ["Comisión de Powip", formatSolesDecimales(c.commission)],
      ["Pagos con comisión estimada", String(c.estimated)],
      ["Porcentaje vigente", `${c.percentNow}%`],
    ],
    hojas: [
      {
        hoja: "Tiendas",
        columnas: [
          { header: "Empresa", key: "empresa", width: 30 },
          { header: "Tienda", key: "tienda", width: 26 },
          { header: "Pagos aprobados", key: "pagos", width: 16 },
          { header: "Cobrado", key: "cobrado", width: 16, numFmt: MONEY },
          { header: "Comisión de Powip", key: "comision", width: 18, numFmt: MONEY },
        ],
        filas: c.stores.map((t) => ({ empresa: t.companyName ?? "", tienda: t.storeName ?? "", pagos: t.payments, cobrado: t.charged, comision: t.commission })),
      },
      {
        hoja: "Pagos",
        columnas: [
          { header: "Aprobado", key: "dia", width: 12 },
          { header: "Pago MP", key: "pago", width: 16 },
          { header: "Pedido", key: "pedido", width: 16 },
          { header: "Empresa", key: "empresa", width: 30 },
          { header: "Tienda", key: "tienda", width: 26 },
          { header: "Estado", key: "estado", width: 18 },
          { header: "Cobrado", key: "cobrado", width: 14, numFmt: MONEY },
          { header: "Devuelto", key: "devuelto", width: 14, numFmt: MONEY },
          { header: "% Powip", key: "porcentaje", width: 10 },
          { header: "Comisión de Powip", key: "comision", width: 18, numFmt: MONEY },
          { header: "Cálculo", key: "calculo", width: 12 },
        ],
        filas: c.detail.map((p) => ({
          dia: diaCorto(p.approvedAt, true),
          pago: p.paymentId,
          pedido: p.orderNumber ?? "",
          empresa: p.companyName ?? "",
          tienda: p.storeName ?? "",
          estado: estadoPagoMp(p.status),
          cobrado: p.charged,
          devuelto: p.refunded,
          porcentaje: p.feePercent,
          comision: p.commission,
          calculo: p.estimated ? "Estimado" : "Guardado",
        })),
      },
    ],
  });
}

// ---- Convenios ------------------------------------------------------------------------------

type Borrador = { id: string | null; courier: string; monto: string; desde: string; activo: boolean; nota: string };

function FormConvenio({ couriers, inicial, onListo }: { couriers: CourierIntegrado[]; inicial: Borrador; onListo: () => void }) {
  const [b, setB] = useState(inicial);
  const crear = useCrearConvenio();
  const editar = useEditarConvenio();
  const guardando = crear.isPending || editar.isPending;
  const montoOk = esMontoConvenio(b.monto);
  const fechaOk = /^\d{4}-\d{2}-\d{2}$/.test(b.desde);
  const puede = !!b.courier && montoOk && fechaOk && !guardando;

  const guardar = async () => {
    if (!puede) return;
    const datos = { amountPerDelivery: montoConvenio(b.monto), startDate: b.desde, active: b.activo, notes: b.nota.trim() || undefined };
    try {
      if (b.id) await editar.mutateAsync({ id: b.id, cambios: datos });
      else await crear.mutateAsync({ courier: b.courier, ...datos });
      onListo();
    } catch {
      // El toast ya muestra el motivo; el formulario queda abierto para corregir.
    }
  };

  return (
    <form
      aria-label={b.id ? "Editar convenio" : "Nuevo convenio"}
      className="mb-4 grid gap-3 rounded-xl border border-pc-border-soft bg-pc-bg p-3 text-[13px] sm:grid-cols-2 lg:grid-cols-5"
      onSubmit={(e) => {
        e.preventDefault();
        void guardar();
      }}
    >
      <label className="space-y-1">
        <span className="block font-medium">Courier</span>
        <select
          aria-label="Courier del convenio"
          className={`${CAMPO} w-full`}
          value={b.courier}
          disabled={!!b.id}
          onChange={(e) => setB({ ...b, courier: e.target.value })}
        >
          {couriers.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-1">
        <span className="block font-medium">S/ por pedido entregado</span>
        <input
          aria-label="Monto por pedido entregado"
          inputMode="decimal"
          className={`${CAMPO} w-full`}
          value={b.monto}
          onChange={(e) => setB({ ...b, monto: e.target.value })}
          aria-invalid={b.monto !== "" && !montoOk}
        />
      </label>
      <label className="space-y-1">
        <span className="block font-medium">Vigente desde</span>
        <input
          aria-label="Vigente desde"
          type="date"
          className={`${CAMPO} w-full`}
          value={b.desde}
          onChange={(e) => setB({ ...b, desde: e.target.value })}
        />
      </label>
      <label className="space-y-1 lg:col-span-2">
        <span className="block font-medium">Nota (opcional)</span>
        <input
          aria-label="Nota del convenio"
          maxLength={300}
          className={`${CAMPO} w-full`}
          value={b.nota}
          onChange={(e) => setB({ ...b, nota: e.target.value })}
        />
      </label>
      <label className="flex items-center gap-2 sm:col-span-2 lg:col-span-3">
        <input type="checkbox" checked={b.activo} onChange={(e) => setB({ ...b, activo: e.target.checked })} />
        <span>Activo (si lo apagas, sus entregas dejan de sumar)</span>
      </label>
      <div className="flex items-center justify-end gap-2 sm:col-span-2">
        <button type="button" className={BOTON_CHICO} onClick={onListo} disabled={guardando}>
          Cancelar
        </button>
        <button type="submit" className={BOTON_PRIMARIO} disabled={!puede}>
          {guardando ? "Guardando…" : b.id ? "Guardar cambios" : "Crear convenio"}
        </button>
      </div>
      {b.monto !== "" && !montoOk && (
        <p role="alert" className="text-[12px] text-pc-bad sm:col-span-2 lg:col-span-5">
          Escribe un monto de 0 a 1000 con hasta 2 decimales (ej. 0.50).
        </p>
      )}
    </form>
  );
}

function Convenios({ couriers, hoy }: { couriers: CourierIntegrado[]; hoy: string }) {
  const [borrador, setBorrador] = useState<Borrador | null>(null);
  const convenios = couriers.flatMap((c) => c.agreements);
  const nombre = (code: string) => couriers.find((c) => c.code === code)?.name ?? code;

  const columnas: ColumnaTabla<ConvenioCourier>[] = [
    { id: "courier", header: "Courier", align: "left", cell: (c) => nombre(c.courier), sortValue: (c) => c.courier },
    { id: "monto", header: "S/ por pedido", cell: (c) => formatSolesDecimales(c.amountPerDelivery), sortValue: (c) => c.amountPerDelivery },
    { id: "desde", header: "Desde", cell: (c) => diaCorto(c.startDate, true), sortValue: (c) => c.startDate },
    {
      id: "estado",
      header: "Estado",
      align: "left",
      cell: (c) => {
        const vigente = convenioVigente(convenios.filter((x) => x.courier === c.courier), hoy)?.id === c.id;
        if (!c.active) return <Pastilla>Apagado</Pastilla>;
        if (vigente) return <Pastilla tono="ok">Vigente hoy</Pastilla>;
        return c.startDate > hoy ? <Pastilla tono="info">Empieza después</Pastilla> : <Pastilla>Reemplazado</Pastilla>;
      },
    },
    { id: "nota", header: "Nota", align: "left", cell: (c) => c.notes ?? "—" },
    { id: "por", header: "Cambiado por", align: "left", cell: (c) => c.updatedBy ?? c.createdBy ?? "—" },
    {
      id: "accion",
      header: "",
      cell: (c) => (
        <button
          type="button"
          className={BOTON_CHICO}
          aria-label={`Editar convenio de ${nombre(c.courier)} desde ${c.startDate}`}
          onClick={() =>
            setBorrador({ id: c.id, courier: c.courier, monto: c.amountPerDelivery.toFixed(2), desde: c.startDate, activo: c.active, nota: c.notes ?? "" })
          }
        >
          Editar
        </button>
      ),
    },
  ];

  return (
    <Tarjeta
      titulo="Convenios con couriers"
      subtitulo="Monto fijo que el courier paga a Powip por cada pedido entregado, desde la fecha indicada. Para cambiar el monto desde un día, crea un convenio nuevo con esa fecha."
      acciones={
        !borrador && couriers.length > 0 ? (
          <button
            type="button"
            className={BOTON_PRIMARIO}
            onClick={() => setBorrador({ id: null, courier: couriers[0].code, monto: "", desde: hoy, activo: true, nota: "" })}
          >
            Nuevo convenio
          </button>
        ) : undefined
      }
    >
      {borrador && <FormConvenio key={borrador.id ?? "nuevo"} couriers={couriers} inicial={borrador} onListo={() => setBorrador(null)} />}
      <AdminTable caption="Convenios con couriers" rows={convenios} getRowKey={(c) => c.id} columns={columnas} emptyMessage="Todavía no hay convenios" />
    </Tarjeta>
  );
}

// ---- Pre-liquidación ------------------------------------------------------------------------

const columnasTiendas: ColumnaTabla<TiendaLiquidacion>[] = [
  { id: "empresa", header: "Empresa", align: "left", cell: (t) => t.companyName ?? "—", sortValue: (t) => t.companyName },
  { id: "tienda", header: "Tienda", align: "left", cell: (t) => t.storeName ?? "—", sortValue: (t) => t.storeName },
  { id: "pedidos", header: "Pedidos entregados", cell: (t) => formatNumber(t.deliveries), sortValue: (t) => t.deliveries },
  { id: "monto", header: "Para Powip", cell: (t) => formatSolesDecimales(t.amount), sortValue: (t) => t.amount },
];

const columnasPedidos: ColumnaTabla<PedidoLiquidacion>[] = [
  { id: "dia", header: "Entregado", cell: (o) => diaCorto(o.deliveredDay, true), sortValue: (o) => o.deliveredDay },
  { id: "pedido", header: "Pedido", align: "left", cell: (o) => o.orderNumber ?? "—", sortValue: (o) => o.orderNumber },
  { id: "guia", header: "Guía del courier", align: "left", cell: (o) => o.trackingCode, sortValue: (o) => o.trackingCode },
  { id: "tienda", header: "Tienda", align: "left", cell: tienda, sortValue: tienda },
  {
    id: "monto",
    header: "Para Powip",
    cell: (o) => (o.amount === null ? <Pastilla tono="warn">Sin convenio</Pastilla> : formatSolesDecimales(o.amount)),
    sortValue: (o) => o.amount,
  },
];

function DetalleLiquidacion({ l }: { l: LiquidacionCourier }) {
  const [verPedidos, setVerPedidos] = useState(false);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SuperKpi label="Pedidos entregados" value={formatNumber(l.deliveries)} sub="con convenio vigente ese día" />
        <SuperKpi label="Monto para Powip" value={formatSolesDecimales(l.amount)} sub={`${l.courierName}, ${periodoTexto(l)}`} />
        <SuperKpi label="Sin convenio" value={formatNumber(l.uncovered)} sub="entregados que no suman" />
      </div>
      {l.uncovered > 0 && (
        <Nota tono="warn">
          {l.uncovered === 1 ? "1 pedido entregado no tiene" : `${l.uncovered} pedidos entregados no tienen`} convenio vigente ese día: no
          suman al monto. Si debían sumar, crea o corrige el convenio y recalcula.
        </Nota>
      )}
      <AdminTable caption="Pedidos entregados por tienda" rows={l.stores} getRowKey={(t) => t.key} columns={columnasTiendas} emptyMessage="Sin pedidos entregados en el periodo" />
      {l.orders.length > 0 && (
        <div>
          <button type="button" className={BOTON_CHICO} aria-expanded={verPedidos} onClick={() => setVerPedidos((v) => !v)}>
            {verPedidos ? "Ocultar pedidos" : `Ver los ${l.orders.length} pedidos`}
          </button>
          {verPedidos && (
            <div className="mt-2">
              <AdminTable caption="Pedidos entregados" rows={l.orders} getRowKey={(o) => o.shipmentId} columns={columnasPedidos} pageSize={25} itemName="pedidos" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function PreLiquidacion({ couriers, periodo, problema }: { couriers: CourierIntegrado[]; periodo: Periodo; problema: string | null }) {
  const [courier, setCourier] = useState(couriers[0]?.code ?? "");
  const vista = useLiquidacionCourier(problema ? null : courier || null, periodo);
  const guardar = useGuardarLiquidacion();
  const nombre = couriers.find((c) => c.code === courier)?.name ?? courier;

  return (
    <Tarjeta
      titulo="Pre-liquidación por courier"
      subtitulo="Pedidos con el envío ENTREGADO en el periodo (día de Lima), por tienda, y lo que el courier debe a Powip según el convenio vigente cada día."
      acciones={
        <>
          <select aria-label="Courier de la pre-liquidación" className={CAMPO} value={courier} onChange={(e) => setCourier(e.target.value)}>
            {couriers.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
          <BotonExcel disabled={!vista.data} onClick={() => vista.data && void excelLiquidacion(vista.data, "Vista previa (sin guardar)")} />
          <button
            type="button"
            className={BOTON_PRIMARIO}
            disabled={!vista.data || vista.data.deliveries === 0 || guardar.isPending}
            onClick={() => guardar.mutate({ courier, periodo })}
          >
            {guardar.isPending ? "Guardando…" : "Guardar pre-liquidación"}
          </button>
        </>
      }
    >
      {problema ? (
        <Nota tono="warn">{problema}</Nota>
      ) : (
        <Bloque query={vista} nombre={`la pre-liquidación de ${nombre}`} variante="kpis">
          {(l) => <DetalleLiquidacion l={l} />}
        </Bloque>
      )}
    </Tarjeta>
  );
}

type Confirmar = { id: string; accion: "liquidar" | "eliminar" } | null;

function Liquidaciones({ couriers }: { couriers: CourierIntegrado[] }) {
  const lista = useLiquidaciones();
  const recalcular = useRecalcularLiquidacion();
  const liquidar = useLiquidar();
  const eliminar = useEliminarLiquidacion();
  const [confirmar, setConfirmar] = useState<Confirmar>(null);
  const ocupado = recalcular.isPending || liquidar.isPending || eliminar.isPending;
  const nombre = (code: string) => couriers.find((c) => c.code === code)?.name ?? code;

  useEffect(() => {
    if (!ocupado) setConfirmar(null);
  }, [ocupado]);

  const acciones = (s: LiquidacionGuardada) => {
    const excel = (
      <BotonExcel onClick={() => void excelLiquidacion(s.detail, ESTADO_LIQUIDACION[s.status].texto)} />
    );
    if (s.status === "LIQUIDADA") return <div className="flex justify-end">{excel}</div>;
    if (confirmar?.id === s.id) {
      const esLiquidar = confirmar.accion === "liquidar";
      return (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="text-[12px] text-pc-text-muted">{esLiquidar ? "¿Marcar como liquidada?" : "¿Eliminar esta pre-liquidación?"}</span>
          <button
            type="button"
            className={esLiquidar ? BOTON_PRIMARIO : `${BOTON_CHICO} border-pc-bad text-pc-bad`}
            disabled={ocupado}
            onClick={() => (esLiquidar ? liquidar.mutate(s.id) : eliminar.mutate(s.id))}
          >
            {esLiquidar ? "Sí, liquidar" : "Sí, eliminar"}
          </button>
          <button type="button" className={BOTON_CHICO} disabled={ocupado} onClick={() => setConfirmar(null)}>
            No
          </button>
        </div>
      );
    }
    return (
      <div className="flex flex-wrap items-center justify-end gap-2">
        {excel}
        <button type="button" className={BOTON_CHICO} disabled={ocupado} onClick={() => recalcular.mutate(s.id)}>
          Recalcular
        </button>
        <button type="button" className={BOTON_CHICO} disabled={ocupado} onClick={() => setConfirmar({ id: s.id, accion: "liquidar" })}>
          Liquidar
        </button>
        <button type="button" className={BOTON_CHICO} disabled={ocupado} onClick={() => setConfirmar({ id: s.id, accion: "eliminar" })}>
          Eliminar
        </button>
      </div>
    );
  };

  const columnas: ColumnaTabla<LiquidacionGuardada>[] = [
    { id: "courier", header: "Courier", align: "left", cell: (s) => nombre(s.courier), sortValue: (s) => s.courier },
    { id: "periodo", header: "Periodo", align: "left", cell: (s) => periodoTexto(s), sortValue: (s) => s.from },
    { id: "pedidos", header: "Pedidos", cell: (s) => formatNumber(s.deliveries), sortValue: (s) => s.deliveries },
    { id: "monto", header: "Para Powip", cell: (s) => formatSolesDecimales(s.amount), sortValue: (s) => s.amount },
    {
      id: "estado",
      header: "Estado",
      align: "left",
      cell: (s) => <Pastilla tono={ESTADO_LIQUIDACION[s.status].tono}>{ESTADO_LIQUIDACION[s.status].texto}</Pastilla>,
      sortValue: (s) => s.status,
    },
    {
      id: "quien",
      header: "Quién",
      align: "left",
      cell: (s) =>
        s.status === "LIQUIDADA"
          ? `Liquidó ${s.liquidatedBy ?? "—"} el ${diaCorto(s.liquidatedAt, true)}`
          : `Guardó ${s.createdBy ?? "—"} el ${diaCorto(s.createdAt, true)}`,
    },
    { id: "acciones", header: "", cell: acciones },
  ];

  return (
    <Tarjeta
      titulo="Pre-liquidaciones guardadas"
      subtitulo="Una pre-liquidación congela los números del periodo. Antes de liquidar se vuelven a contar: si cambiaron, pide recalcular. Una liquidada ya no se cambia."
    >
      <Bloque query={lista} nombre="las pre-liquidaciones">
        {(filas) => <AdminTable caption="Pre-liquidaciones guardadas" rows={filas} getRowKey={(s) => s.id} columns={columnas} emptyMessage="Todavía no hay pre-liquidaciones" />}
      </Bloque>
    </Tarjeta>
  );
}

// ---- Mercado Pago ---------------------------------------------------------------------------

const columnasMp: ColumnaTabla<TiendaComisionMp>[] = [
  { id: "empresa", header: "Empresa", align: "left", cell: (t) => t.companyName ?? "—", sortValue: (t) => t.companyName },
  { id: "tienda", header: "Tienda", align: "left", cell: (t) => t.storeName ?? "—", sortValue: (t) => t.storeName },
  { id: "pagos", header: "Pagos aprobados", cell: (t) => formatNumber(t.payments), sortValue: (t) => t.payments },
  { id: "cobrado", header: "Cobrado", cell: (t) => formatSolesDecimales(t.charged), sortValue: (t) => t.charged },
  { id: "comision", header: "Comisión Powip", cell: (t) => formatSolesDecimales(t.commission), sortValue: (t) => t.commission },
];

const columnasPagosMp: ColumnaTabla<PagoComisionMp>[] = [
  { id: "dia", header: "Aprobado", cell: (p) => diaCorto(p.approvedAt, true), sortValue: (p) => p.approvedAt },
  { id: "pedido", header: "Pedido", align: "left", cell: (p) => p.orderNumber ?? "—", sortValue: (p) => p.orderNumber },
  { id: "tienda", header: "Tienda", align: "left", cell: tienda, sortValue: tienda },
  { id: "estado", header: "Estado", align: "left", cell: (p) => estadoPagoMp(p.status), sortValue: (p) => p.status },
  { id: "cobrado", header: "Cobrado", cell: (p) => formatSolesDecimales(p.charged), sortValue: (p) => p.charged },
  {
    id: "comision",
    header: "Comisión Powip",
    cell: (p) => (
      <span className="inline-flex items-center gap-1.5">
        {formatSolesDecimales(p.commission)}
        {p.estimated && <Pastilla tono="info">estimada</Pastilla>}
      </span>
    ),
    sortValue: (p) => p.commission,
  },
];

function DetalleMp({ c }: { c: ComisionesMp }) {
  const [verPagos, setVerPagos] = useState(false);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SuperKpi label="Pagos aprobados" value={formatNumber(c.payments)} sub={periodoTexto(c)} />
        <SuperKpi label="Cobrado" value={formatSolesDecimales(c.charged)} sub="a los clientes de las tiendas" />
        <SuperKpi label="Comisión de Powip" value={formatSolesDecimales(c.commission)} sub={`${c.percentNow}% vigente`} />
      </div>
      {c.estimated > 0 && (
        <Nota>
          {c.estimated === 1 ? "1 pago es" : `${c.estimated} pagos son`} de antes de guardar la comisión en cada cobro. Para{" "}
          {c.estimated === 1 ? "ese pago" : "esos pagos"} se estima con el porcentaje vigente ({c.percentNow}%) sobre lo cobrado, menos
          devoluciones. Un pago devuelto completo o con contracargo cuenta S/ 0. Los pagos nuevos usan la comisión que se envió a
          Mercado Pago al crear el cobro.
        </Nota>
      )}
      <AdminTable caption="Comisión de Mercado Pago por tienda" rows={c.stores} getRowKey={(t) => t.storeId} columns={columnasMp} emptyMessage="Sin pagos aprobados en el periodo" />
      {c.detail.length > 0 && (
        <div>
          <button type="button" className={BOTON_CHICO} aria-expanded={verPagos} onClick={() => setVerPagos((v) => !v)}>
            {verPagos ? "Ocultar pagos" : `Ver los ${c.detail.length} pagos`}
          </button>
          {verPagos && (
            <div className="mt-2">
              <AdminTable caption="Pagos de Mercado Pago" rows={c.detail} getRowKey={(p) => p.paymentId} columns={columnasPagosMp} pageSize={25} itemName="pagos" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ComisionMercadoPago({ periodo, problema }: { periodo: Periodo; problema: string | null }) {
  const comisiones = useComisionesMp(periodo);
  return (
    <Tarjeta
      titulo="Comisión de Mercado Pago"
      subtitulo="Pagos aprobados con Mercado Pago en el rastreo (saldo del pedido), por tienda, y la comisión de Powip en cada cobro."
      acciones={<BotonExcel disabled={!comisiones.data} onClick={() => comisiones.data && void excelComisiones(comisiones.data)} />}
    >
      {problema ? (
        <Nota tono="warn">{problema}</Nota>
      ) : (
        <Bloque query={comisiones} nombre="la comisión de Mercado Pago" variante="kpis">
          {(c) => <DetalleMp c={c} />}
        </Bloque>
      )}
    </Tarjeta>
  );
}

// ---- Sección --------------------------------------------------------------------------------

export function IngresosIntegraciones({ now }: { now?: Date }) {
  const hoy = hoyLima(now ?? new Date());
  const [periodo, setPeriodo] = useState<Periodo>(() => mesDe(hoy));
  const problema = problemaPeriodo(periodo);
  const couriers = useCouriersIntegrados();

  return (
    <section aria-labelledby="ingresos-integraciones-titulo" className="space-y-4">
      <header className="flex flex-wrap items-end gap-3 border-t border-pc-border pt-5">
        <div className="min-w-[min(100%,18rem)] flex-1">
          <h2 id="ingresos-integraciones-titulo" className="text-base font-semibold text-pc-text">
            Ingresos por integraciones
          </h2>
          <p className="mt-0.5 text-xs text-pc-text-muted">Lo que Powip gana por pedidos entregados con couriers integrados y por cobros con Mercado Pago.</p>
        </div>
        <label className="space-y-1 text-[12px] font-medium text-pc-text-muted">
          <span className="block">Desde</span>
          <input type="date" aria-label="Periodo desde" className={CAMPO} value={periodo.from} onChange={(e) => setPeriodo({ ...periodo, from: e.target.value })} />
        </label>
        <label className="space-y-1 text-[12px] font-medium text-pc-text-muted">
          <span className="block">Hasta</span>
          <input type="date" aria-label="Periodo hasta" className={CAMPO} value={periodo.to} onChange={(e) => setPeriodo({ ...periodo, to: e.target.value })} />
        </label>
      </header>

      <Bloque query={couriers} nombre="los convenios con couriers">
        {(lista) => (
          <div className="space-y-4">
            <Convenios couriers={lista} hoy={hoy} />
            <PreLiquidacion couriers={lista} periodo={periodo} problema={problema} />
            <Liquidaciones couriers={lista} />
          </div>
        )}
      </Bloque>

      <ComisionMercadoPago periodo={periodo} problema={problema} />
    </section>
  );
}

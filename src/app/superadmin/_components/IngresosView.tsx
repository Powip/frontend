"use client";

import { type ReactNode, useMemo, useState } from "react";
import { AdminTable, type ColumnaTabla } from "@/app/administracion/_components/ui";
import { formatNumber, formatSoles } from "@/features/panel-control/shared/utils/format";
import { useFiltrosUrl } from "@/hooks/useFiltrosUrl";
import { useAdminClients, useAdminOverview, useSuperadminCompanies, useUsersSummary } from "@/hooks/useSuperadminData";
import { descargarTabla } from "@/lib/superadmin/excel";
import { diaCorto, monthLabel, monthName } from "@/lib/superadmin/fechas";
import { fullName, gatewayLabel, mesesConMovimiento, usuariosConBaja, vencenEn } from "@/lib/superadmin/model";
import type { AdminClient, AdminExpiring, AdminMonth, AdminOverview } from "@/lib/superadmin/types";
import { porcentaje } from "@/lib/superadmin/formato";
import { cn } from "@/lib/utils";
import { RegistrarPagoDialog } from "./acciones/RegistrarPagoDialog";
import { type ClienteDe, CobranzaDeHoy, FacturasRed } from "./IngresosCobranza";
import { CascadaMrr, Cohortes } from "./IngresosFinanzas";
import { IngresosIntegraciones } from "./IngresosIntegraciones";
import { Bloque, BotonExcel, SuperKpi } from "./ui";

// FEAT-37 — Ingresos (tanda-1-diseno §6.3): MRR en sus partes, proyección, movimiento por mes, vencimientos y mora.
// T5-2 (tanda-5-diseno §5): ARR y NRR junto al MRR, «Cascada del MRR» y «Cohortes»; los números llegan calculados.
// T5-5 (§9): «Por cobrar» y «Vencido (facturas)» junto al «En mora» de siempre, las facturas vencidas de la red y
// «Cobranza de hoy». Van fuera del bloque de suscripciones: cada tarjeta carga y falla sola.

const MONEY = '"S/" #,##0.00';

const DEF_ARR = "MRR total de hoy (planes, add-ons y RUC extra) × 12. Es el MRR llevado a un año, no lo cobrado en el año.";
const DEF_NRR =
  "Por mes: (MRR al inicio + subas − bajadas de plan − bajas) ÷ MRR al inicio, sin sumar nuevos ni los que volvieron. Este número es el promedio de los 3 últimos meses cerrados; el mes en curso no entra. Más de 100 %: los que ya estaban pagan más que antes.";

/** Los vencimientos se ven a 30 días; el aviso «N vencen en 7 días» de Resumen lleva a la tabla a 7 (`?dias=7`). */
type DiasVencimientos = 7 | 30;

function Tarjeta({ titulo, subtitulo, acciones, id, children }: { titulo: string; subtitulo?: string; acciones?: ReactNode; id?: string; children: ReactNode }) {
  return (
    <section
      id={id}
      aria-label={titulo}
      className="min-w-0 rounded-2xl border border-pc-border bg-pc-card p-4 shadow-[0_1px_2px_rgba(16,32,42,0.04)] sm:p-5"
    >
      <header className="mb-3 flex flex-wrap items-start gap-2">
        <div className="min-w-[min(100%,14rem)] flex-1">
          <h3 className="text-sm font-semibold text-pc-text">{titulo}</h3>
          {subtitulo && <p className="mt-0.5 text-xs text-pc-text-muted">{subtitulo}</p>}
        </div>
        {acciones}
      </header>
      {children}
    </section>
  );
}

function cuentaYMonto(n: number, monto: number): string {
  return n > 0 ? `${n} · ${formatSoles(monto)}` : "0";
}

function comoSeCobra(e: AdminExpiring): string {
  if (e.gateway === "FLOW") return e.autoRenewal ? "Se cobra solo" : "Renovación apagada";
  // Texto a revisar (Octa)
  if (e.gateway === "SHOPIFY") return e.autoRenewal ? "Lo cobra Shopify" : "Renovación apagada en Shopify";
  if (e.gateway === "MANUAL") return e.scheduled ? "Programada" : "A mano";
  return "—";
}

function Linea({ label, valor, fuerte }: { label: string; valor: number; fuerte?: boolean }) {
  return (
    <div className={fuerte ? "flex justify-between border-t border-pc-border pt-2 font-bold" : "flex justify-between"}>
      <span>{label}</span>
      <span className="tabular-nums">{formatSoles(valor)}</span>
    </div>
  );
}

function Contenido({
  overview,
  nombrePorUsuario,
  enMora,
  clientePorUsuario,
  conBaja,
  diasVencimientos,
  onDiasVencimientos,
}: {
  overview: AdminOverview;
  nombrePorUsuario: Map<string, string>;
  enMora: AdminClient[] | null;
  clientePorUsuario: Map<string, AdminClient>;
  /** Los dueños con la baja programada: no cuentan en los vencimientos a 7 días (igual que en «Qué atender hoy»). */
  conBaja: ReadonlySet<string>;
  diasVencimientos: DiasVencimientos;
  onDiasVencimientos: (dias: DiasVencimientos) => void;
}) {
  const [pagar, setPagar] = useState<AdminClient | null>(null);
  const mesActual = overview.today.slice(0, 7);
  const meses = [...mesesConMovimiento(overview.months)].reverse();
  const nombre = (userId: string) => nombrePorUsuario.get(userId) ?? `Usuario ${userId.slice(0, 8)}`;

  const columnasMeses: ColumnaTabla<AdminMonth>[] = [
    {
      id: "mes",
      header: "Mes",
      align: "left",
      cell: (m) => (m.month === mesActual ? `${monthLabel(m.month)} (en curso)` : monthLabel(m.month)),
      sortValue: (m) => m.month,
    },
    { id: "plan", header: "Cobrado plan", cell: (m) => formatSoles(m.collectedPlan), sortValue: (m) => m.collectedPlan },
    { id: "otros", header: "Otros cobros", cell: (m) => formatSoles(m.collectedOther), sortValue: (m) => m.collectedOther },
    { id: "nuevos", header: "Nuevos", cell: (m) => cuentaYMonto(m.newCustomers, m.newAmount), sortValue: (m) => m.newCustomers },
    { id: "renovaron", header: "Renovaron", cell: (m) => cuentaYMonto(m.renewed, m.renewedAmount), sortValue: (m) => m.renewed },
    { id: "volvieron", header: "Volvieron", cell: (m) => cuentaYMonto(m.returned, m.returnedAmount), sortValue: (m) => m.returned },
    { id: "bajas", header: "Bajas (por mes)", cell: (m) => cuentaYMonto(m.lost, m.lostAmount), sortValue: (m) => m.lost },
    { id: "rechazados", header: "Rechazados", cell: (m) => cuentaYMonto(m.failed, m.failedAmount), sortValue: (m) => m.failed },
    { id: "mrr", header: "MRR al cierre", cell: (m) => formatSoles(m.closingMrr), sortValue: (m) => m.closingMrr },
    { id: "clientes", header: "Clientes al cierre", cell: (m) => formatNumber(m.closingCustomers), sortValue: (m) => m.closingCustomers },
  ];

  const columnasVencen: ColumnaTabla<AdminExpiring>[] = [
    { id: "empresa", header: "Empresa", align: "left", cell: (e) => nombre(e.userId), sortValue: (e) => nombre(e.userId) },
    { id: "plan", header: "Plan", align: "left", cell: (e) => e.plan ?? "—", sortValue: (e) => e.plan },
    { id: "pago", header: "Pago", align: "left", cell: (e) => gatewayLabel(e.gateway), sortValue: (e) => e.gateway },
    { id: "vence", header: "Vence", cell: (e) => diaCorto(e.endDate), sortValue: (e) => e.endDate },
    { id: "monto", header: "Monto", cell: (e) => formatSoles(e.amount), sortValue: (e) => e.amount },
    { id: "cobro", header: "Cobro", align: "left", cell: comoSeCobra, sortValue: comoSeCobra },
    {
      id: "accion",
      header: "",
      align: "right",
      cell: (e) => {
        const cliente = e.gateway === "MANUAL" && !e.scheduled ? clientePorUsuario.get(e.userId) : undefined;
        if (!cliente?.subscriptionId) return null;
        return (
          <button
            type="button"
            onClick={(ev) => {
              ev.stopPropagation();
              setPagar(cliente);
            }}
            className="whitespace-nowrap rounded-lg border border-pc-border px-2 py-1 text-[12px] font-semibold outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary"
          >
            Registrar pago
          </button>
        );
      },
    },
  ];

  const columnasMora: ColumnaTabla<AdminClient>[] = [
    { id: "empresa", header: "Empresa", align: "left", cell: (c) => nombre(c.userId), sortValue: (c) => nombre(c.userId) },
    { id: "plan", header: "Plan", align: "left", cell: (c) => c.plan ?? "—", sortValue: (c) => c.plan },
    { id: "pago", header: "Pago", align: "left", cell: (c) => gatewayLabel(c.gateway), sortValue: (c) => c.gateway },
    { id: "debe", header: "Debe", cell: (c) => formatSoles(c.nextAmount), sortValue: (c) => c.nextAmount },
    { id: "vencio", header: "Venció", cell: (c) => diaCorto(c.endDate), sortValue: (c) => c.endDate },
    { id: "rechazo", header: "Último rechazo", cell: (c) => diaCorto(c.lastFailedAt), sortValue: (c) => c.lastFailedAt },
  ];

  const { mrr, projection } = overview;
  const conShopify = overview.payingByGateway.some((g) => g.gateway === "SHOPIFY");
  const vencimientos = (diasVencimientos === 7 ? vencenEn(overview.expiring, overview.today, 7, conBaja) : [...overview.expiring]).sort(
    (a, b) => a.endDate.localeCompare(b.endDate),
  );
  const exportarVencimientos = () =>
    descargarTabla({
      titulo: "Superadmin - Vencimientos",
      filtros: [["Desde", overview.today], ["Días", String(diasVencimientos)]],
      hoja: "Vencimientos",
      columnas: [
        { header: "Empresa", key: "empresa", width: 32 },
        { header: "Plan", key: "plan", width: 14 },
        { header: "Pago", key: "pago", width: 10 },
        { header: "Vence", key: "vence", width: 12 },
        { header: "Monto", key: "monto", width: 12, numFmt: MONEY },
        { header: "Cobro", key: "cobro", width: 18 },
      ],
      filas: vencimientos.map((e) => ({
        empresa: nombre(e.userId),
        plan: e.plan ?? "",
        pago: gatewayLabel(e.gateway),
        vence: e.endDate,
        monto: e.amount,
        cobro: comoSeCobra(e),
      })),
    });

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <SuperKpi label="MRR" value={formatSoles(mrr.total)} meta={{ actual: mrr.total, objetivo: overview.goals.mrr, formato: formatSoles }} />
        <SuperKpi label="ARR" value={formatSoles(overview.arr)} sub="MRR × 12" definicion={DEF_ARR} />
        <SuperKpi
          label="NRR (3 meses)"
          value={porcentaje(overview.nrr3m)}
          sub={overview.nrr3m === null ? "sin meses cerrados con MRR al inicio" : "promedio de los 3 últimos meses cerrados"}
          definicion={DEF_NRR}
        />
        <SuperKpi label="Planes" value={formatSoles(mrr.plans)} sub="precio del plan llevado a mes" />
        <SuperKpi label="Add-ons" value={formatSoles(mrr.addOns)} sub="vigentes y con cobro" />
        <SuperKpi label="RUC extra" value={formatSoles(mrr.extraRuc)} sub="con suscripción propia en Flow" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Texto a revisar (Octa): lo automático suma lo que cobran solas Flow y Shopify. */}
        <Tarjeta titulo={`Proyección de ${monthName(mesActual)}`} subtitulo="Lo cobrado más lo que Flow y Shopify cobran solos en lo que queda del mes">
          <div className="space-y-1.5 text-[13px]">
            <Linea label="Cobrado hasta hoy" valor={projection.collected} />
            {/* Texto a revisar (Octa) */}
            <Linea label="+ Cobros automáticos de Flow y Shopify" valor={projection.automatic} />
            <Linea label="= Proyección" valor={projection.total} fuerte />
            <p className="pt-2 text-[12px] text-pc-text-muted">Aparte, sin sumar:</p>
            <Linea label="Manuales por cobrar" valor={projection.manualToCollect} />
            <Linea label="Renovación apagada" valor={projection.renewalOff} />
          </div>
        </Tarjeta>
        <Tarjeta
          titulo="Por plan"
          acciones={
            <BotonExcel
              onClick={() =>
                void descargarTabla({
                  titulo: "Superadmin - MRR por plan",
                  filtros: [["Fecha", overview.today]],
                  hoja: "Por plan",
                  columnas: [
                    { header: "Plan", key: "plan", width: 20 },
                    { header: "Clientes", key: "clientes", width: 10 },
                    { header: "S/ por mes", key: "mrr", width: 14, numFmt: MONEY },
                  ],
                  filas: overview.byPlan.map((p) => ({ plan: p.plan, clientes: p.customers, mrr: p.mrr })),
                })
              }
            />
          }
        >
          <AdminTable
            caption="MRR por plan"
            rows={overview.byPlan}
            getRowKey={(p) => p.plan}
            columns={[
              { id: "plan", header: "Plan", align: "left", cell: (p) => p.plan, sortValue: (p) => p.plan },
              { id: "clientes", header: "Clientes", cell: (p) => formatNumber(p.customers), sortValue: (p) => p.customers },
              { id: "mrr", header: "S/ por mes", cell: (p) => formatSoles(p.mrr), sortValue: (p) => p.mrr },
            ]}
            emptyMessage="Nadie paga hoy"
          />
        </Tarjeta>
        <Tarjeta
          titulo="Por pasarela"
          acciones={
            <BotonExcel
              onClick={() =>
                void descargarTabla({
                  titulo: "Superadmin - MRR por pasarela",
                  filtros: [["Fecha", overview.today]],
                  hoja: "Por pasarela",
                  columnas: [
                    { header: "Pasarela", key: "pasarela", width: 16 },
                    { header: "Clientes", key: "clientes", width: 10 },
                    { header: "S/ por mes", key: "mrr", width: 14, numFmt: MONEY },
                  ],
                  filas: overview.payingByGateway.map((g) => ({ pasarela: gatewayLabel(g.gateway), clientes: g.customers, mrr: g.mrr })),
                })
              }
            />
          }
        >
          <AdminTable
            caption="MRR por pasarela"
            rows={overview.payingByGateway}
            getRowKey={(g) => g.gateway}
            columns={[
              { id: "pasarela", header: "Pasarela", align: "left", cell: (g) => gatewayLabel(g.gateway), sortValue: (g) => g.gateway },
              { id: "clientes", header: "Clientes", cell: (g) => formatNumber(g.customers), sortValue: (g) => g.customers },
              { id: "mrr", header: "S/ por mes", cell: (g) => formatSoles(g.mrr), sortValue: (g) => g.mrr },
            ]}
            emptyMessage="Nadie paga hoy"
          />
          {conShopify && (
            // Texto a revisar (Octa)
            <p className="mt-3 text-xs text-pc-text-muted">
              Shopify cobra en dólares: acá se muestra en soles a S/ 3.471 por US$.
            </p>
          )}
        </Tarjeta>
      </div>

      <CascadaMrr overview={overview} />

      <Tarjeta
        titulo="Movimiento mensual"
        subtitulo="Cobrado y movimiento de clientes. Nuevos, renovaron y volvieron: monto cobrado. Bajas: lo que se deja de cobrar por mes."
        acciones={
          <BotonExcel
            onClick={() =>
              void descargarTabla({
                titulo: "Superadmin - Movimiento mensual",
                filtros: [["Fecha", overview.today]],
                hoja: "Meses",
                columnas: [
                  { header: "Mes", key: "mes", width: 12 },
                  { header: "Cobrado plan", key: "plan", width: 14, numFmt: MONEY },
                  { header: "Otros cobros", key: "otros", width: 14, numFmt: MONEY },
                  { header: "Nuevos", key: "nuevos", width: 10 },
                  { header: "Nuevos S/", key: "nuevosMonto", width: 12, numFmt: MONEY },
                  { header: "Renovaron", key: "renovaron", width: 10 },
                  { header: "Renovaron S/", key: "renovaronMonto", width: 12, numFmt: MONEY },
                  { header: "Volvieron", key: "volvieron", width: 10 },
                  { header: "Volvieron S/", key: "volvieronMonto", width: 12, numFmt: MONEY },
                  { header: "Bajas", key: "bajas", width: 10 },
                  { header: "Bajas S/ por mes", key: "bajasMonto", width: 14, numFmt: MONEY },
                  { header: "Rechazados", key: "rechazados", width: 10 },
                  { header: "Rechazados S/", key: "rechazadosMonto", width: 12, numFmt: MONEY },
                  { header: "MRR al cierre", key: "mrr", width: 14, numFmt: MONEY },
                  { header: "Clientes al cierre", key: "clientes", width: 14 },
                ],
                filas: meses.map((m) => ({
                  mes: m.month,
                  plan: m.collectedPlan,
                  otros: m.collectedOther,
                  nuevos: m.newCustomers,
                  nuevosMonto: m.newAmount,
                  renovaron: m.renewed,
                  renovaronMonto: m.renewedAmount,
                  volvieron: m.returned,
                  volvieronMonto: m.returnedAmount,
                  bajas: m.lost,
                  bajasMonto: m.lostAmount,
                  rechazados: m.failed,
                  rechazadosMonto: m.failedAmount,
                  mrr: m.closingMrr,
                  clientes: m.closingCustomers,
                })),
              })
            }
          />
        }
      >
        <AdminTable
          caption="Movimiento por mes"
          rows={meses}
          getRowKey={(m) => m.month}
          columns={columnasMeses}
          emptyMessage="Todavía no hay pagos registrados"
          pageSize={10}
          itemName="meses"
        />
      </Tarjeta>

      <Tarjeta
        id="vencimientos"
        titulo="Vencimientos"
        subtitulo={diasVencimientos === 7 ? "Próximos 7 días, sin las bajas programadas" : "Próximos 30 días"}
        acciones={
          <div className="flex items-center gap-2">
            <div role="group" aria-label="Días a mirar" className="flex gap-1">
              {([7, 30] as const).map((dias) => (
                <button
                  key={dias}
                  type="button"
                  aria-pressed={diasVencimientos === dias}
                  onClick={() => onDiasVencimientos(dias)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-[12px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-pc-primary",
                    diasVencimientos === dias
                      ? "border-pc-primary bg-pc-primary text-white"
                      : "border-pc-border bg-pc-card text-pc-text hover:border-pc-primary",
                  )}
                >
                  {`${dias} días`}
                </button>
              ))}
            </div>
            <BotonExcel onClick={() => void exportarVencimientos()} />
          </div>
        }
      >
        <AdminTable
          caption={`Vencimientos de los próximos ${diasVencimientos} días`}
          pageSize={10}
          itemName="vencimientos"
          rows={vencimientos}
          getRowKey={(e) => e.subscriptionId}
          columns={columnasVencen}
          emptyMessage={`Nada vence en los próximos ${diasVencimientos} días`}
        />
      </Tarjeta>

      <Tarjeta
        titulo="En mora"
        subtitulo={`${formatNumber(overview.overdue.customers)} ${overview.overdue.customers === 1 ? "cliente" : "clientes"} · ${formatSoles(overview.overdue.amount)}`}
        acciones={
          enMora && (
            <BotonExcel
              onClick={() =>
                void descargarTabla({
                  titulo: "Superadmin - Mora",
                  filtros: [["Fecha", overview.today]],
                  hoja: "Mora",
                  columnas: [
                    { header: "Empresa", key: "empresa", width: 32 },
                    { header: "Plan", key: "plan", width: 14 },
                    { header: "Pago", key: "pago", width: 10 },
                    { header: "Debe", key: "debe", width: 12, numFmt: MONEY },
                    { header: "Venció", key: "vencio", width: 12 },
                    { header: "Último rechazo", key: "rechazo", width: 14 },
                  ],
                  filas: enMora.map((c) => ({
                    empresa: nombre(c.userId),
                    plan: c.plan ?? "",
                    pago: gatewayLabel(c.gateway),
                    debe: c.nextAmount,
                    vencio: c.endDate ?? "",
                    rechazo: c.lastFailedAt?.slice(0, 10) ?? "",
                  })),
                })
              }
            />
          )
        }
      >
        {enMora ? (
          <AdminTable
            caption="Clientes en mora"
            rows={enMora}
            getRowKey={(c) => c.userId}
            columns={columnasMora}
            emptyMessage="Nadie está en mora"
            pageSize={10}
            itemName="clientes"
          />
        ) : (
          <p className="text-pc-text-muted">sin datos de clientes</p>
        )}
      </Tarjeta>
      {pagar && <RegistrarPagoDialog client={pagar} onClose={() => setPagar(null)} />}
    </div>
  );
}

export function IngresosView() {
  const { valores, cambiar } = useFiltrosUrl(["dias"] as const, { ruta: "/superadmin/ingresos" });
  const diasVencimientos: DiasVencimientos = valores.dias === "7" ? 7 : 30;
  const overview = useAdminOverview();
  const clients = useAdminClients();
  const companies = useSuperadminCompanies();
  const users = useUsersSummary();

  // El nombre de cada dueño: el de su (primera) empresa o, sin empresa, el suyo.
  const nombrePorUsuario = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const c of companies.data ?? []) if (c.userId && !mapa.has(c.userId)) mapa.set(c.userId, c.name);
    for (const u of users.data ?? []) if (!mapa.has(u.id)) mapa.set(u.id, fullName(u));
    return mapa;
  }, [companies.data, users.data]);
  const conBaja = useMemo(() => usuariosConBaja(clients.data?.clients ?? []), [clients.data]);

  // La ficha de cada dueño: la de su (primera) empresa o, sin empresa, la suya (`user:<id>`), como en Clientes.
  const empresaPorUsuario = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const c of companies.data ?? []) if (c.userId && !mapa.has(c.userId)) mapa.set(c.userId, c.id);
    return mapa;
  }, [companies.data]);
  const clienteDe: ClienteDe = (userId, companyId) => {
    const empresa = companyId ?? (userId ? empresaPorUsuario.get(userId) : undefined) ?? null;
    const nombreEmpresa = companyId ? companies.data?.find((c) => c.id === companyId)?.name : undefined;
    return {
      nombre: nombreEmpresa ?? (userId ? (nombrePorUsuario.get(userId) ?? `Usuario ${userId.slice(0, 8)}`) : "—"),
      ficha: empresa ?? (userId ? `user:${userId}` : null),
    };
  };

  const enMora = clients.data ? clients.data.clients.filter((c) => c.state === "OVERDUE") : null;
  const clientePorUsuario = useMemo(() => new Map((clients.data?.clients ?? []).map((c) => [c.userId, c])), [clients.data]);

  return (
    <div className="space-y-5">
      <Bloque query={overview} nombre="suscripciones" variante="kpis">
        {(data) => (
          <Contenido
            overview={data}
            nombrePorUsuario={nombrePorUsuario}
            enMora={enMora}
            clientePorUsuario={clientePorUsuario}
            conBaja={conBaja}
            diasVencimientos={diasVencimientos}
            onDiasVencimientos={(dias) => cambiar({ dias: dias === 7 ? "7" : null })}
          />
        )}
      </Bloque>
      {/* Aparte del bloque de suscripciones: cada una carga y falla sola. */}
      <FacturasRed enMora={overview.data?.overdue} clienteDe={clienteDe} />
      <CobranzaDeHoy clienteDe={clienteDe} />
      <Cohortes />
      <IngresosIntegraciones />
    </div>
  );
}

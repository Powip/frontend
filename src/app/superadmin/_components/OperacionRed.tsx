"use client";

import Link from "next/link";
import { type ReactNode, useMemo } from "react";
import { AdminTable, type ColumnaTabla } from "@/app/administracion/_components/ui";
import { formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { useAdminInsights, usePlatformCod, usePlatformFraud } from "@/hooks/useSuperadminData";
import { diaCorto, horaLima } from "@/lib/superadmin/fechas";
import { porcentaje } from "@/lib/superadmin/formato";
import { hrefPerfil } from "@/lib/superadmin/perfil";
import type { CodDeCourier, CodDeEmpresa, FraudThresholds, PlatformCod, PlatformFraud } from "@/lib/superadmin/types";
import { Bloque, Definicion, FranjaFuente } from "./ui";

// FEAT-37 T5-6 — Operación de red en Integraciones (tanda-5-diseno §7, D5-15 y D5-16): «COD de la red» y «Señales de
// riesgo de la red». Los números y los motivos llegan armados de ms-ventas: acá solo se ubican. El nombre de cada empresa
// sale de las filas de `admin/insights`; sin ellas se muestra el comienzo del id. Los teléfonos se muestran tal como
// llegan (enmascarados): el navegador nunca recibe uno entero.

type NombreDe = (companyId: string) => string;

const DEF_COD =
  "Saldo contra entrega que el comprador todavía tiene que pagar, en los pedidos de la ventana de toda la red: en tránsito (despachados y sin entregar), entregado sin cobrar (con lo que lleva más días aparte) y adelantos pendientes. No es el «COD pendiente» de Liquidaciones, que descuenta la tarifa del courier: los dos números no coinciden.";

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

function Tarjeta({ titulo, subtitulo, definicion, extra, children }: { titulo: string; subtitulo?: string; definicion?: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="min-w-0 rounded-2xl border border-pc-border bg-pc-card p-4 shadow-[0_1px_2px_rgba(16,32,42,0.04)] sm:p-5">
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-pc-text">
          {titulo}
          {definicion && <Definicion termino={titulo}>{definicion}</Definicion>}
        </h3>
        {subtitulo && <p className="text-xs text-pc-text-muted">{subtitulo}</p>}
        {extra && <span className="ml-auto text-xs text-pc-text-muted">{extra}</span>}
      </header>
      {children}
    </section>
  );
}

function Empresa({ companyId, nombreDe }: { companyId: string; nombreDe: NombreDe }) {
  return (
    <Link
      href={hrefPerfil(companyId)}
      className="font-semibold text-pc-primary underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary"
    >
      {nombreDe(companyId)}
    </Link>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// COD de la red
// ---------------------------------------------------------------------------------------------------------------

/** El monto y, debajo, cuántos pedidos lo forman. */
function Saldo({ monto, pedidos }: { monto: number; pedidos?: number }) {
  return (
    <span className="inline-flex flex-col items-end tabular-nums">
      <span>{formatSolesDecimales(monto)}</span>
      {pedidos !== undefined && pedidos > 0 && <span className="text-[11px] text-pc-text-muted">{`${pedidos} ${plural(pedidos, "pedido", "pedidos")}`}</span>}
    </span>
  );
}

function Total({ etiqueta, monto, sub, fuerte }: { etiqueta: string; monto: number; sub?: string; fuerte?: boolean }) {
  return (
    <div role="group" aria-label={etiqueta} className="rounded-xl bg-pc-bg px-3 py-2">
      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-pc-text-muted">{etiqueta}</p>
      <p className={`tabular-nums text-pc-text ${fuerte ? "text-xl font-bold" : "text-lg font-semibold"}`}>{formatSolesDecimales(monto)}</p>
      {sub && <p className="text-[12px] text-pc-text-muted">{sub}</p>}
    </div>
  );
}

function ContenidoCod({ cod, nombreDe }: { cod: PlatformCod; nombreDe: NombreDe }) {
  const masDe = `Más de ${cod.thresholds.staleDays} días`;
  const columnasEmpresas: ColumnaTabla<CodDeEmpresa>[] = [
    { id: "empresa", header: "Empresa", align: "left", cell: (f) => <Empresa companyId={f.companyId} nombreDe={nombreDe} />, sortValue: (f) => nombreDe(f.companyId) },
    { id: "transito", header: "En tránsito", cell: (f) => <Saldo monto={f.inTransit} pedidos={f.inTransitOrders} />, sortValue: (f) => f.inTransit },
    {
      id: "entregado",
      header: "Entregado sin cobrar",
      cell: (f) => <Saldo monto={f.deliveredUnpaid} pedidos={f.deliveredUnpaidOrders} />,
      sortValue: (f) => f.deliveredUnpaid,
    },
    {
      id: "viejo",
      header: masDe,
      cell: (f) => <Saldo monto={f.deliveredUnpaidOver14d} pedidos={f.deliveredUnpaidOver14dOrders} />,
      sortValue: (f) => f.deliveredUnpaidOver14d,
    },
    { id: "adelantos", header: "Adelantos", cell: (f) => <Saldo monto={f.advances} pedidos={f.advanceOrders} />, sortValue: (f) => f.advances },
    {
      id: "porCobrar",
      header: "COD sin cobrar",
      cell: (f) => <span className="font-bold tabular-nums">{formatSolesDecimales(f.outstanding)}</span>,
      sortValue: (f) => f.outstanding,
    },
  ];
  const columnasCouriers: ColumnaTabla<CodDeCourier>[] = [
    { id: "courier", header: "Courier", align: "left", cell: (f) => <span className="font-semibold">{f.label}</span>, sortValue: (f) => f.label },
    { id: "transito", header: "En tránsito", cell: (f) => <Saldo monto={f.inTransit} pedidos={f.inTransitOrders} />, sortValue: (f) => f.inTransit },
    {
      id: "entregado",
      header: "Entregado sin cobrar",
      cell: (f) => <Saldo monto={f.deliveredUnpaid} pedidos={f.deliveredUnpaidOrders} />,
      sortValue: (f) => f.deliveredUnpaid,
    },
    {
      id: "viejo",
      header: masDe,
      cell: (f) => <Saldo monto={f.deliveredUnpaidOver14d} pedidos={f.deliveredUnpaidOver14dOrders} />,
      sortValue: (f) => f.deliveredUnpaidOver14d,
    },
    {
      id: "porCobrar",
      header: "COD sin cobrar",
      cell: (f) => <span className="font-bold tabular-nums">{formatSolesDecimales(f.outstanding)}</span>,
      sortValue: (f) => f.outstanding,
    },
  ];
  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-3">
        <Total etiqueta="En tránsito" monto={cod.totals.inTransit} fuerte />
        <Total
          etiqueta="Entregado sin cobrar"
          monto={cod.totals.deliveredUnpaid}
          sub={`${masDe.toLowerCase()}: ${formatSolesDecimales(cod.totals.deliveredUnpaidOver14d)}`}
        />
        <Total etiqueta="Adelantos pendientes" monto={cod.totals.advances} />
      </div>
      <div className="space-y-1.5">
        <h4 className="text-[12px] font-semibold text-pc-text">Por empresa</h4>
        <AdminTable
          caption="COD por empresa"
          rows={cod.companies}
          getRowKey={(f) => f.companyId}
          columns={columnasEmpresas}
          emptyMessage="Ninguna empresa tiene saldo contra entrega por cobrar"
          pageSize={10}
          itemName="empresas"
        />
      </div>
      <div className="space-y-1.5">
        <h4 className="text-[12px] font-semibold text-pc-text">Por courier</h4>
        <AdminTable
          caption="COD por courier"
          rows={cod.couriers}
          getRowKey={(f) => f.key ?? "sin-courier"}
          columns={columnasCouriers}
          emptyMessage="Ningún courier tiene saldo contra entrega por cobrar"
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Señales de riesgo de la red
// ---------------------------------------------------------------------------------------------------------------

/** 0,4 → «40 %» (los umbrales son números redondos). */
const pctEntero = (fraccion: number) => `${Math.round(fraccion * 100)} %`;

function reglaF2(t: FraudThresholds, red: PlatformFraud["network"]): string {
  const mediana =
    red.medianDeliveryRate === null
      ? ""
      : ` (hoy ${porcentaje(red.medianDeliveryRate)}, sobre ${red.companiesMeasured} ${plural(red.companiesMeasured, "empresa medida", "empresas medidas")})`;
  return `${t.companyMinFinished} o más pedidos terminados en ${t.companyWindowDays} días y una entrega ${t.companyDeliveryGapPoints} puntos o más por debajo de la mediana de la red${mediana}, o un rechazo de ${pctEntero(t.companyMaxReturnRate)} o más.`;
}

const reglaF3 = (t: FraudThresholds) => `Pedidos que Shopify canceló como fraude en los últimos ${t.shopifyWindowDays} días, por empresa.`;

const reglaF1 = (t: FraudThresholds) =>
  `El mismo teléfono con ${t.crossCompanyMinRejections} o más rechazos en ${t.crossCompanyMinCompanies} o más empresas en ${t.crossCompanyWindowDays} días. El teléfono se ve enmascarado. Pedidos abiertos: creados en los últimos ${t.openOrdersWindowDays} días, ni entregados ni anulados.`;

function Regla({ titulo, regla, vacio, children }: { titulo: string; regla: string; vacio: string; children: ReactNode[] }) {
  return (
    <div className="py-2">
      <h4 className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-pc-text">
        {titulo}
        <Definicion termino={titulo}>{regla}</Definicion>
      </h4>
      {children.length === 0 ? (
        <p className="mt-0.5 text-[12.5px] text-pc-text-muted">{vacio}</p>
      ) : (
        <ul aria-label={titulo} className="mt-1 space-y-1 text-[12.5px]">
          {children}
        </ul>
      )}
    </div>
  );
}

function ContenidoFraude({ fraude, nombreDe }: { fraude: PlatformFraud; nombreDe: NombreDe }) {
  const t = fraude.thresholds;
  const cruce = fraude.crossCompany;
  return (
    <div className="divide-y divide-pc-border-soft">
      <Regla
        titulo="Empresas con rechazo fuera de lo normal"
        regla={reglaF2(t, fraude.network)}
        vacio={`Ninguna en los últimos ${fraude.companyRejections.window.days} días.`}
      >
        {fraude.companyRejections.rows.map((f) => (
          <li key={f.companyId}>
            <Empresa companyId={f.companyId} nombreDe={nombreDe} />
            <span className="text-pc-text-muted">{` · ${f.reason}`}</span>
          </li>
        ))}
      </Regla>
      <Regla
        titulo="Cancelados por fraude en Shopify"
        regla={reglaF3(t)}
        vacio={`Ninguno en los últimos ${fraude.shopifyFraud.window.days} días.`}
      >
        {fraude.shopifyFraud.rows.map((f) => (
          <li key={f.companyId}>
            <Empresa companyId={f.companyId} nombreDe={nombreDe} />
            <span className="text-pc-text-muted">{` · ${f.reason}`}</span>
          </li>
        ))}
      </Regla>
      {cruce.enabled ? (
        <Regla titulo="Comprador que rechaza en varias empresas" regla={reglaF1(t)} vacio={`Ninguno en los últimos ${cruce.window.days} días.`}>
          {cruce.rows.map((f) => (
            <li key={`${f.maskedPhone}-${f.lastRejectionAt ?? ""}`}>
              <span className="font-mono font-semibold text-pc-text">{f.maskedPhone}</span>
              <span className="text-pc-text-muted">{` · ${f.reason}`}</span>
              {f.openOrders.length > 0 && (
                <span className="block text-[11.5px] text-pc-text-muted">
                  {`Abiertos: ${f.openOrders.map((o) => `${o.orderNumber ?? "sin número"} (${nombreDe(o.companyId)}, ${o.status}, ${diaCorto(o.createdAt, true)})`).join(" · ")}${
                    f.openOrdersCount > f.openOrders.length ? ` y ${f.openOrdersCount - f.openOrders.length} más` : ""
                  }`}
                </span>
              )}
            </li>
          ))}
        </Regla>
      ) : (
        <p className="py-2 text-[12.5px] text-pc-text-soft">Comprador que rechaza en varias empresas: apagado (FRAUD_CROSS_COMPANY_ENABLED)</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Las dos tarjetas
// ---------------------------------------------------------------------------------------------------------------

/** «COD de la red» y «Señales de riesgo de la red». Cada una carga y falla sola; sin insights, los nombres son el id. */
export function OperacionRed() {
  const cod = usePlatformCod();
  const fraude = usePlatformFraud();
  const insights = useAdminInsights();

  const nombres = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const r of insights.data?.rows ?? []) if (r.companyId && !mapa.has(r.companyId)) mapa.set(r.companyId, r.name);
    return mapa;
  }, [insights.data]);
  const nombreDe: NombreDe = (companyId) => nombres.get(companyId) ?? `Empresa ${companyId.slice(0, 8)}`;

  return (
    <div className="space-y-5">
      {insights.isError && (
        <FranjaFuente
          nombre="los nombres de las empresas (se ve el comienzo de su id)"
          error={insights.error}
          onReintentar={() => void insights.refetch()}
          reintentando={insights.isFetching}
        />
      )}
      <Tarjeta
        titulo="COD de la red"
        definicion={DEF_COD}
        subtitulo={cod.data ? `Pedidos de los últimos ${cod.data.window.days} días (del ${diaCorto(cod.data.window.from, true)} al ${diaCorto(cod.data.window.to, true)})` : undefined}
        extra={cod.data ? `actualizado ${horaLima(new Date(cod.data.generatedAt))}` : undefined}
      >
        <Bloque query={cod} nombre="el COD de la red" variante="tabla">
          {(data) => <ContenidoCod cod={data} nombreDe={nombreDe} />}
        </Bloque>
      </Tarjeta>
      <Tarjeta
        titulo="Señales de riesgo de la red"
        subtitulo="Una lista por regla, con su motivo. Solo las ve el superadmin: a ninguna empresa se le muestra nada."
        extra={fraude.data ? `actualizado ${horaLima(new Date(fraude.data.generatedAt))}` : undefined}
      >
        <Bloque query={fraude} nombre="las señales de riesgo" variante="tabla">
          {(data) => <ContenidoFraude fraude={data} nombreDe={nombreDe} />}
        </Bloque>
      </Tarjeta>
    </div>
  );
}

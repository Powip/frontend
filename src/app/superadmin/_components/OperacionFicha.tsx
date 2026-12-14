"use client";

import type { ReactNode } from "react";
import { formatNumber, formatSoles, formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { useCompanyProfile, useComprobantesEmpresa } from "@/hooks/useSuperadminData";
import type { ComprobanteReciente, ComprobantesEmpresa, ComprobantesPorTipo } from "@/lib/server/plataforma";
import { diaCorto } from "@/lib/superadmin/fechas";
import { conDecimales, dolares, porcentaje } from "@/lib/superadmin/formato";
import type { CompanyProfile } from "@/lib/superadmin/types";
import { Dato, Seccion } from "./fichaUi";
import { Definicion, FranjaFuente, Pastilla, Tarjeta, textoDelServidor } from "./ui";

// FEAT-37 T5-4 — Perfil 360 (tanda-5-diseno §6, D5-12 a D5-14): la operación de 30 días de la empresa. Los números llegan
// calculados de ms-ventas (`summary/company/:id/profile`) y de ms-sunat (por el BFF, `?parte=comprobantes`): acá no se
// calcula ninguna tasa. Cada fuente carga y falla sola. T6-2a: cada bloque es una pieza que va en su pestaña del Perfil 360
// y pide su fuente al montarse (las de ventas comparten una sola lectura).

const SIN_DATO = "—";

const DEF = {
  ticket:
    "Ticket bruto: GMV ÷ pedidos, como el monitor de integraciones. No coincide con el ticket neto del panel del cliente, que descuenta lo anulado y lo devuelto.",
  entrega:
    "Entregados ÷ terminados (entregados + rechazados) de los pedidos creados en la ventana. Los que van en camino no cuentan. Es la misma regla que el panel del cliente.",
  devolucion: "Rechazados ÷ terminados (entregados + rechazados) de los pedidos creados en la ventana.",
  sinTerminados: "Sin pedidos terminados (entregados o rechazados) en la ventana: no hay sobre qué calcular la tasa.",
  cod: "Saldo contra entrega todavía por cobrar de los pedidos de la ventana del COD. En tránsito: despachados que todavía no se entregaron. Entregado sin cobrar: entregados con saldo. Adelantos: lo que se pidió adelantado y sigue pendiente.",
  neto: "Facturas + boletas + notas de débito − notas de crédito, aceptadas por SUNAT. Soles y dólares por separado: nunca se suman.",
} as const;

/** Una tasa: «—» con el «?» que dice por qué cuando no hay pedidos terminados. */
function Tasa({ valor, termino }: { valor: number | null; termino: string }) {
  if (valor === null) {
    return (
      <span className="inline-flex items-center gap-1 text-pc-text-muted">
        {SIN_DATO}
        <Definicion termino={termino}>{DEF.sinTerminados}</Definicion>
      </span>
    );
  }
  return <>{porcentaje(valor)}</>;
}

const conTip = (texto: string, definicion: string): ReactNode => (
  <span className="inline-flex items-center gap-1">
    {texto}
    <Definicion termino={texto}>{definicion}</Definicion>
  </span>
);

function Subtitulo({ children }: { children: ReactNode }) {
  return <h4 className="pt-1 text-[12px] font-semibold text-pc-text">{children}</h4>;
}

type ConsultaPerfil = ReturnType<typeof useCompanyProfile>;

/** Mientras no llega el perfil de ventas: su franja (con Reintentar) o «Cargando las ventas…». */
function SinPerfil({ perfil }: { perfil: ConsultaPerfil }) {
  if (perfil.isError) {
    return (
      <FranjaFuente
        nombre="las ventas de la empresa"
        error={perfil.error}
        onReintentar={() => void perfil.refetch()}
        reintentando={perfil.isFetching}
      />
    );
  }
  return <p className="text-[13px] text-pc-text-muted">Cargando las ventas…</p>;
}

/**
 * Cada pieza de ventas pide el perfil de la empresa (una sola lectura compartida: misma clave) y lo pinta; mientras no llega
 * o si falla, dice lo de siempre.
 */
function ConPerfil({ perfil, children }: { perfil: ConsultaPerfil; children: (perfil: CompanyProfile) => ReactNode }) {
  if (perfil.isError || !perfil.data) return <SinPerfil perfil={perfil} />;
  return <>{children(perfil.data)}</>;
}

const ventanaDe = (perfil: CompanyProfile | undefined): string | undefined =>
  perfil ? `del ${diaCorto(perfil.window.from, true)} al ${diaCorto(perfil.window.to, true)}` : undefined;

/** «Ventas (30 días)»: GMV, pedidos y por día, y ticket bruto, tal como llegan de ms-ventas. */
export function PerfilVentas({ companyId }: { companyId: string }) {
  const perfil = useCompanyProfile(companyId);
  return (
    <Tarjeta titulo="Ventas (30 días)" subtitulo={perfil.isError ? undefined : ventanaDe(perfil.data)}>
      <ConPerfil perfil={perfil}>
        {(p) => (
          <dl className="space-y-1">
            <Dato label="GMV">{formatSoles(p.gmv)}</Dato>
            <Dato label="Pedidos">{`${formatNumber(p.orders)} · ${conDecimales(p.perDay)} por día`}</Dato>
            <Dato label={conTip("Ticket", DEF.ticket)}>{p.ticket === null ? SIN_DATO : formatSolesDecimales(p.ticket)}</Dato>
          </dl>
        )}
      </ConPerfil>
    </Tarjeta>
  );
}

/** «Pedidos (30 días)»: terminados y en camino, tasa de entrega y de devolución (las calcula ms-ventas). */
export function PerfilPedidos({ companyId }: { companyId: string }) {
  const perfil = useCompanyProfile(companyId);
  return (
    <Tarjeta titulo="Pedidos (30 días)" subtitulo={perfil.isError ? undefined : ventanaDe(perfil.data)}>
      <ConPerfil perfil={perfil}>
        {(p) => (
          <dl className="space-y-1">
            <Dato label="Terminados y en camino">
              {`${formatNumber(p.delivered)} entregados · ${formatNumber(p.rejected)} rechazados · ${formatNumber(p.inTransit)} en camino`}
            </Dato>
            <Dato label={conTip("Tasa de entrega", DEF.entrega)}>
              <Tasa valor={p.deliveryRate} termino="Tasa de entrega sin dato" />
            </Dato>
            <Dato label={conTip("Tasa de devolución", DEF.devolucion)}>
              <Tasa valor={p.returnRate} termino="Tasa de devolución sin dato" />
            </Dato>
          </dl>
        )}
      </ConPerfil>
    </Tarjeta>
  );
}

/** El saldo contra entrega por cobrar de la empresa (en tránsito, entregado sin cobrar y adelantos). */
export function PerfilCod({ companyId }: { companyId: string }) {
  const perfil = useCompanyProfile(companyId);
  return (
    <Tarjeta titulo="Contra entrega (COD)">
      <ConPerfil perfil={perfil}>
        {(p) => (
          <div aria-label="Contra entrega" role="group" className="rounded-xl bg-pc-bg px-3 py-2">
            <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pc-text-muted">
              {`COD en tránsito (${p.cod.days} días)`}
              <Definicion termino="COD de la empresa">{DEF.cod}</Definicion>
            </p>
            <p className="text-xl font-bold tabular-nums text-pc-text">{formatSolesDecimales(p.cod.inTransit)}</p>
            <p className="text-[12px] text-pc-text-muted">{`Entregado sin cobrar ${formatSolesDecimales(p.cod.deliveredUnpaid)}`}</p>
            <p className="text-[12px] text-pc-text-muted">{`Adelantos ${formatSolesDecimales(p.cod.advances)}`}</p>
          </div>
        )}
      </ConPerfil>
    </Tarjeta>
  );
}

/** Los couriers con los que despachó la empresa en la ventana, con su tasa de entrega. */
export function PerfilCouriers({ companyId }: { companyId: string }) {
  const perfil = useCompanyProfile(companyId);
  return (
    <Tarjeta titulo="Couriers con los que despacha" subtitulo={perfil.isError ? undefined : ventanaDe(perfil.data)}>
      <ConPerfil perfil={perfil}>
        {(p) =>
          p.couriers.length === 0 ? (
            <p className="text-[13px] text-pc-text-muted">Sin envíos en la ventana.</p>
          ) : (
            <ul aria-label="Couriers de la empresa" className="space-y-1 text-[13px]">
              {p.couriers.map((c) => (
                <li key={c.key ?? "sin-courier"} className="flex flex-wrap justify-between gap-2">
                  <span className="font-medium text-pc-text">{c.label}</span>
                  <span className="inline-flex items-center gap-1 tabular-nums text-pc-text-muted">
                    {`${formatNumber(c.orders)} ${c.orders === 1 ? "pedido" : "pedidos"} · entrega `}
                    <Tasa valor={c.deliveryRate} termino={`Entrega de ${c.label} sin dato`} />
                  </span>
                </li>
              ))}
            </ul>
          )
        }
      </ConPerfil>
    </Tarjeta>
  );
}

/** Los productos más vendidos de la ventana y cuántos SKU distintos se vendieron. */
export function PerfilSkus({ companyId }: { companyId: string }) {
  const perfil = useCompanyProfile(companyId);
  return (
    <Tarjeta titulo="Productos más vendidos" subtitulo={perfil.isError ? undefined : ventanaDe(perfil.data)}>
      <ConPerfil perfil={perfil}>
        {(p) => (
          <div className="space-y-1">
            <Subtitulo>{`Top SKU · ${formatNumber(p.skusSold)} ${p.skusSold === 1 ? "SKU vendido" : "SKU vendidos"}`}</Subtitulo>
            {p.topSkus.length === 0 ? (
              <p className="text-[13px] text-pc-text-muted">Sin productos vendidos en la ventana.</p>
            ) : (
              <table className="w-full text-[12.5px]">
                <caption className="sr-only">Productos más vendidos</caption>
                <thead>
                  <tr className="text-left text-[11px] uppercase text-pc-text-muted">
                    <th scope="col" className="py-1 font-semibold">SKU</th>
                    <th scope="col" className="py-1 font-semibold">Producto</th>
                    <th scope="col" className="py-1 text-right font-semibold">Unid.</th>
                    <th scope="col" className="py-1 text-right font-semibold">Monto</th>
                  </tr>
                </thead>
                <tbody>
                  {p.topSkus.map((sku) => (
                    <tr key={sku.sku} className="border-t border-pc-border-soft">
                      <td className="py-1 font-mono text-[11.5px]">{sku.sku}</td>
                      <td className="py-1">{sku.name ?? SIN_DATO}</td>
                      <td className="py-1 text-right tabular-nums">{formatNumber(sku.units)}</td>
                      <td className="py-1 text-right tabular-nums">{formatSoles(sku.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </ConPerfil>
    </Tarjeta>
  );
}

const ESTADO_COMPROBANTE: Record<string, "ok" | "warn" | "bad" | "neutro"> = {
  aceptado: "ok",
  pendiente: "warn",
  rechazado: "bad",
  anulado: "neutro",
};

function montoEnSuMoneda(u: ComprobanteReciente): string {
  if (u.monto === null) return SIN_DATO;
  if (u.moneda === "USD") return dolares(u.monto);
  if (u.moneda === "PEN" || u.moneda === null) return formatSolesDecimales(u.monto);
  return `${u.moneda} ${u.monto.toFixed(2)}`;
}

/** Aceptado de un tipo: soles y dólares en líneas separadas; las guías no tienen monto («—»). */
function aceptadoDe(f: ComprobantesPorTipo): ReactNode {
  if (f.montoAceptado === null && f.montoAceptadoUsd === null) return SIN_DATO;
  return (
    <>
      <span className="block">{formatSolesDecimales(f.montoAceptado ?? 0)}</span>
      {!!f.montoAceptadoUsd && <span className="block">{dolares(f.montoAceptadoUsd)}</span>}
    </>
  );
}

function Comprobantes({ data }: { data: ComprobantesEmpresa }) {
  const conMovimiento = data.porTipo.filter((f) => f.emitidos > 0);
  const nombreDe = new Map(data.porTipo.map((f) => [f.tipo, f.nombre]));
  if (data.totales.emitidos === 0 && data.ultimos.length === 0) {
    return <p className="text-[13px] text-pc-text-muted">{`Sin comprobantes en los últimos ${data.days} días.`}</p>;
  }
  return (
    <div className="space-y-3">
      <table className="w-full text-[12.5px]">
        <caption className="sr-only">Comprobantes por tipo y estado</caption>
        <thead>
          <tr className="text-[11px] uppercase text-pc-text-muted">
            <th scope="col" className="py-1 text-left font-semibold">Tipo</th>
            <th scope="col" className="py-1 text-right font-semibold">Emitidos</th>
            <th scope="col" className="py-1 text-right font-semibold">Acept.</th>
            <th scope="col" className="py-1 text-right font-semibold">Pend.</th>
            <th scope="col" className="py-1 text-right font-semibold">Rech.</th>
            <th scope="col" className="py-1 text-right font-semibold">Anul.</th>
            <th scope="col" className="py-1 text-right font-semibold">Aceptado</th>
          </tr>
        </thead>
        <tbody>
          {conMovimiento.map((f) => (
            <tr key={f.tipo} className="border-t border-pc-border-soft">
              <th scope="row" className="py-1 text-left font-medium">{f.nombre}</th>
              <td className="py-1 text-right tabular-nums">{formatNumber(f.emitidos)}</td>
              <td className="py-1 text-right tabular-nums">{formatNumber(f.aceptados)}</td>
              <td className="py-1 text-right tabular-nums">{formatNumber(f.pendientes)}</td>
              <td className={`py-1 text-right tabular-nums ${f.rechazados > 0 ? "font-semibold text-pc-bad" : ""}`}>{formatNumber(f.rechazados)}</td>
              <td className="py-1 text-right tabular-nums">{formatNumber(f.anulados)}</td>
              <td className="py-1 text-right tabular-nums">{aceptadoDe(f)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="space-y-1">
        <Dato label={conTip("Aceptado neto", DEF.neto)}>
          <span className="tabular-nums">{formatSolesDecimales(data.totales.montoAceptadoNeto)}</span>
          {data.totales.montoAceptadoNetoUsd !== 0 && <span className="ml-2 tabular-nums">{dolares(data.totales.montoAceptadoNetoUsd)}</span>}
        </Dato>
      </dl>
      {data.ultimos.length > 0 && (
        <div className="space-y-1">
          <Subtitulo>Últimos comprobantes</Subtitulo>
          <ul aria-label="Últimos comprobantes" className="space-y-1 text-[12.5px]">
            {data.ultimos.map((u) => (
              <li key={`${u.tipo}-${u.serieNumero}`} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-mono text-[11.5px]">{u.serieNumero}</span>
                  <span className="text-pc-text-muted">{` · ${nombreDe.get(u.tipo) ?? u.tipo} · ${diaCorto(u.fecha, true)}`}</span>
                </span>
                <span className="inline-flex items-center gap-2 tabular-nums">
                  {montoEnSuMoneda(u)}
                  <Pastilla tono={ESTADO_COMPROBANTE[u.estado] ?? "neutro"}>{u.estado}</Pastilla>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** «Comprobantes SUNAT» de la empresa (ms-sunat por el BFF): por tipo y estado, el aceptado neto y los últimos. */
export function ComprobantesSunat({ companyId }: { companyId: string }) {
  const comprobantes = useComprobantesEmpresa(companyId);
  const sunatCaido = comprobantes.data !== undefined && !comprobantes.data.ok;
  return (
    <Tarjeta titulo="Comprobantes SUNAT" subtitulo={comprobantes.data?.ok ? `${comprobantes.data.data.days} días` : undefined}>
      {comprobantes.isError || sunatCaido ? (
        <FranjaFuente
          nombre="los comprobantes de SUNAT"
          error={comprobantes.isError ? comprobantes.error : undefined}
          detalle={comprobantes.isError ? textoDelServidor(comprobantes.error) : undefined}
          onReintentar={() => void comprobantes.refetch()}
          reintentando={comprobantes.isFetching}
        />
      ) : comprobantes.data?.ok ? (
        <Comprobantes data={comprobantes.data.data} />
      ) : (
        <p className="text-[13px] text-pc-text-muted">Cargando los comprobantes…</p>
      )}
    </Tarjeta>
  );
}

/**
 * «Operación (30 días)» del cajón de hoy, armada con las piezas del Perfil 360 (se borra en T6-2a A3). Mientras no llegan
 * las ventas se dice una sola vez; con ellas, cada pieza.
 */
export function OperacionFicha({ companyId }: { companyId: string }) {
  const perfil = useCompanyProfile(companyId);
  return (
    <Seccion titulo="Operación (30 días)" extra={perfil.isError ? undefined : ventanaDe(perfil.data)}>
      {perfil.data && !perfil.isError ? (
        <>
          <PerfilVentas companyId={companyId} />
          <PerfilPedidos companyId={companyId} />
          <PerfilCod companyId={companyId} />
          <PerfilCouriers companyId={companyId} />
          <PerfilSkus companyId={companyId} />
        </>
      ) : (
        <SinPerfil perfil={perfil} />
      )}
      <ComprobantesSunat companyId={companyId} />
    </Seccion>
  );
}

"use client";

import { useState } from "react";
import { Pagination } from "@/components/ui/pagination";
import { formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { usePaginas } from "@/hooks/usePaginas";
import { useAvisosCliente, useFacturasCliente } from "@/hooks/useSuperadminData";
import {
  ACLARACION_EN_FRASE,
  ACLARACION_NUMERO,
  conceptoFactura,
  estadoFactura,
  estadoSunat,
  medioFactura,
  modoCorto,
  modoSunat,
  sePuedeAnular,
  sePuedeEmitir,
  TEXTO_APAGADAS,
  textoEnvio,
  textoModoSunat,
} from "@/lib/superadmin/cobranza";
import { diaCorto } from "@/lib/superadmin/fechas";
import type { AdminClient, AvisoCobro, FacturaSaas } from "@/lib/superadmin/types";
import { AnularFacturaDialog, EmitirFacturaDialog } from "./acciones/CobranzaDialogs";
import { RegistrarPagoDialog } from "./acciones/RegistrarPagoDialog";
import { AccionesAviso, EstadoDelAviso } from "./avisosUi";
import { Seccion } from "./fichaUi";
import { Definicion, FranjaFuente, Pastilla } from "./ui";

// FEAT-37 T5-5 — en la ficha del cliente: «Facturación» (las facturas SaaS internas del dueño, con Anular, Registrar
// pago y, desde T5-5b, «Emitir en SUNAT») y «Avisos de cobro» (los recordatorios del ciclo actual). Todo llega calculado
// de ms-subscription: el estado (VENCIDA incluida), los montos con IGV, el estado SUNAT con su motivo, el modo SUNAT y
// los textos de cada aviso. Cada sección carga y falla sola.

const FACTURAS_POR_PAGINA = 10;
const SIN_FACTURAS: FacturaSaas[] = [];
const claveFactura = (f: FacturaSaas) => f.id;

const BOTON =
  "whitespace-nowrap rounded-lg border border-pc-border px-2 py-1 text-[12px] font-semibold outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary";

const periodo = (f: FacturaSaas) => (f.periodStart ? `${diaCorto(f.periodStart, true)} al ${diaCorto(f.periodEnd, true)}` : "—");

/**
 * La tabla de facturas del dueño. `pagable` es la suscripción MANUAL de la ficha a la que se le puede registrar un pago:
 * «Registrar pago» se ofrece solo en sus facturas pendientes o vencidas (abre el diálogo de siempre).
 */
export function FacturacionFicha({ userId, pagable }: { userId: string; pagable: AdminClient | null }) {
  const consulta = useFacturasCliente(userId);
  const facturas = consulta.data?.data ?? SIN_FACTURAS;
  const { pagina, totalPaginas, visibles, irA } = usePaginas(facturas, FACTURAS_POR_PAGINA, claveFactura);
  const [anulando, setAnulando] = useState<FacturaSaas | null>(null);
  const [emitiendo, setEmitiendo] = useState<FacturaSaas | null>(null);
  const [pagando, setPagando] = useState(false);

  const data = consulta.data;
  // T5-5b: el modo lo trae la lectura; sin el campo (backend sin T5-5b) es off y no se ofrece emitir.
  const modo = modoSunat(data?.sunatMode);
  const avisoModo = textoModoSunat(modo);
  const totales = data?.enabled && (data.totals.receivableCount > 0 || data.totals.overdueCount > 0) ? data.totals : null;
  const sePuedePagar = (f: FacturaSaas) =>
    !!pagable?.subscriptionId &&
    f.status === "PENDING" &&
    f.gateway === "MANUAL" &&
    f.subscriptionId === pagable.subscriptionId;

  return (
    <Seccion
      titulo="Facturación"
      extra={totales ? `por cobrar ${formatSolesDecimales(totales.receivable)} · vencido ${formatSolesDecimales(totales.overdue)}` : undefined}
    >
      {consulta.isError ? (
        <FranjaFuente nombre="las facturas" error={consulta.error} onReintentar={() => void consulta.refetch()} reintentando={consulta.isFetching} />
      ) : !data ? (
        <p className="text-pc-text-muted">Cargando facturas…</p>
      ) : !data.enabled ? (
        <p className="text-[12.5px] text-pc-text-soft">{TEXTO_APAGADAS}</p>
      ) : facturas.length === 0 ? (
        <p className="text-pc-text-muted">Sin facturas.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <caption className="sr-only">Facturas del cliente</caption>
              <thead>
                <tr className="text-left text-[11px] uppercase text-pc-text-muted">
                  <th scope="col" className="py-1 pr-2 font-semibold">
                    <span className="inline-flex items-center gap-1">
                      N.°<Definicion termino="N.°">{`${ACLARACION_NUMERO}.`}</Definicion>
                    </span>
                  </th>
                  <th scope="col" className="py-1 pr-2 font-semibold">Período</th>
                  <th scope="col" className="py-1 pr-2 font-semibold">Emisión</th>
                  <th scope="col" className="py-1 pr-2 font-semibold">Vence</th>
                  <th scope="col" className="py-1 pr-2 text-right font-semibold">Total</th>
                  <th scope="col" className="py-1 pr-2 text-right font-semibold">Base</th>
                  <th scope="col" className="py-1 pr-2 text-right font-semibold">IGV</th>
                  <th scope="col" className="py-1 pr-2 font-semibold">Estado</th>
                  <th scope="col" className="py-1 pr-2 font-semibold">Medio</th>
                  <th scope="col" className="py-1 pr-2 font-semibold">SUNAT</th>
                  <th scope="col" className="py-1 font-semibold">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((f) => {
                  const estado = estadoFactura(f);
                  const sunat = estadoSunat(f);
                  return (
                    <tr key={f.id} className="border-t border-pc-border-soft align-top">
                      <td className="whitespace-nowrap py-1.5 pr-2 tabular-nums">
                        {f.number}
                        <span className="block text-[11px] text-pc-text-muted">{conceptoFactura(f.kind)}</span>
                      </td>
                      <td className="whitespace-nowrap py-1.5 pr-2 tabular-nums">{periodo(f)}</td>
                      <td className="whitespace-nowrap py-1.5 pr-2 tabular-nums">{diaCorto(f.issuedOn, true)}</td>
                      <td className="whitespace-nowrap py-1.5 pr-2 tabular-nums">{diaCorto(f.dueOn, true)}</td>
                      <td className="whitespace-nowrap py-1.5 pr-2 text-right tabular-nums">{formatSolesDecimales(f.total)}</td>
                      <td className="whitespace-nowrap py-1.5 pr-2 text-right tabular-nums">{formatSolesDecimales(f.taxableBase)}</td>
                      <td className="whitespace-nowrap py-1.5 pr-2 text-right tabular-nums">{formatSolesDecimales(f.igv)}</td>
                      <td className="py-1.5 pr-2">
                        <Pastilla tono={estado.tono}>{estado.texto}</Pastilla>
                        {f.state === "OVERDUE" && f.daysOverdue !== null && (
                          <span className="block text-[11px] text-pc-bad">{f.daysOverdue === 1 ? "1 día de atraso" : `${f.daysOverdue} días de atraso`}</span>
                        )}
                        {f.state === "VOID" && f.voidReason && <span className="block text-[11px] text-pc-text-muted">{f.voidReason}</span>}
                      </td>
                      <td className="whitespace-nowrap py-1.5 pr-2">{medioFactura(f)}</td>
                      <td className="py-1.5 pr-2">
                        <span className={sunat.tono === "neutro" ? "whitespace-nowrap" : "whitespace-nowrap font-medium"}>
                          {sunat.texto}
                        </span>
                        {sunat.detalle && (
                          <span className={`block text-[11px] ${sunat.tono === "bad" ? "text-pc-bad" : "text-pc-text-muted"}`}>{sunat.detalle}</span>
                        )}
                      </td>
                      <td className="py-1.5 text-right">
                        <span className="inline-flex gap-1.5">
                          {sePuedePagar(f) && (
                            <button type="button" onClick={() => setPagando(true)} aria-label={`Registrar pago de ${f.number}`} className={BOTON}>
                              Registrar pago
                            </button>
                          )}
                          {sePuedeAnular(f) && (
                            <button type="button" onClick={() => setAnulando(f)} aria-label={`Anular ${f.number}`} className={BOTON}>
                              Anular
                            </button>
                          )}
                          {sePuedeEmitir(f, modo) && (
                            <button type="button" onClick={() => setEmitiendo(f)} aria-label={`Emitir ${f.number} en SUNAT`} className={BOTON}>
                              {modo === "dry-run" ? "Emitir en SUNAT (prueba)" : "Emitir en SUNAT"}
                            </button>
                          )}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {totalPaginas > 1 && (
            <Pagination
              currentPage={pagina}
              totalPages={totalPaginas}
              totalItems={facturas.length}
              itemsPerPage={FACTURAS_POR_PAGINA}
              onPageChange={irA}
              itemName="facturas"
            />
          )}
          <p className="text-[11.5px] text-pc-text-muted">{`N.° PW-…: ${ACLARACION_EN_FRASE}. Montos con IGV incluido.`}</p>
          {avisoModo && <p className="text-[11.5px] text-pc-text-muted">{avisoModo}</p>}
        </>
      )}
      {anulando && <AnularFacturaDialog factura={anulando} onClose={() => setAnulando(null)} />}
      {emitiendo && <EmitirFacturaDialog factura={emitiendo} modo={modo} onClose={() => setEmitiendo(null)} />}
      {pagando && pagable && <RegistrarPagoDialog client={pagable} onClose={() => setPagando(false)} />}
    </Seccion>
  );
}

function FilaAvisoFicha({ aviso, nombre }: { aviso: AvisoCobro; nombre: string }) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-2 border-t border-pc-border-soft pt-1.5 first:border-t-0 first:pt-0">
      <span className="min-w-0 space-y-0.5 text-[13px]">
        <span className="block">
          <span className="font-medium">{aviso.kindText ?? aviso.kind}</span>
          <span className="text-pc-text-muted">
            {` · ${aviso.endText ?? `fin ${diaCorto(aviso.cycleEnd, true)}`}${aviso.amount !== null ? ` · ${formatSolesDecimales(aviso.amount)}` : ""}`}
          </span>
        </span>
        <span className="block text-[11.5px] text-pc-text-muted">
          {`Del ${diaCorto(aviso.dueOn, true)} · ${textoEnvio(aviso.delivery)}${aviso.invoiceNumber ? ` · ${aviso.invoiceNumber}` : ""}`}
        </span>
        <EstadoDelAviso aviso={aviso} />
      </span>
      <AccionesAviso aviso={aviso} nombre={nombre} />
    </li>
  );
}

/** Los avisos de cobro del ciclo actual del dueño (`admin/clients/{userId}/billing-reminders`). */
export function AvisosFicha({ userId, nombre }: { userId: string; nombre: string }) {
  const consulta = useAvisosCliente(userId);
  const data = consulta.data;
  return (
    <Seccion titulo="Avisos de cobro" extra={data ? modoCorto(data.mode) : undefined}>
      {consulta.isError ? (
        <FranjaFuente nombre="los avisos de cobro" error={consulta.error} onReintentar={() => void consulta.refetch()} reintentando={consulta.isFetching} />
      ) : !data ? (
        <p className="text-pc-text-muted">Cargando avisos…</p>
      ) : data.data.length === 0 ? (
        <p className="text-pc-text-muted">Sin avisos en este ciclo.</p>
      ) : (
        <ul className="space-y-1.5" aria-label="Avisos del ciclo">
          {data.data.map((a) => (
            <FilaAvisoFicha key={a.id} aviso={a} nombre={a.companyName ?? a.clientName ?? nombre} />
          ))}
        </ul>
      )}
    </Seccion>
  );
}

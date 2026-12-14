"use client";

import { type ReactNode, useState } from "react";
import { formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { useOffers } from "@/hooks/useSuperadminData";
import { CANAL_OFERTA, datosParaOfrecer, textoEstado, ultimaOferta } from "@/lib/superadmin/addons";
import { diaCorto } from "@/lib/superadmin/fechas";
import { gatewayLabel } from "@/lib/superadmin/model";
import type { AdminClient, AdminOffer, InsightsAddOn, InsightsRow } from "@/lib/superadmin/types";
import { cn } from "@/lib/utils";
import { type AddOnOfrecido, OfrecerDialog } from "./acciones/OfrecerDialog";
import { EstadoCliente, Pastilla } from "./ui";

// FEAT-37 T4-2 — las dos tarjetas del jefe en la ficha del cliente (tanda-4-diseno §8.4): «Suscripción» y «Add-ons del
// negocio», lo contratado contra el uso real. Desde T5-1 el estado, el uso y el ingreso de cada add-on llegan
// calculados en la fila de `admin/insights` (`row.addOns`): acá solo se pintan.

type ClientRow = InsightsRow;

const SIN_DATO = "—";

const BOTON_OFRECER =
  "rounded-lg border border-pc-border px-2 py-0.5 text-[11px] font-semibold outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary";

function Tarjeta({ titulo, subtitulo, children }: { titulo: string; subtitulo?: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="space-y-2 rounded-2xl border border-pc-border bg-pc-card p-4">
      <h3 className="flex flex-wrap items-baseline gap-x-2 text-[11px] font-bold uppercase tracking-[0.08em] text-pc-text-muted">
        {titulo}
        {subtitulo && <span className="text-[11px] font-normal normal-case tracking-normal">{subtitulo}</span>}
      </h3>
      {children}
    </section>
  );
}

function Dato({ label, enfasis = false, children }: { label: string; enfasis?: boolean; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 text-[13px]">
      <dt className="text-pc-text-muted">{label}</dt>
      <dd className={cn("text-right font-medium text-pc-text", enfasis && "font-bold")}>{children}</dd>
    </div>
  );
}

/** Lo que va a cobrar (o, en mora, lo que debe) y cuándo. */
function textoProximoPago(c: AdminClient): string {
  if (c.nextAmount === null) return SIN_DATO;
  return `${formatSolesDecimales(c.nextAmount)}${c.nextChargeDate ? ` el ${diaCorto(c.nextChargeDate, true)}` : ""}`;
}

/**
 * Plan más add-ons, sumado por el backend (`monthlyTotal`, D5-6: el navegador no suma plata). Un ms-subscription viejo no
 * lo manda: el total es entonces el `mrr` de siempre, y si tampoco está, null («—»), nunca un NaN.
 */
function totalMensual(c: AdminClient): number | null {
  if (typeof c.monthlyTotal === "number") return c.monthlyTotal;
  return typeof c.mrr === "number" ? c.mrr : null;
}

/** La tarjeta «Suscripción»: plan, add-ons, total mensual, ciclo, próximo pago, pasarela y estado, tal como llegan. */
export function SuscripcionFicha({ row }: { row: ClientRow }) {
  const c = row.client;
  return (
    <Tarjeta titulo="Suscripción">
      {c ? (
        <dl className="space-y-1">
          <Dato label="Plan actual">{c.plan ?? SIN_DATO}</Dato>
          <Dato label="MRR del plan">{formatSolesDecimales(c.planMrr)}</Dato>
          <Dato label="Add-ons">{c.addOnsMrr == null ? SIN_DATO : `${formatSolesDecimales(c.addOnsMrr)} /mes`}</Dato>
          <Dato label="Total mensual" enfasis>
            {formatSolesDecimales(totalMensual(c))}
          </Dato>
          <Dato label="Ciclo">{(c.durationDays ?? 0) >= 365 ? "Anual" : "Mensual"}</Dato>
          <Dato label={row.state === "OVERDUE" ? "Debe" : "Próximo pago"}>{textoProximoPago(c)}</Dato>
          <Dato label="Método de pago">{gatewayLabel(c.gateway)}</Dato>
          <Dato label="Estado">
            <EstadoCliente state={row.state} />
          </Dato>
        </dl>
      ) : (
        <p className="text-[13px] text-pc-text-muted">
          {row.state === null ? "sin datos de suscripciones" : "Sin suscripción registrada."}
        </p>
      )}
    </Tarjeta>
  );
}

/** El precio del catálogo, solo en las filas a la venta: una fila «Próximamente» o apagada no lo muestra. */
function precioDeCatalogo(a: InsightsAddOn): string | null {
  const precio = a.monthlyPrice ?? 0;
  if (a.status === "PROXIMAMENTE" || !a.active || precio <= 0) return null;
  return `${formatSolesDecimales(precio)} /mes`;
}

/** «Ofrecido el 05-12 por Alfa (Llamada)»: quién la hizo, solo si se anotó. */
function textoOferta(o: AdminOffer): string {
  const quien = o.responsible?.trim();
  return `Ofrecido el ${diaCorto(o.createdAt)}${quien ? ` por ${quien}` : ""} (${CANAL_OFERTA[o.channel] ?? o.channel})`;
}

/** Contratado deja su monto por mes; el regalado, «S/ 0»; el resto no deja nada. */
function ingresoDelMes(a: InsightsAddOn): string | null {
  if (a.status === "CONTRATADO" && a.monthlyIncome !== null) return formatSolesDecimales(a.monthlyIncome);
  if (a.status === "SIN_COBRAR" && a.owned) return "S/ 0";
  return null;
}

function Aviso({ tono, children }: { tono: "warn" | "bad"; children: ReactNode }) {
  return (
    <p
      className={cn(
        "rounded-lg px-3 py-2 text-[12px]",
        tono === "warn" ? "bg-pc-warn-soft text-pc-warn" : "bg-pc-bad-soft text-pc-bad",
      )}
    >
      {children}
    </p>
  );
}

function TablaAddOns({
  row,
  items,
  ofertas,
  onOfrecer,
}: {
  row: ClientRow;
  items: InsightsAddOn[];
  ofertas: AdminOffer[] | undefined;
  onOfrecer: (addOn: AddOnOfrecido) => void;
}) {
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-[12.5px]">
          <caption className="sr-only">Add-ons del negocio</caption>
          <thead>
            <tr className="text-left text-[11px] uppercase text-pc-text-muted">
              <th scope="col" className="py-1 pr-2 font-semibold">
                Add-on
              </th>
              <th scope="col" className="py-1 pr-2 font-semibold">
                Estado
              </th>
              <th scope="col" className="py-1 pr-2 font-semibold">
                Uso real
              </th>
              <th scope="col" className="py-1 text-right font-semibold">
                Ingreso por mes
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((a) => {
              const { texto, tono } = textoEstado(a.status);
              const precio = precioDeCatalogo(a);
              const ingreso = ingresoDelMes(a);
              const oferta = ultimaOferta(ofertas, row.ownerId, a.code);
              return (
                <tr key={a.key} className="border-t border-pc-border-soft align-top">
                  <td className="py-2 pr-2">
                    <span aria-hidden="true">{a.icon}</span> <span className="font-medium">{a.label}</span>
                    {precio && <div className="text-[11px] tabular-nums text-pc-text-muted">{precio}</div>}
                  </td>
                  <td className="py-2 pr-2">
                    <Pastilla tono={tono}>{texto}</Pastilla>
                  </td>
                  <td className="py-2 pr-2 text-[12px]">
                    {a.notUsed ? <span className="font-semibold text-pc-bad">No lo usa</span> : a.usageText}
                  </td>
                  <td className="space-y-1 py-2 text-right">
                    {ingreso && <div className="font-bold tabular-nums">{ingreso}</div>}
                    {a.offerable && row.ownerId && (
                      <button
                        type="button"
                        aria-label={`Ofrecer ${a.label}`}
                        onClick={() => onOfrecer(a)}
                        className={BOTON_OFRECER}
                      >
                        Ofrecer
                      </button>
                    )}
                    {oferta && (
                      <div className="text-[11px] text-pc-text-muted">{textoOferta(oferta)}</div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {items.some((a) => a.status === "SIN_COBRAR") && (
        <Aviso tono="warn">
          ⚠ Tiene add-ons que no estás cobrando: revisá si son de regalo o cargalos a la suscripción.
        </Aviso>
      )}
      {items.some((a) => a.notUsed) && <Aviso tono="bad">⚠ Paga add-ons que no usa: riesgo de baja.</Aviso>}
    </>
  );
}

/** La tarjeta «Add-ons del negocio»: lo contratado contra el uso real, con «Ofrecer». */
export function AddOnsDelNegocio({ row }: { row: ClientRow }) {
  // Las ofertas son lo único que se pide aparte: si fallan, la tabla sigue sin el «Ofrecido el…».
  const ofertas = useOffers();
  const [ofreciendo, setOfreciendo] = useState<AddOnOfrecido | null>(null);
  const datosOferta = datosParaOfrecer(row);
  return (
    <Tarjeta titulo="Add-ons del negocio" subtitulo="contratado contra uso real">
      {row.addOns === null ? (
        // El backend no pudo leer el catálogo o las suscripciones: no se inventa una tabla vacía.
        <p className="text-[13px] text-pc-text-muted">sin datos de add-ons</p>
      ) : (
        <TablaAddOns row={row} items={row.addOns} ofertas={ofertas.data} onOfrecer={setOfreciendo} />
      )}
      {ofreciendo && datosOferta && (
        <OfrecerDialog {...datosOferta} fila={ofreciendo} onClose={() => setOfreciendo(null)} />
      )}
    </Tarjeta>
  );
}

/** Las tarjetas «Suscripción» y «Add-ons del negocio» de un cliente, como las arma el cajón (se borra en T6-2a A3). */
export function FichaAddOns({ row }: { row: ClientRow }) {
  return (
    <>
      <SuscripcionFicha row={row} />
      <AddOnsDelNegocio row={row} />
    </>
  );
}

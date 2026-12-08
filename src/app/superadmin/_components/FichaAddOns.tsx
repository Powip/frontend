"use client";

import { type ReactNode, useState } from "react";
import { formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { useAdminOverview, useOffers, usePlatformUsage, useSunatUsage } from "@/hooks/useSuperadminData";
import {
  type AddOnDeCliente,
  addOnsDeCliente,
  type FilaAddOn,
  filasAddOns,
  textoEstado,
  usoDeEmpresa,
} from "@/lib/superadmin/addons";
import { diaCorto } from "@/lib/superadmin/fechas";
import { type ClientRow, gatewayLabel } from "@/lib/superadmin/model";
import type { AdminClient, AdminOffer, AdminOverview, OfferChannel, PlatformUsage } from "@/lib/superadmin/types";
import type { UsoAddOns } from "@/services/superadminPlataforma";
import { cn } from "@/lib/utils";
import { OfrecerDialog } from "./acciones/OfrecerDialog";
import { Bloque, EstadoCliente, Pastilla } from "./ui";

// FEAT-37 T4-2 — las dos tarjetas del jefe en la ficha del cliente (tanda-4-diseno §8.4): «Suscripción» y «Add-ons del
// negocio», lo contratado contra el uso real. Los estados y el uso salen de `lib/superadmin/addons.ts`.

const SIN_DATO = "—";

const CANAL: Record<OfferChannel, string> = { WHATSAPP: "WhatsApp", EMAIL: "Email", CALL: "Llamada" };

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

function Suscripcion({ row }: { row: ClientRow }) {
  const c = row.client;
  return (
    <Tarjeta titulo="Suscripción">
      {c ? (
        <dl className="space-y-1">
          <Dato label="Plan actual">{c.plan ?? SIN_DATO}</Dato>
          <Dato label="MRR del plan">{formatSolesDecimales(c.planMrr)}</Dato>
          <Dato label="Add-ons">{`${formatSolesDecimales(c.addOnsMrr)} /mes`}</Dato>
          <Dato label="Total mensual" enfasis>
            {formatSolesDecimales(c.planMrr + c.addOnsMrr)}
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

/** La oferta más reciente de ese add-on a ese dueño. Los códigos se comparan sin distinguir mayúsculas. */
function ultimaOferta(
  ofertas: AdminOffer[] | undefined,
  userId: string | null,
  code: string | null,
): AdminOffer | null {
  if (!ofertas || !userId || !code) return null;
  let ultima: AdminOffer | null = null;
  for (const o of ofertas) {
    if (o.userId !== userId || o.addOnCode.toLowerCase() !== code.toLowerCase()) continue;
    if (!ultima || Date.parse(o.createdAt) > Date.parse(ultima.createdAt)) ultima = o;
  }
  return ultima;
}

/** El precio del catálogo, solo en las filas a la venta: una fila «Próximamente» o apagada no lo muestra. */
function precioDeCatalogo(a: AddOnDeCliente): string | null {
  const precio = a.fila.precioMes ?? 0;
  if (a.estado === "PROXIMAMENTE" || !a.fila.activo || precio <= 0) return null;
  return `${formatSolesDecimales(precio)} /mes`;
}

/** Contratado deja su monto por mes; el regalado, «S/ 0»; el resto no deja nada. */
function ingresoDelMes(a: AddOnDeCliente): string | null {
  if (a.estado === "CONTRATADO" && a.ingresoMes !== null) return formatSolesDecimales(a.ingresoMes);
  if (a.estado === "SIN_COBRAR" && a.tieneAddOn) return "S/ 0";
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
  catalogo,
  usage,
  sunat,
  ofertas,
  onOfrecer,
}: {
  row: ClientRow;
  catalogo: AdminOverview["addOnCatalog"];
  /** null = todavía carga o falló: el uso de ese bloque es desconocido («—»), nunca un 0. */
  usage: PlatformUsage | null;
  sunat: UsoAddOns["sunat"] | null;
  ofertas: AdminOffer[] | undefined;
  onOfrecer: (fila: FilaAddOn) => void;
}) {
  const items = addOnsDeCliente(row.client, usoDeEmpresa(row.companyId, usage, sunat), filasAddOns(catalogo));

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
              const { texto, tono } = textoEstado(a.estado);
              const precio = precioDeCatalogo(a);
              const ingreso = ingresoDelMes(a);
              const oferta = ultimaOferta(ofertas, row.ownerId, a.fila.code);
              return (
                <tr key={a.fila.key} className="border-t border-pc-border-soft align-top">
                  <td className="py-2 pr-2">
                    <span aria-hidden="true">{a.fila.icono}</span> <span className="font-medium">{a.fila.label}</span>
                    {precio && <div className="text-[11px] tabular-nums text-pc-text-muted">{precio}</div>}
                  </td>
                  <td className="py-2 pr-2">
                    <Pastilla tono={tono}>{texto}</Pastilla>
                  </td>
                  <td className="py-2 pr-2 text-[12px]">
                    {a.noLoUsa ? <span className="font-semibold text-pc-bad">No lo usa</span> : a.usoTexto}
                  </td>
                  <td className="space-y-1 py-2 text-right">
                    {ingreso && <div className="font-bold tabular-nums">{ingreso}</div>}
                    {a.ofrecible && row.ownerId && (
                      <button
                        type="button"
                        aria-label={`Ofrecer ${a.fila.label}`}
                        onClick={() => onOfrecer(a.fila)}
                        className={BOTON_OFRECER}
                      >
                        Ofrecer
                      </button>
                    )}
                    {oferta && (
                      <div className="text-[11px] text-pc-text-muted">{`Ofrecido el ${diaCorto(oferta.createdAt)} (${CANAL[oferta.channel] ?? oferta.channel})`}</div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {items.some((a) => a.estado === "SIN_COBRAR") && (
        <Aviso tono="warn">
          ⚠ Tiene add-ons que no estás cobrando: revisá si son de regalo o cargalos a la suscripción.
        </Aviso>
      )}
      {items.some((a) => a.noLoUsa) && <Aviso tono="bad">⚠ Paga add-ons que no usa: riesgo de baja.</Aviso>}
    </>
  );
}

function AddOnsDelNegocio({ row }: { row: ClientRow }) {
  // Los cuatro bloques se piden juntos, no uno detrás de otro; cada uno falla solo.
  const overview = useAdminOverview();
  const usage = usePlatformUsage();
  const sunat = useSunatUsage();
  const ofertas = useOffers();
  const [ofreciendo, setOfreciendo] = useState<FilaAddOn | null>(null);
  return (
    <Tarjeta titulo="Add-ons del negocio" subtitulo="contratado contra uso real">
      <Bloque query={overview} nombre="los add-ons" variante="tabla">
        {(data) => (
          <TablaAddOns
            row={row}
            catalogo={data.addOnCatalog}
            usage={usage.data ?? null}
            sunat={sunat.data?.sunat ?? null}
            ofertas={ofertas.data}
            onOfrecer={setOfreciendo}
          />
        )}
      </Bloque>
      {ofreciendo && row.ownerId && (
        <OfrecerDialog
          empresa={row.name}
          companyId={row.companyId}
          userId={row.ownerId}
          fila={ofreciendo}
          telefono={row.owner?.phoneNumber ?? null}
          email={row.owner?.email ?? null}
          onClose={() => setOfreciendo(null)}
        />
      )}
    </Tarjeta>
  );
}

/** Las tarjetas «Suscripción» y «Add-ons del negocio» de un cliente. */
export function FichaAddOns({ row }: { row: ClientRow }) {
  return (
    <>
      <Suscripcion row={row} />
      <AddOnsDelNegocio row={row} />
    </>
  );
}

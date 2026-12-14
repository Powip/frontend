"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CompanyOnboardingSummary } from "@/components/superadmin/CompanyOnboardingSummary";
import { Pagination } from "@/components/ui/pagination";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatNumber, formatSoles, formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { PAGOS_POR_PAGINA, useAdminActions, useClientPayments, useUsersSummary } from "@/hooks/useSuperadminData";
import { FLOW_NO_DESHACE_BAJA } from "@/lib/superadmin/acciones";
import { datosParaCompletarAlta, linkPendienteSegunHistorial, puedeCompletarAlta } from "@/lib/superadmin/alta";
import { diaCorto, haceTexto } from "@/lib/superadmin/fechas";
import { cuentaDeLaAccion, textoAccion } from "@/lib/superadmin/historial";
import { fullName, roleLabel } from "@/lib/superadmin/model";
import { puedeCambiarPlan } from "@/lib/superadmin/perfil";
import type {
  AccessOverride,
  AdminAction,
  AdminClient,
  AdminClientAddOn,
  AdminClients,
  AdminPayment,
  InsightsRow,
  InsightsRule,
  InsightsSignals,
} from "@/lib/superadmin/types";
import type { Company } from "@/services/companyService";
import { etiquetaCanal } from "@/lib/superadmin/unitEconomics";
import { cn } from "@/lib/utils";
import { AddOnDialog, QuitarAddOnDialog, sePuedeQuitar } from "./acciones/AddOnDialog";
import { BajaDialog, CortarAhoraDialog, DeshacerBajaDialog, type EmpresaDelCorte } from "./acciones/BajaDialog";
import { CambiarPlanDialog, DeshacerCambioDePlanDialog, textoBajadaPendiente } from "./acciones/CambiarPlanDialog";
import { CanalDialog } from "./acciones/CanalDialog";
import { CompletarAltaDialog } from "./acciones/CompletarAltaDialog";
import { ExencionDialog, QuitarExencionDialog } from "./acciones/ExencionDialog";
import { ExtenderDialog } from "./acciones/ExtenderDialog";
import { RegistrarPagoDialog } from "./acciones/RegistrarPagoDialog";
import { ReenviarLinkDialog } from "./acciones/ReenviarLinkDialog";
import { SuspensionDialog } from "./acciones/SuspensionDialog";
import { Nota } from "./acciones/ui";
import { ActivacionFicha } from "./ActivacionFicha";
import { AvisosFicha, FacturacionFicha } from "./FacturacionFicha";
import { FichaAddOns } from "./FichaAddOns";
import { Dato, Seccion } from "./fichaUi";
import { OperacionFicha } from "./OperacionFicha";
import { EstadoCliente, EstadoUso, Pastilla } from "./ui";

// FEAT-37 — ficha de un cliente (cajón lateral). Las acciones de la tanda 2 van en su propia sección: cada una
// pide confirmación, la hace solo un superadmin y queda en el historial con quién la hizo. T5-1: el estado, el acceso,
// las integraciones, el uso y las señales de la fila llegan calculados en `admin/insights`. T5-4: «Operación (30 días)»
// (ms-ventas y ms-sunat) se pide al abrir la ficha. T5-3: «Activación» (checklist, responsable y sus acciones) se pide al
// abrir la ficha de una fila con dueño. T5-5: «Facturación» (facturas SaaS internas, con Anular y Registrar pago) y «Avisos
// de cobro» del ciclo, también con dueño.

type ClientRow = InsightsRow;

const CONCEPTO: Record<AdminPayment["concept"], string> = { PLAN: "Plan", PRORATION: "Diferencia", RUC_EXTRA: "RUC extra" };
const ESTADO_PAGO: Record<AdminPayment["status"], { texto: string; tono: "ok" | "warn" | "bad" }> = {
  PAID: { texto: "Pagado", tono: "ok" },
  PENDING: { texto: "Pendiente", tono: "warn" },
  FAILED: { texto: "Rechazado", tono: "bad" },
};

function textoContacto(row: ClientRow, empresa: Company | null): string {
  return [
    row.name,
    row.owner ? fullName(row.owner) : null,
    row.owner?.email ?? empresa?.billingEmail ?? null,
    row.owner?.phoneNumber ?? empresa?.phone ?? null,
  ]
    .filter(Boolean)
    .join("\n");
}

/** T5-7: los pagos los pagina el servidor (de a 10); acá se pide la página que se ve. */
function Pagos({ userId }: { userId: string | null }) {
  const [pagina, setPagina] = useState(1);
  const pagos = useClientPayments(userId, pagina);
  if (!userId) return <p className="text-pc-text-muted">Sin dueño registrado.</p>;
  if (pagos.isError && !pagos.data) return <p className="text-pc-bad">No se pudieron leer los pagos.</p>;
  if (!pagos.data) return <p className="text-pc-text-muted">Cargando pagos…</p>;
  const total = pagos.meta?.total ?? pagos.data.length;
  if (total === 0) return <p className="text-pc-text-muted">Sin pagos registrados.</p>;
  const totalPaginas = Math.max(1, Math.ceil(total / PAGOS_POR_PAGINA));
  const visibles = pagos.data;
  const desde = (pagina - 1) * PAGOS_POR_PAGINA;
  return (
    <>
      <table className="w-full text-[12.5px]">
        <caption className="sr-only">Pagos del cliente</caption>
        <thead>
          <tr className="text-left text-[11px] uppercase text-pc-text-muted">
            <th scope="col" className="py-1 font-semibold">Fecha</th>
            <th scope="col" className="py-1 font-semibold">Concepto</th>
            <th scope="col" className="py-1 text-right font-semibold">Monto</th>
            <th scope="col" className="py-1 font-semibold">Estado</th>
            <th scope="col" className="py-1 font-semibold">Método</th>
          </tr>
        </thead>
        <tbody>
          {visibles.map((p, i) => (
            <tr key={`${p.date}-${desde + i}`} className="border-t border-pc-border-soft">
              <td className="py-1.5 tabular-nums">{diaCorto(p.date, true)}</td>
              <td className="py-1.5">{CONCEPTO[p.concept] ?? p.concept}</td>
              <td className="py-1.5 text-right tabular-nums">{formatSolesDecimales(p.amount)}</td>
              <td className="py-1.5">
                <Pastilla tono={ESTADO_PAGO[p.status]?.tono}>{ESTADO_PAGO[p.status]?.texto ?? p.status}</Pastilla>
              </td>
              <td className="py-1.5">{p.method ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {totalPaginas > 1 && (
        <Pagination
          currentPage={Math.min(pagina, totalPaginas)}
          totalPages={totalPaginas}
          totalItems={total}
          itemsPerPage={PAGOS_POR_PAGINA}
          onPageChange={setPagina}
          itemName="pagos"
        />
      )}
    </>
  );
}

const BOTON_ACCION =
  "rounded-lg border border-pc-border px-3 py-1.5 text-[12px] font-semibold outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary";

/** El filtro del historial de la ficha: lo comparten la sección «Historial» y «Acciones» (misma clave, una sola carga). */
function filtroHistorial(ownerId: string | null, companyId: string | null) {
  return ownerId || companyId ? { ...(ownerId ? { userId: ownerId } : {}), ...(companyId ? { companyId } : {}), limit: 10 } : null;
}

/** Las 10 acciones más nuevas sobre el dueño o la empresa. Si el historial no responde, el resto de la ficha sigue. */
export function HistorialFicha({ ownerId, companyId }: { ownerId: string | null; companyId: string | null }) {
  const filtro = filtroHistorial(ownerId, companyId);
  const acciones = useAdminActions(filtro);
  const users = useUsersSummary();
  if (!filtro) return null;
  const usuario = (id: string | null) => (id ? users.data?.find((x) => x.id === id) : undefined);
  const nombre = (id: string | null) => {
    const u = usuario(id);
    return u ? fullName(u) : "—";
  };
  // Las acciones sobre otra cuenta de la empresa (no el dueño) dicen de quién son.
  const cuenta = (a: AdminAction) =>
    cuentaDeLaAccion(a, ownerId, (id) => {
      const u = usuario(id);
      return u ? fullName(u) : null;
    });
  return (
    <Seccion titulo="Historial">
      {acciones.aviso && <Nota tono="warn">{acciones.aviso}</Nota>}
      {acciones.isError ? (
        <p className="text-pc-text-muted">No se pudo leer el historial</p>
      ) : !acciones.data ? (
        <p className="text-pc-text-muted">Cargando…</p>
      ) : acciones.data.length === 0 ? (
        <p className="text-pc-text-muted">Sin acciones desde el panel.</p>
      ) : (
        <ul className="space-y-1.5 text-[13px]">
          {[...acciones.data]
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .map((a) => (
              <li key={a.id}>
                <span className="tabular-nums text-pc-text-muted">{diaCorto(a.createdAt, true)}</span>
                {` · ${textoAccion(a, cuenta(a))} · ${nombre(a.actorUserId)}`}
                {a.reason && <span className="block text-[12px] text-pc-text-muted">{a.reason}</span>}
              </li>
            ))}
        </ul>
      )}
    </Seccion>
  );
}

type Accion =
  | "pago"
  | "extender"
  | "addon"
  | "cambiarPlan"
  | "deshacerCambio"
  | "baja"
  | "deshacerBaja"
  | "cortar"
  | "eximir" | "quitarExencion"
  | "suspension"
  | "reenviar"
  | "completar";

function Excepcion({ o }: { o: AccessOverride }) {
  const que = o.kind === "SUSPEND" ? "Suspendida" : "Exenta";
  const hasta = o.until ? ` hasta el ${diaCorto(o.until, true)}` : " sin fecha de fin";
  return (
    <li className="text-[13px]">
      <span className="font-medium">{`${que} desde el ${diaCorto(o.createdAt, true)}${hasta}`}</span>
      <span className="text-pc-text-muted">{` · ${o.reason}`}</span>
    </li>
  );
}

function CompletarAlta({
  ownerId,
  row,
  empresa,
  onClose,
}: {
  ownerId: string;
  row: ClientRow;
  empresa: Company | null;
  onClose: () => void;
}) {
  // La dirección, el teléfono y el correo de facturación salen de la empresa completa (`GET /company`).
  const { body, faltan } = datosParaCompletarAlta({ userId: ownerId, empresa: empresa ?? row.company ?? {}, dueño: row.owner });
  return <CompletarAltaDialog body={body} faltan={faltan} onClose={onClose} />;
}

/**
 * Acciones de la suscripción que se muestra (si hay), de la empresa (si hay) y del dueño (si hay). T6-2a: en el Perfil 360
 * van siempre a la vista, fuera de las pestañas.
 */
export function AccionesFicha({
  row,
  empresa,
  empresasDelDueño,
  now,
}: {
  row: ClientRow;
  empresa: Company | null;
  empresasDelDueño: ClientRow[];
  now?: Date;
}) {
  const [abierta, setAbierta] = useState<Accion | null>(null);
  const client = row.client?.subscriptionId ? row.client : null;
  const companyId = row.companyId;
  const ownerId = row.ownerId;
  // Un alta cortada entre crear la cuenta y mandar el link no se ve en ningún otro lado: el historial de ms-auth lo dice.
  const historial = useAdminActions(filtroHistorial(ownerId, companyId));
  const sinLink = !!ownerId && !!historial.data && linkPendienteSegunHistorial(historial.data, ownerId);
  if (!client && !companyId && !ownerId) return null;
  // Un alta que se cortó después de crear la empresa: el dueño sin vincular o el almacén sin asociar.
  const completar = puedeCompletarAlta({
    ownerId,
    companyId,
    empresaCreadaEn: row.company?.createdAt,
    cuentaCompanyId: row.owner ? row.owner.companyId : undefined,
    now: now ?? new Date(),
  });
  const manual = client?.gateway === "MANUAL";
  const enFlow = client?.gateway === "FLOW";
  const exencion = row.overrides.find((o) => o.kind === "EXEMPT") ?? null;
  const exentaPorConfiguracion = row.exempt && !exencion;
  // Sin un plan vivo: «Se fue» o «Sin plan». Una suscripción cortada ahora queda CANCELED con la fecha de fin de hoy y, si
  // el cliente nunca pagó, en «Sin plan» (no en «Se fue»): cada acción sobre ella da SUBSCRIPTION_ENDED.
  const terminada = row.state === "LOST" || row.state === "NEVER_PAID";
  // E3: dar de baja y cortar se ofrecen en manual y en Flow, mientras la suscripción no haya terminado y tenga fecha de fin
  // (sin ella el backend responde NO_END_DATE).
  const sePuedeDarDeBaja = !!client?.endDate && (manual || enFlow) && !terminada;
  // «Cortar ahora» se hace sobre una empresa del dueño (el backend la pide): con varias, la persona elige cuál.
  const empresas: EmpresaDelCorte[] = (empresasDelDueño.length > 0 ? empresasDelDueño : [row])
    .filter((r) => r.companyId)
    .map((r) => ({ id: r.companyId as string, name: r.name, exempt: r.exempt, suspended: r.suspended }));
  const cerrar = () => setAbierta(null);
  const boton = (accion: Accion, texto: string) => (
    <button type="button" onClick={() => setAbierta(accion)} className={BOTON_ACCION}>
      {texto}
    </button>
  );
  return (
    <Seccion titulo="Acciones">
      {(row.overrides.length > 0 || exentaPorConfiguracion) && (
        <ul className="space-y-1">
          {row.overrides.map((o) => (
            <Excepcion key={`${o.kind}-${o.createdAt}`} o={o} />
          ))}
          {exentaPorConfiguracion && (
            <li className="text-[13px] text-pc-text-muted">
              Exenta por la configuración del servicio. Para pasarla al panel, eximila acá antes de sacarla de ahí.
            </li>
          )}
        </ul>
      )}
      {client?.pendingPlan && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <span className="font-medium">{textoBajadaPendiente(client.pendingPlan, client.nextChargeDate)}</span>
          {/* Con la baja programada ya no hay cambios de plan: la bajada pendiente se muestra, pero no se deshace. */}
          {enFlow && !row.cancelScheduled && boton("deshacerCambio", "Deshacer cambio")}
        </div>
      )}
      {client && row.cancelScheduled && (
        <div className="space-y-0.5 text-[13px]">
          <p className="font-medium">{`Baja programada para el ${diaCorto(client.endDate, true)}${client.cancelReason ? ` · ${client.cancelReason}` : ""}`}</p>
          {enFlow && <p className="text-pc-text-muted">{FLOW_NO_DESHACE_BAJA}</p>}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {client && manual && !row.cancelScheduled && boton("pago", "Registrar pago")}
        {client && manual && !row.cancelScheduled && boton("extender", "Extender")}
        {puedeCambiarPlan(row) && boton("cambiarPlan", "Cambiar plan")}
        {/* Con la baja programada el backend rechaza sumar add-ons (SUBSCRIPTION_CANCELING); quitar los que tiene sigue. */}
        {client && !row.cancelScheduled && boton("addon", manual || enFlow ? "Agregar add-on" : "Regalar add-on")}
        {sePuedeDarDeBaja && !row.cancelScheduled && boton("baja", "Dar de baja")}
        {client && row.cancelScheduled && manual && client.canUndoCancel && boton("deshacerBaja", "Deshacer baja")}
        {sePuedeDarDeBaja && empresas.length > 0 && boton("cortar", "Cortar ahora")}
        {companyId && boton("eximir", exencion ? "Cambiar exención" : exentaPorConfiguracion ? "Eximir en el panel" : "Eximir")}
        {companyId && exencion && boton("quitarExencion", "Quitar exención")}
        {companyId && boton("suspension", row.suspended ? "Levantar suspensión" : "Suspender")}
        {ownerId && boton("reenviar", "Reenviar link")}
        {completar && boton("completar", "Completar alta")}
      </div>
      {sinLink && <Nota tono="warn">Nunca se le mandó el link para crear la contraseña.</Nota>}
      {client && abierta === "pago" && <RegistrarPagoDialog client={client} now={now} onClose={cerrar} />}
      {client && abierta === "extender" && <ExtenderDialog client={client} now={now} onClose={cerrar} />}
      {client && abierta === "cambiarPlan" && <CambiarPlanDialog client={client} now={now} onClose={cerrar} />}
      {client && abierta === "deshacerCambio" && <DeshacerCambioDePlanDialog client={client} onClose={cerrar} />}
      {client && abierta === "addon" && <AddOnDialog client={client} now={now} onClose={cerrar} />}
      {client && abierta === "baja" && <BajaDialog client={client} onClose={cerrar} />}
      {client && abierta === "deshacerBaja" && <DeshacerBajaDialog client={client} onClose={cerrar} />}
      {client && empresas.length > 0 && abierta === "cortar" && (
        <CortarAhoraDialog client={client} empresas={empresas} onClose={cerrar} />
      )}
      {companyId && abierta === "eximir" && <ExencionDialog companyId={companyId} vigente={exencion} porConfiguracion={exentaPorConfiguracion} now={now} onClose={cerrar} />}
      {companyId && abierta === "quitarExencion" && <QuitarExencionDialog companyId={companyId} onClose={cerrar} />}
      {companyId && abierta === "suspension" && <SuspensionDialog companyId={companyId} suspendida={row.suspended} onClose={cerrar} />}
      {ownerId && abierta === "reenviar" && <ReenviarLinkDialog userId={ownerId} correo={row.owner?.email ?? null} onClose={cerrar} />}
      {completar && ownerId && abierta === "completar" && <CompletarAlta ownerId={ownerId} row={row} empresa={empresa} onClose={cerrar} />}
    </Seccion>
  );
}

/** Canal por el que llegó el cliente (T4-1): el texto y, si hay dueño, «Cambiar». */
function CanalAdquisicion({ row, client, clients }: { row: ClientRow; client: AdminClient; clients: AdminClients | null }) {
  const [abierto, setAbierto] = useState(false);
  const canales = clients?.acquisitionChannels ?? [];
  const texto = etiquetaCanal(client.acquisitionChannel, canales);
  return (
    <>
      <Dato label="Canal de adquisición">
        {client.acquisitionChannel && client.acquisitionPartnerCode ? `${texto} · código ${client.acquisitionPartnerCode}` : texto}
        {row.ownerId && (
          <button type="button" onClick={() => setAbierto(true)} className={`ml-2 ${BOTON_ACCION}`}>
            Cambiar
          </button>
        )}
      </Dato>
      {abierto && row.ownerId && (
        <CanalDialog
          userId={row.ownerId}
          actual={client.acquisitionChannel}
          partnerCode={client.acquisitionPartnerCode}
          canales={canales}
          onClose={() => setAbierto(false)}
        />
      )}
    </>
  );
}

export function AddOnsYRuc({ client }: { client: AdminClient }) {
  const [quitando, setQuitando] = useState<AdminClientAddOn | null>(null);
  return (
    <Seccion titulo="Add-ons y RUC extra">
      <ul className="space-y-1 text-[13px]">
        {client.addOns.map((a) => (
          <li key={a.code ?? a.name} className="flex items-center justify-between gap-2">
            <span>
              {a.name}
              {a.manual && <span className="text-pc-text-muted"> · sin cobro</span>}
            </span>
            <span className="flex items-center gap-2 tabular-nums">
              {formatSoles(a.amount)}
              {a.endDate ? ` · hasta ${diaCorto(a.endDate, true)}` : ""}
              {sePuedeQuitar(a, client) && (
                <button
                  type="button"
                  aria-label={`Quitar ${a.name}`}
                  onClick={() => setQuitando(a)}
                  className="rounded px-1.5 text-[12px] font-semibold text-pc-text-muted outline-none hover:text-red-600 focus-visible:ring-2 focus-visible:ring-pc-primary"
                >
                  Quitar
                </button>
              )}
            </span>
          </li>
        ))}
        {client.extraRucs.map((r, i) => (
          <li key={`ruc-${i}`} className="flex justify-between gap-2">
            <span>RUC extra{r.renewing ? "" : " · sin renovación"}</span>
            <span className="tabular-nums">
              {formatSoles(r.amount)}
              {r.activeUntil ? ` · hasta ${diaCorto(r.activeUntil, true)}` : ""}
            </span>
          </li>
        ))}
      </ul>
      {quitando && <QuitarAddOnDialog client={client} addOn={quitando} onClose={() => setQuitando(null)} />}
    </Seccion>
  );
}

/**
 * Plan 13 R1 (tanda-3-diseno §5.5): las reglas de riesgo o de oportunidad que aplican a este cliente, tal como las evaluó
 * el backend. Las que se cumplen dicen su dato; la que no tiene dato dice «sin datos» y no cuenta; las que no se cumplen
 * no se escriben.
 */
function BloqueSenales({
  titulo,
  reglas,
  vacio,
  tono,
}: {
  titulo: string;
  reglas: InsightsRule[];
  vacio: string;
  tono: "bad" | "info";
}) {
  const visibles = reglas.filter((r) => r.status !== "no");
  return (
    <Seccion titulo={titulo}>
      {visibles.length === 0 ? (
        <p className="text-pc-text-muted">{vacio}</p>
      ) : (
        <ul className="space-y-1.5 text-[13px]">
          {visibles.map((r) =>
            r.status === "cumple" ? (
              r.signals.map((s) => (
                <li key={`${r.id}-${s.detail}`}>
                  <span aria-hidden className={cn("mr-1.5", tono === "bad" ? "text-pc-bad" : "text-pc-info")}>
                    ●
                  </span>
                  <span className="font-medium text-pc-text">{r.rule}</span>
                  {/* Cuando el dato repite la regla («renovación apagada en Flow o Shopify») no se escribe dos veces. */}
                  {s.detail.toLowerCase() !== r.rule.toLowerCase() && <span className="text-pc-text-muted">{` · ${s.detail}`}</span>}
                </li>
              ))
            ) : (
              <li key={r.id} className="text-pc-text-muted">
                <span aria-hidden className="mr-1.5">
                  ○
                </span>
                {`${r.rule} · sin datos`}
              </li>
            ),
          )}
        </ul>
      )}
    </Seccion>
  );
}

/** «Señales» (riesgo) solo para quien paga; «Oportunidades» para quien tenga alguna regla que le aplique. */
export function SenalesFicha({ senales }: { senales: InsightsSignals }) {
  const deRiesgo = senales.rules.filter((r) => r.type === "riesgo");
  const deOportunidad = senales.rules.filter((r) => r.type === "oportunidad");
  return (
    <>
      {deRiesgo.length > 0 && <BloqueSenales titulo="Señales" reglas={deRiesgo} vacio="Sin señales de riesgo" tono="bad" />}
      {deOportunidad.length > 0 && (
        <BloqueSenales titulo="Oportunidades" reglas={deOportunidad} vacio="Sin oportunidades por ahora" tono="info" />
      )}
    </>
  );
}

/**
 * Plan 18 F2 (tanda-3-diseno §4.4 y §5.3): lo que la empresa tiene conectado hoy y su última actividad. Solo se muestra,
 * no hay acción: el corte general es `INTEGRATIONS_ENFORCEMENT` y lo decide el equipo.
 */
export function IntegracionesFicha({ row, now }: { row: ClientRow; now: Date }) {
  const lista = row.integrations;
  return (
    <Seccion titulo="Integraciones">
      {lista === null ? (
        <p className="text-pc-text-muted">sin datos de integraciones</p>
      ) : lista.length === 0 ? (
        <p className="text-pc-text-muted">Ninguna integración conectada</p>
      ) : (
        <ul className="space-y-1 text-[13px]">
          {lista.map((i) => (
            <li key={i.code} className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <span className="font-medium text-pc-text">{i.name}</span>
                <Pastilla tono={i.cut ? "warn" : "info"}>{i.cut ? "Entra en el corte" : "Informativa"}</Pastilla>
              </span>
              <span className="whitespace-nowrap text-pc-text-muted">
                {i.lastActivity ? haceTexto(i.lastActivity, now) : (i.detail ?? "sin dato")}
              </span>
            </li>
          ))}
        </ul>
      )}
      {row.connectedWithoutAccess && (
        <p className="text-[12px] text-pc-warn">
          Conectada y sin acceso: si se prende INTEGRATIONS_ENFORCEMENT, las integraciones que entran en el corte dejan de traer datos.
        </p>
      )}
    </Seccion>
  );
}

/** El estado de la fila y sus marcas (suspendida, exenta, pagó sin empresa, renovación apagada), tal como llegan. */
export function PastillasDeEstado({ row }: { row: ClientRow }) {
  return (
    <>
      <EstadoCliente state={row.state} />
      {row.suspended && <Pastilla tono="bad">Suspendida</Pastilla>}
      {row.exempt && <Pastilla tono="info">Exenta</Pastilla>}
      {row.paidWithoutCompany && <Pastilla tono="bad">Pagó sin empresa</Pastilla>}
      {row.renewalOff && <Pastilla tono="warn">Renovación apagada</Pastilla>}
    </>
  );
}

/** RUC, teléfonos y correos de la empresa y del dueño, con «Copiar contacto». */
export function DatosYContacto({ row, empresa }: { row: ClientRow; empresa: Company | null }) {
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(textoContacto(row, empresa));
      toast.success("Contacto copiado");
    } catch {
      toast.error("No se pudo copiar el contacto");
    }
  };
  return (
    <Seccion titulo="Datos y contacto">
      <dl className="space-y-1">
        <Dato label="RUC">{row.company?.cuit}</Dato>
        <Dato label="Teléfono de la empresa">{empresa?.phone}</Dato>
        <Dato label="Correo de facturación">{empresa?.billingEmail}</Dato>
        <Dato label="Dueño">{row.owner ? fullName(row.owner) : row.signInKnown ? "—" : "sin datos"}</Dato>
        <Dato label="Correo del dueño">{row.owner?.email}</Dato>
        <Dato label="Teléfono del dueño">{row.owner?.phoneNumber}</Dato>
      </dl>
      <button
        type="button"
        onClick={() => void copiar()}
        className="rounded-lg border border-pc-border px-3 py-1.5 text-[12px] font-semibold outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary"
      >
        Copiar contacto
      </button>
    </Seccion>
  );
}

/** Período, cobro en curso, acceso a la app, pagos de plan y el canal (con «Cambiar»). Sin suscripción ni acceso, nada. */
export function AccesoYDetalle({ row, clients }: { row: ClientRow; clients: AdminClients | null }) {
  const c = row.client;
  const acceso = row.access;
  if (!c && !acceso) return null;
  return (
    <Seccion titulo="Acceso y detalle">
      {c ? (
        <dl className="space-y-1">
          <Dato label="Período">{c.startDate ? `${diaCorto(c.startDate, true)} al ${diaCorto(c.endDate, true)}` : "—"}</Dato>
          {/* Texto a revisar (Octa): el cobro en curso puede ser de Flow o de Shopify. */}
          {c.chargeInProgress && <Dato label="Cobro">en curso (cobro automático)</Dato>}
          {c.pendingPlan && <Dato label="Plan pendiente">{c.pendingPlan}</Dato>}
          {c.scheduled && (
            <Dato label="Flow programada">
              {`${c.scheduled.plan ?? "—"} desde ${diaCorto(c.scheduled.startDate, true)} · ${formatSolesDecimales(c.scheduled.amount)}`}
            </Dato>
          )}
          {acceso && <Dato label="Acceso a la app">{acceso}</Dato>}
          <Dato label="Pagos de plan">{`${c.paymentsCount} · total pagado ${formatSolesDecimales(c.totalPaid)}`}</Dato>
          {c.lastFailedAt && <Dato label="Último rechazo">{diaCorto(c.lastFailedAt, true)}</Dato>}
          <CanalAdquisicion key={`canal-${row.key}`} row={row} client={c} clients={clients} />
        </dl>
      ) : (
        <p className="text-pc-text-muted">{`Acceso a la app: ${acceso}.`}</p>
      )}
    </Seccion>
  );
}

/** Los pagos del dueño, de a 10. */
export function PagosFicha({ row }: { row: ClientRow }) {
  return (
    <Seccion titulo="Pagos">
      <Pagos key={row.key} userId={row.ownerId} />
    </Seccion>
  );
}

/** El uso de los últimos 30 días de la empresa, tal como llega. Sin empresa, nada. */
export function UsoFicha({ row, now }: { row: ClientRow; now: Date }) {
  if (!row.companyId) return null;
  return (
    <Seccion titulo="Uso (30 días)">
      {row.usage ? (
        <dl className="space-y-1">
          <Dato label="Estado">
            <EstadoUso estado={row.usageState} />
          </Dato>
          <Dato label="Último ingreso">{row.signInKnown ? haceTexto(row.lastSignInAt, now) : "sin datos"}</Dato>
          <Dato label="Pedidos creados">{formatNumber(row.usage.created)}</Dato>
          <Dato label="Leads">{formatNumber(row.usage.leads)}</Dato>
          <Dato label="Trabajados">{`${formatNumber(row.usage.worked)} (antes ${formatNumber(row.usage.workedPrev)})`}</Dato>
          <Dato label="Entregados">{`${formatNumber(row.usage.delivered)} · ${formatSoles(row.usage.deliveredAmount)}`}</Dato>
          <Dato label="Último pedido">{row.usage.lastOrderAt ? diaCorto(row.usage.lastOrderAt, true) : "nunca"}</Dato>
        </dl>
      ) : (
        <p className="text-pc-text-muted">sin datos de uso</p>
      )}
    </Seccion>
  );
}

/** Las tiendas y los canales de la empresa completa (`GET /company`). Sin ella, nada. */
export function TiendasYCanales({ empresa }: { empresa: Company | null }) {
  if (!empresa) return null;
  return (
    <Seccion titulo="Tiendas y canales">
      <p className="text-[13px]">
        {empresa.stores && empresa.stores.length > 0 ? empresa.stores.map((s) => s.name).join(" · ") : "Sin tiendas"}
      </p>
      {empresa.sales_channels && empresa.sales_channels.length > 0 && (
        <p className="text-[12px] text-pc-text-muted">Canales: {empresa.sales_channels.join(", ")}</p>
      )}
    </Seccion>
  );
}

/** El cuestionario del alta de la empresa completa (`GET /company`). Sin ella, nada. */
export function CuestionarioFicha({ empresa }: { empresa: Company | null }) {
  if (!empresa) return null;
  return (
    <Seccion titulo="Cuestionario">
      <CompanyOnboardingSummary company={empresa} />
    </Seccion>
  );
}

/** Los usuarios de la empresa, con su rol y su último ingreso. */
export function EquipoFicha({ row, now }: { row: ClientRow; now: Date }) {
  return (
    <Seccion titulo={`Equipo (${row.team.length})`}>
      {row.signInKnown ? (
        <ul className="space-y-1 text-[13px]">
          {row.team.map((u) => (
            <li key={u.id} className="flex justify-between gap-2">
              <span className="truncate">
                {fullName(u)}
                {u.id === row.ownerId && <span className="text-pc-text-muted"> · dueño</span>}
              </span>
              <span className="whitespace-nowrap text-pc-text-muted">
                {roleLabel(u.roleName)} · {haceTexto(u.lastSignInAt, now)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-pc-text-muted">sin datos de usuarios</p>
      )}
    </Seccion>
  );
}

/** El cajón de hoy, armado con las mismas secciones del Perfil 360. Se borra en T6-2a A3. */
export function ClienteFicha({
  row,
  empresa = null,
  clients,
  now,
  nowDialogos,
  empresasDelDueño = [],
  onOpenChange,
}: {
  row: ClientRow | null;
  /**
   * La empresa completa de `GET /company` (teléfono, correo de facturación, tiendas, cuestionario): lo que el backend no
   * agrega a la fila. Sin ella esas líneas dicen «—» y las secciones de tiendas y cuestionario no se muestran.
   */
  empresa?: Company | null;
  /** Los canales de adquisición para «Cambiar» el canal. */
  clients: AdminClients | null;
  now: Date;
  /** Las filas (empresas) del mismo dueño, la abierta incluida: «Cortar ahora» pide elegir cuál si son varias. */
  empresasDelDueño?: ClientRow[];
  /** Solo pruebas. En la app cada diálogo toma la hora al abrirse: la vista puede llevar días abierta. */
  nowDialogos?: Date;
  onOpenChange: (open: boolean) => void;
}) {
  const c = row?.client ?? null;

  return (
    <Sheet open={!!row} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto bg-pc-card text-pc-text sm:max-w-xl">
        {row && (
          <div className="space-y-4">
            <SheetHeader>
              <SheetTitle className="text-lg font-bold text-pc-text">{row.name}</SheetTitle>
              <SheetDescription className="flex flex-wrap items-center gap-1">
                <PastillasDeEstado row={row} />
              </SheetDescription>
            </SheetHeader>

            <SenalesFicha senales={row.signals} />

            <DatosYContacto row={row} empresa={empresa} />

            <FichaAddOns key={`suscripcion-${row.key}`} row={row} />

            <AccesoYDetalle row={row} clients={clients} />

            {row.ownerId && (
              <ActivacionFicha key={`activacion-${row.key}`} userId={row.ownerId} nombreEmpresa={row.companyId ? row.name : null} now={nowDialogos} />
            )}

            <AccionesFicha key={`acciones-${row.key}`} row={row} empresa={empresa} empresasDelDueño={empresasDelDueño} now={nowDialogos} />

            <PagosFicha row={row} />

            {row.ownerId && (
              <FacturacionFicha
                key={`facturas-${row.key}`}
                userId={row.ownerId}
                // «Registrar pago» desde una factura: lo mismo que en «Acciones» (manual y sin baja programada).
                pagable={c?.subscriptionId && c.gateway === "MANUAL" && !row.cancelScheduled ? c : null}
              />
            )}

            {row.ownerId && <AvisosFicha key={`avisos-${row.key}`} userId={row.ownerId} nombre={row.name} />}

            <HistorialFicha ownerId={row.ownerId} companyId={row.companyId} />

            {c && (c.addOns.length > 0 || c.extraRucs.length > 0) && <AddOnsYRuc key={`addons-${row.key}`} client={c} />}

            <UsoFicha row={row} now={now} />

            {row.companyId && <OperacionFicha key={`operacion-${row.key}`} companyId={row.companyId} />}

            {row.companyId && <IntegracionesFicha row={row} now={now} />}

            <TiendasYCanales empresa={empresa} />

            <CuestionarioFicha empresa={empresa} />

            <EquipoFicha row={row} now={now} />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

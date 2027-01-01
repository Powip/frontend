"use client";

import { useState } from "react";
import { formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { useCobrosFlow } from "@/hooks/useSuperadminData";
import { diaCorto } from "@/lib/superadmin/fechas";
import type { CobroFlow, CobroSaltado } from "@/lib/superadmin/types";
import { BajaDuplicadaDialog } from "./acciones/BajaDuplicadaDialog";
import { DeshacerNoCobrarDialog, NoCobrarDialog } from "./acciones/NoCobrarDialog";
import { Seccion } from "./fichaUi";
import { FranjaFuente, Pastilla } from "./ui";

// «Cobros de Flow» de la ficha (29-dic-2026): todas las suscripciones de Flow del dueño, con o sin empresa, con su
// próximo cobro y el botón «No cobrar el próximo mes» de cada una. Si el dueño tiene varias, sale una fila por cada una.
// Si tiene dos o más que siguen cobrando (duplicadas), cada una tiene «Dar de baja solo esta» (31-dic-2026).

const BOTON =
  "whitespace-nowrap rounded-lg border border-pc-border px-2.5 py-1 text-[12px] font-semibold outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary";

/** Sigue cobrando en Flow: activa, sin baja programada y con renovación. */
export function sigueCobrando(c: CobroFlow): boolean {
  return (c.status === "ACTIVE" || c.status === "PENDING_RENEWAL") && !c.canceling && c.autoRenewal && !!c.flowSubscriptionId;
}

/** Las otras suscripciones de Flow que siguen cobrando. Si hay alguna, esta se puede dar de baja sola (duplicada). */
export function otrasQueCobran(cobro: CobroFlow, lista: CobroFlow[]): CobroFlow[] {
  if (!sigueCobrando(cobro)) return [];
  return lista.filter(
    (c) => c.subscriptionId !== cobro.subscriptionId && c.flowSubscriptionId !== cobro.flowSubscriptionId && sigueCobrando(c),
  );
}

/** La pastilla del «no cobrar» de la fila; null si no hay o ya se deshizo. */
export function estadoNoCobrar(skip: CobroSaltado | null): { tono: "ok" | "warn" | "info"; texto: string } | null {
  if (!skip) return null;
  const dia = diaCorto(skip.chargeDate, true);
  switch (skip.status) {
    case "SCHEDULED":
      return { tono: "info", texto: `No se cobrará el ${dia}` };
    case "APPLIED":
      return { tono: "ok", texto: `No se cobró el ${dia}` };
    case "CHARGED":
      return { tono: "warn", texto: `Flow cobró igual el ${dia}` };
    case "FAILED":
      return { tono: "warn", texto: `El ${dia}: revisar en Flow` };
    default:
      return null;
  }
}

function FilaCobro({
  cobro,
  onMarcar,
  onDeshacer,
  onBaja,
}: {
  cobro: CobroFlow;
  onMarcar: () => void;
  onDeshacer: () => void;
  /** Solo si hay otra suscripción de Flow que sigue cobrando. */
  onBaja?: () => void;
}) {
  const estado = estadoNoCobrar(cobro.skip);
  const programado = cobro.skip?.status === "SCHEDULED";
  return (
    <li className="space-y-1.5 rounded-lg border border-pc-border-soft px-3 py-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="min-w-0">
          <span className="block font-semibold text-pc-text">{cobro.planName ?? "Suscripción de Flow"}</span>
          <span className="block break-all text-[11.5px] tabular-nums text-pc-text-muted">{cobro.flowSubscriptionId ?? "Sin id de Flow"}</span>
        </span>
        <span className="flex flex-wrap gap-1">
          {cobro.canceling && (
            <Pastilla tono="warn">{cobro.endDate ? `Baja el ${diaCorto(cobro.endDate, true)}` : "Baja programada"}</Pastilla>
          )}
          {estado && <Pastilla tono={estado.tono}>{estado.texto}</Pastilla>}
        </span>
      </div>
      <p className="text-[12.5px] text-pc-text">
        {cobro.nextChargeDate
          ? `Próximo cobro: ${diaCorto(cobro.nextChargeDate, true)} · ${formatSolesDecimales(cobro.nextAmount)}`
          : "Sin próximo cobro"}
      </p>
      {cobro.skip?.reason && estado && <p className="text-[11.5px] text-pc-text-muted">{`Motivo: ${cobro.skip.reason}`}</p>}
      {cobro.skip?.note && estado && cobro.skip.status !== "SCHEDULED" && (
        <p className="text-[11.5px] text-pc-text-muted">{cobro.skip.note}</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {programado && cobro.skip?.canUndo ? (
          <button type="button" className={BOTON} onClick={onDeshacer}>
            Deshacer
          </button>
        ) : cobro.canSkip ? (
          <button type="button" className={BOTON} onClick={onMarcar}>
            No cobrar el próximo mes
          </button>
        ) : programado ? (
          <p className="text-[11.5px] text-pc-text-muted">Ya no se puede deshacer: Flow está por cobrar o cobrando.</p>
        ) : (
          cobro.blockedReason && <p className="text-[11.5px] text-pc-text-muted">{cobro.blockedReason}</p>
        )}
        {onBaja && (
          <button type="button" className={BOTON} onClick={onBaja}>
            Dar de baja solo esta
          </button>
        )}
      </div>
    </li>
  );
}

/** Las suscripciones de Flow del dueño (`admin/clients/{userId}/flow-charges`). */
export function CobrosFlowFicha({ userId }: { userId: string }) {
  const consulta = useCobrosFlow(userId);
  const [abierto, setAbierto] = useState<{ cobro: CobroFlow; accion: "marcar" | "deshacer" | "baja" } | null>(null);
  const lista = consulta.data?.subscriptions;
  return (
    <Seccion titulo="Cobros de Flow">
      {consulta.isError ? (
        <FranjaFuente nombre="los cobros de Flow" error={consulta.error} onReintentar={() => void consulta.refetch()} reintentando={consulta.isFetching} />
      ) : !lista ? (
        <p className="text-pc-text-muted">Cargando cobros de Flow…</p>
      ) : lista.length === 0 ? (
        <p className="text-pc-text-muted">No tiene suscripciones de Flow.</p>
      ) : (
        <ul className="space-y-2" aria-label="Suscripciones de Flow">
          {lista.map((c) => (
            <FilaCobro
              key={c.subscriptionId}
              cobro={c}
              onMarcar={() => setAbierto({ cobro: c, accion: "marcar" })}
              onDeshacer={() => setAbierto({ cobro: c, accion: "deshacer" })}
              onBaja={otrasQueCobran(c, lista).length > 0 ? () => setAbierto({ cobro: c, accion: "baja" }) : undefined}
            />
          ))}
        </ul>
      )}
      {abierto?.accion === "deshacer" && <DeshacerNoCobrarDialog cobro={abierto.cobro} onClose={() => setAbierto(null)} />}
      {abierto?.accion === "marcar" && <NoCobrarDialog cobro={abierto.cobro} onClose={() => setAbierto(null)} />}
      {abierto?.accion === "baja" && (
        <BajaDuplicadaDialog cobro={abierto.cobro} siguen={otrasQueCobran(abierto.cobro, lista ?? [])} onClose={() => setAbierto(null)} />
      )}
    </Seccion>
  );
}

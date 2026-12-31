"use client";

import { useState } from "react";
import { formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { useCobrosFlow } from "@/hooks/useSuperadminData";
import { diaCorto } from "@/lib/superadmin/fechas";
import type { CobroFlow, CobroSaltado } from "@/lib/superadmin/types";
import { DeshacerNoCobrarDialog, NoCobrarDialog } from "./acciones/NoCobrarDialog";
import { Seccion } from "./fichaUi";
import { FranjaFuente, Pastilla } from "./ui";

// «Cobros de Flow» de la ficha (29-dic-2026): todas las suscripciones de Flow del dueño, con o sin empresa, con su
// próximo cobro y el botón «No cobrar el próximo mes» de cada una. Si el dueño tiene varias, sale una fila por cada una.

const BOTON =
  "whitespace-nowrap rounded-lg border border-pc-border px-2.5 py-1 text-[12px] font-semibold outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary";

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

function FilaCobro({ cobro, onMarcar, onDeshacer }: { cobro: CobroFlow; onMarcar: () => void; onDeshacer: () => void }) {
  const estado = estadoNoCobrar(cobro.skip);
  const programado = cobro.skip?.status === "SCHEDULED";
  return (
    <li className="space-y-1.5 rounded-lg border border-pc-border-soft px-3 py-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="min-w-0">
          <span className="block font-semibold text-pc-text">{cobro.planName ?? "Suscripción de Flow"}</span>
          <span className="block break-all text-[11.5px] tabular-nums text-pc-text-muted">{cobro.flowSubscriptionId ?? "Sin id de Flow"}</span>
        </span>
        {estado && <Pastilla tono={estado.tono}>{estado.texto}</Pastilla>}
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
      </div>
    </li>
  );
}

/** Las suscripciones de Flow del dueño (`admin/clients/{userId}/flow-charges`). */
export function CobrosFlowFicha({ userId }: { userId: string }) {
  const consulta = useCobrosFlow(userId);
  const [abierto, setAbierto] = useState<{ cobro: CobroFlow; deshacer: boolean } | null>(null);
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
              onMarcar={() => setAbierto({ cobro: c, deshacer: false })}
              onDeshacer={() => setAbierto({ cobro: c, deshacer: true })}
            />
          ))}
        </ul>
      )}
      {abierto &&
        (abierto.deshacer ? (
          <DeshacerNoCobrarDialog cobro={abierto.cobro} onClose={() => setAbierto(null)} />
        ) : (
          <NoCobrarDialog cobro={abierto.cobro} onClose={() => setAbierto(null)} />
        ))}
    </Seccion>
  );
}

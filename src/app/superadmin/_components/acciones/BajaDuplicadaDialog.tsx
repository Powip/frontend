"use client";

import { useState } from "react";
import { diaCorto } from "@/lib/superadmin/fechas";
import type { CobroFlow } from "@/lib/superadmin/types";
import { darDeBajaDuplicada } from "@/services/superadminActions";
import { Botones, CamposAccion, DialogoAccion, ErrorAccion, IdsDeFlow, Motivo, Nota } from "./ui";
import { useAccion } from "./useAccion";

// «Dar de baja solo esta» (31-dic-2026): el dueño tiene dos suscripciones de Flow que cobran (una duplicada). Se cancela en
// Flow SOLO esta, al fin de su período pagado; la otra sigue cobrando y da el acceso y los add-ons. El cliente no queda
// como que se va. Flow no reactiva una suscripción cancelada: no se puede deshacer.

const nombre = (cobro: CobroFlow) =>
  [cobro.planName ?? "Suscripción de Flow", cobro.flowSubscriptionId ?? "sin id de Flow"].join(" · ");

/** Lo que dice el diálogo antes de confirmar: cuál se da de baja y cuál sigue cobrando. */
export function textoBajaDuplicada(cobro: CobroFlow, siguen: CobroFlow[]): string[] {
  const hasta = cobro.endDate ? ` hasta el ${diaCorto(cobro.endDate, true)}` : "";
  const otra = siguen.map(nombre).join(" y ") || "la otra suscripción de Flow";
  return [
    `Se da de baja: ${nombre(cobro)}. Flow no la vuelve a cobrar; lo ya pagado vale${hasta}`,
    `Sigue cobrando: ${otra}`,
    "El acceso, el Courier y los RUC siguen con la que queda",
    "El cliente no queda como que se va",
  ];
}

export function BajaDuplicadaDialog({ cobro, siguen, onClose }: { cobro: CobroFlow; siguen: CobroFlow[]; onClose: () => void }) {
  const [motivo, setMotivo] = useState("");
  const { ejecutar, guardando, error, incierto, revisionFlow, sinReintento } = useAccion(
    (requestId) => darDeBajaDuplicada(cobro.subscriptionId, { requestId, reason: motivo.trim() }),
    () => `Listo: ${cobro.flowSubscriptionId ?? "la suscripción"} no se vuelve a cobrar`,
    undefined,
    "baja",
  );

  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };

  const sinConfirmar = !!revisionFlow || sinReintento;
  return (
    <DialogoAccion titulo="Dar de baja solo esta suscripción de Flow" descripcion={nombre(cobro)} guardando={guardando} onClose={onClose}>
      <ul className="list-inside list-disc space-y-0.5 font-semibold text-pc-text">
        {textoBajaDuplicada(cobro, siguen).map((linea) => (
          <li key={linea}>{linea}</li>
        ))}
      </ul>
      <CamposAccion bloqueado={incierto || sinReintento || guardando}>
        <Motivo id="baja-duplicada-motivo" value={motivo} onChange={setMotivo} />
      </CamposAccion>
      <Nota tono="warn">No se puede deshacer: Flow no reactiva una suscripción cancelada.</Nota>
      <ErrorAccion error={error} />
      <IdsDeFlow revision={revisionFlow} />
      <Botones
        onClose={onClose}
        onConfirm={sinConfirmar ? undefined : () => void confirmar()}
        guardando={guardando}
        deshabilitado={!motivo.trim()}
        confirmar="Dar de baja esta"
        peligro
      />
    </DialogoAccion>
  );
}

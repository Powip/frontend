"use client";

import { useState } from "react";
import { formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { diaCorto } from "@/lib/superadmin/fechas";
import type { CobroFlow } from "@/lib/superadmin/types";
import { deshacerNoCobrar, noCobrarProximoMes, previsualizarNoCobrar } from "@/services/superadminActions";
import { Botones, CamposAccion, DialogoAccion, ErrorAccion, IdsDeFlow, Motivo, Nota } from "./ui";
import { useAccion } from "./useAccion";
import { EstadoVistaPrevia, useVistaPrevia } from "./useVistaPrevia";

// «No cobrar el próximo mes» (29-dic-2026): pone en Flow un cupón 100 % de un solo uso. El próximo cobro sale en 0: no
// hay comprobante, no va a SUNAT y no cuenta como ingreso; el período avanza como pagado y el cobro siguiente es normal.
// La fecha y el monto los lee el backend de Flow (vista previa); el panel no calcula nada.

const quien = (cobro: CobroFlow) =>
  [cobro.planName ?? "Suscripción de Flow", cobro.flowSubscriptionId].filter(Boolean).join(" · ");

/** Lo que dice el diálogo antes de confirmar: qué cobro se salta y qué pasa con el acceso. */
export function textoNoCobrar(fecha: string | null, monto: number | null): string[] {
  const cuando = fecha ? `el ${diaCorto(fecha, true)}` : "en el próximo cobro";
  const cuanto = monto != null && monto > 0 ? `${formatSolesDecimales(monto)} ` : "";
  return [
    `Flow no le cobra ${cuanto}${cuando}`.replace(/\s+/g, " "),
    "Sigue con acceso: el período avanza como si hubiera pagado",
    "No se emite comprobante, no va a SUNAT y no cuenta como ingreso",
    "El cobro del mes siguiente es normal",
  ];
}

export function NoCobrarDialog({ cobro, onClose }: { cobro: CobroFlow; onClose: () => void }) {
  const vista = useVistaPrevia({
    clave: ["no-cobrar", cobro.subscriptionId],
    cuerpo: null,
    pedir: (_cuerpo, signal) => previsualizarNoCobrar(cobro.subscriptionId, signal),
    habilitada: true,
  });
  const previa = vista.vigente;
  const [motivo, setMotivo] = useState("");
  const { ejecutar, guardando, error, incierto, revisionFlow, sinReintento } = useAccion(
    (requestId) => noCobrarProximoMes(cobro.subscriptionId, { requestId, reason: motivo.trim() }),
    (r) => (r.skip?.chargeDate ? `Listo: no se cobrará el ${diaCorto(r.skip.chargeDate, true)}` : "Listo: no se cobrará el próximo mes"),
    undefined,
    "nocobrar",
  );

  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };

  // Otro descuento en Flow (que no es de un intento anterior de este botón): el backend lo rechaza, no se ofrece.
  const otroDescuento = !!previa && previa.flowDiscount && !previa.ownCoupon;
  const sinConfirmar = !!revisionFlow || sinReintento;
  const fecha = previa?.chargeDate ?? cobro.nextChargeDate;
  const monto = previa?.amount ?? cobro.nextAmount;
  return (
    <DialogoAccion titulo="No cobrar el próximo mes" descripcion={quien(cobro)} guardando={guardando} onClose={onClose}>
      {vista.calculando ? (
        <EstadoVistaPrevia vista={vista} />
      ) : (
        <ul className="list-inside list-disc space-y-0.5 font-semibold text-pc-text">
          {textoNoCobrar(fecha, monto).map((linea) => (
            <li key={linea}>{linea}</li>
          ))}
        </ul>
      )}
      {vista.fallo && <EstadoVistaPrevia vista={vista} />}
      {previa?.dateMismatch && (
        <Nota tono="warn">
          {`Flow dice que cobra el ${diaCorto(previa.chargeDate, true)}; en Powip figura el ${diaCorto(previa.localChargeDate, true)}. Se salta el de Flow.`}
        </Nota>
      )}
      {otroDescuento && (
        <Nota tono="warn">Flow ya tiene otro descuento en esta suscripción. Revisalo en Flow antes de marcar este mes.</Nota>
      )}
      {previa?.ownCoupon && <Nota>Flow ya tiene el cupón de un intento anterior: al confirmar se registra sin crear otro.</Nota>}
      <CamposAccion bloqueado={incierto || sinReintento || guardando}>
        <Motivo id="no-cobrar-motivo" value={motivo} onChange={setMotivo} />
      </CamposAccion>
      <Nota>Se puede deshacer hasta el día anterior al cobro.</Nota>
      <ErrorAccion error={error} />
      <IdsDeFlow revision={revisionFlow} />
      <Botones
        onClose={onClose}
        onConfirm={sinConfirmar ? undefined : () => void confirmar()}
        guardando={guardando}
        deshabilitado={!motivo.trim() || otroDescuento || vista.calculando}
        confirmar="No cobrar"
      />
    </DialogoAccion>
  );
}

/** Deshace el «no cobrar» antes del día del cobro: Flow vuelve a cobrar normal. */
export function DeshacerNoCobrarDialog({ cobro, onClose }: { cobro: CobroFlow; onClose: () => void }) {
  const [motivo, setMotivo] = useState("");
  const { ejecutar, guardando, error, incierto, revisionFlow, sinReintento } = useAccion(
    (requestId) => deshacerNoCobrar(cobro.subscriptionId, { requestId, reason: motivo.trim() }),
    () => "Deshecho: Flow cobra normal",
    undefined,
    "nocobrar",
  );

  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };

  const fecha = cobro.skip?.chargeDate ?? cobro.nextChargeDate;
  const monto = cobro.skip?.amount ?? cobro.nextAmount;
  const sinConfirmar = !!revisionFlow || sinReintento;
  return (
    <DialogoAccion titulo="Deshacer «no cobrar»" descripcion={quien(cobro)} guardando={guardando} onClose={onClose}>
      <p className="font-semibold text-pc-text">
        {`Flow vuelve a cobrar${monto ? ` ${formatSolesDecimales(monto)}` : ""}${fecha ? ` el ${diaCorto(fecha, true)}` : ""}.`}
      </p>
      <CamposAccion bloqueado={incierto || sinReintento || guardando}>
        <Motivo id="deshacer-no-cobrar-motivo" value={motivo} onChange={setMotivo} />
      </CamposAccion>
      <ErrorAccion error={error} />
      <IdsDeFlow revision={revisionFlow} />
      <Botones
        onClose={onClose}
        onConfirm={sinConfirmar ? undefined : () => void confirmar()}
        guardando={guardando}
        deshabilitado={!motivo.trim()}
        confirmar="Deshacer"
      />
    </DialogoAccion>
  );
}

"use client";

import { useState } from "react";
import { AVISO_MANUAL } from "@/lib/superadmin/acciones";
import { addDays, diaCorto, hoyLima } from "@/lib/superadmin/fechas";
import type { AdminClient } from "@/lib/superadmin/types";
import { extender } from "@/services/superadminActions";
import { Botones, Campo, CamposAccion, ConFlowCobrando, DialogoAccion, ErrorAccion, ESTILO_CAMPO, Motivo, Nota } from "./ui";
import { useAccion } from "./useAccion";

// FEAT-37 tanda 2 (E1) — correr el fin de una suscripción manual sin registrar un pago (compensación, acuerdo).

const MAX_DIAS = 92;

export function ExtenderDialog({ client, onClose, now }: { client: AdminClient; onClose: () => void; now?: Date }) {
  const hoy = hoyLima(now ?? new Date());
  const siguiente = client.endDate ? addDays(client.endDate, 1) : hoy;
  const min = siguiente > hoy ? siguiente : hoy;
  const max = addDays(hoy, MAX_DIAS);
  const [fecha, setFecha] = useState("");
  const [motivo, setMotivo] = useState("");

  const fechaValida = /^\d{4}-\d{2}-\d{2}$/.test(fecha) && fecha >= min && fecha <= max;
  const { ejecutar, guardando, error, incierto } = useAccion(
    (requestId) => extender(client.subscriptionId ?? "", { requestId, newEndDate: fecha, reason: motivo.trim() }),
    (r) => (r.endDate ? `Extendida hasta el ${diaCorto(r.endDate, true)}` : "Suscripción extendida"),
    client.gateway,
  );

  if (client.flowCharging) {
    return (
      <ConFlowCobrando
        titulo="Extender"
        cuando={client.flowCharging.nextChargeDate}
        queNo="No se extiende a mano."
        gateway={client.gateway}
        onClose={onClose}
      />
    );
  }

  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };

  return (
    <DialogoAccion
      titulo="Extender"
      descripcion={`Vencimiento actual: ${client.endDate ? diaCorto(client.endDate, true) : "sin fecha"}. No registra ningún pago.`}
      guardando={guardando}
      onClose={onClose}
    >
      <CamposAccion bloqueado={incierto}>
        <Campo id="extender-fecha" label="Nuevo fin">
          <input
            id="extender-fecha"
            type="date"
            value={fecha}
            min={min}
            max={max}
            onChange={(e) => setFecha(e.target.value)}
            className={ESTILO_CAMPO}
          />
        </Campo>
        {min > max ? (
          <Nota tono="warn">Ya está extendida al máximo: como mucho {MAX_DIAS} días después de hoy.</Nota>
        ) : (
          fecha && !fechaValida && <Nota tono="warn">{`Elegí una fecha entre el ${diaCorto(min, true)} y el ${diaCorto(max, true)}.`}</Nota>
        )}
        <Motivo id="extender-motivo" value={motivo} onChange={setMotivo} />
      </CamposAccion>
      <Nota>{AVISO_MANUAL}</Nota>
      <ErrorAccion error={error} />
      <Botones
        onClose={onClose}
        onConfirm={() => void confirmar()}
        guardando={guardando}
        deshabilitado={!fechaValida || !motivo.trim() || !client.subscriptionId}
      />
    </DialogoAccion>
  );
}

"use client";

import { useState } from "react";
import { diaCorto, hoyLima } from "@/lib/superadmin/fechas";
import type { AccessOverride } from "@/lib/superadmin/types";
import { eximir, quitarExencion } from "@/services/superadminActions";
import { Botones, Campo, CamposAccion, DialogoAccion, ErrorAccion, ESTILO_CAMPO, Motivo, Nota } from "./ui";
import { useAccion } from "./useAccion";

// FEAT-37 tanda 2 (E1) — exención de acceso desde el panel. Una nueva reemplaza la vigente (así se cambia la fecha).

export const TEXTO_EXENCION = "Entra aunque no pague. Cuenta como exenta en su plan, add-ons de cortesía y RUC sin tope";
export const AVISO_RUC = "Al vencer, el control de RUC (cada hora) apaga los RUC por encima del cupo pagado";

export function ExencionDialog({
  companyId,
  vigente,
  porConfiguracion = false,
  onClose,
  now,
}: {
  companyId: string;
  vigente: AccessOverride | null;
  /** Ya exenta por la configuración del servicio: la exención del panel la reemplaza cuando se saca de ahí. */
  porConfiguracion?: boolean;
  onClose: () => void;
  now?: Date;
}) {
  const hoy = hoyLima(now ?? new Date());
  const [conFecha, setConFecha] = useState(false);
  const [hasta, setHasta] = useState("");
  const [motivo, setMotivo] = useState("");

  const fechaValida = !conFecha || (/^\d{4}-\d{2}-\d{2}$/.test(hasta) && hasta >= hoy);
  const { ejecutar, guardando, error, incierto } = useAccion(
    (requestId) => eximir(companyId, { requestId, until: conFecha ? hasta : null, reason: motivo.trim() }),
    vigente ? "Exención cambiada" : "Empresa eximida",
  );

  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };

  return (
    <DialogoAccion
      titulo={vigente ? "Cambiar exención" : "Eximir"}
      descripcion={
        vigente
          ? `Reemplaza la vigente (${vigente.until ? `hasta el ${diaCorto(vigente.until, true)}` : "sin fecha"}).`
          : "La regla de acceso deja de aplicarse a esta empresa."
      }
      guardando={guardando}
      onClose={onClose}
    >
      <Nota>{TEXTO_EXENCION}</Nota>
      {porConfiguracion && (
        <Nota>Ya está exenta por la configuración del servicio. Esta exención sigue cuando se la saque de ahí.</Nota>
      )}
      <CamposAccion bloqueado={incierto}>
        <fieldset className="flex gap-4">
          <legend className="sr-only">Hasta cuándo</legend>
          <label className="flex items-center gap-2">
            <input type="radio" name="exencion-fin" checked={!conFecha} onChange={() => setConFecha(false)} />
            <span>Sin fecha</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="exencion-fin" checked={conFecha} onChange={() => setConFecha(true)} />
            <span>Hasta</span>
          </label>
        </fieldset>
        {conFecha && (
          <>
            <Campo id="exencion-hasta" label="Último día">
              <input
                id="exencion-hasta"
                type="date"
                value={hasta}
                min={hoy}
                onChange={(e) => setHasta(e.target.value)}
                className={ESTILO_CAMPO}
              />
            </Campo>
            <Nota tono="warn">{AVISO_RUC}</Nota>
          </>
        )}
        <Motivo id="exencion-motivo" value={motivo} onChange={setMotivo} />
      </CamposAccion>
      <ErrorAccion error={error} />
      <Botones onClose={onClose} onConfirm={() => void confirmar()} guardando={guardando} deshabilitado={!fechaValida || !motivo.trim()} />
    </DialogoAccion>
  );
}

export function QuitarExencionDialog({ companyId, onClose }: { companyId: string; onClose: () => void }) {
  const [motivo, setMotivo] = useState("");
  const { ejecutar, guardando, error, incierto } = useAccion(
    (requestId) => quitarExencion(companyId, { requestId, reason: motivo.trim() }),
    "Exención quitada",
  );
  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };
  return (
    <DialogoAccion
      titulo="Quitar exención"
      descripcion="Desde hoy se le aplica la regla de acceso como a cualquier cliente."
      guardando={guardando}
      onClose={onClose}
    >
      <Nota tono="warn">{AVISO_RUC}</Nota>
      <CamposAccion bloqueado={incierto}>
        <Motivo id="quitar-exencion-motivo" value={motivo} onChange={setMotivo} />
      </CamposAccion>
      <ErrorAccion error={error} />
      <Botones
        onClose={onClose}
        onConfirm={() => void confirmar()}
        guardando={guardando}
        deshabilitado={!motivo.trim()}
        confirmar="Quitar exención"
        peligro
      />
    </DialogoAccion>
  );
}

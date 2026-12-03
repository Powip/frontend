"use client";

import { useState } from "react";
import { levantarSuspension, suspender } from "@/services/superadminActions";
import { Botones, CamposAccion, DialogoAccion, ErrorAccion, Motivo, Nota } from "./ui";
import { useAccion } from "./useAccion";

// FEAT-37 tanda 2 (E1) — suspender una empresa (nadie de ella entra) o levantar la suspensión. No toca Flow.

export const TEXTO_SUSPENSION = "El dueño y su equipo dejan de entrar; Flow sigue cobrando";

export function SuspensionDialog({
  companyId,
  suspendida,
  onClose,
}: {
  companyId: string;
  suspendida: boolean;
  onClose: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const { ejecutar, guardando, error, incierto } = useAccion(
    (requestId) =>
      suspendida
        ? levantarSuspension(companyId, { requestId, reason: motivo.trim() })
        : suspender(companyId, { requestId, reason: motivo.trim() }),
    suspendida ? "Suspensión levantada" : "Empresa suspendida",
  );
  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };
  return (
    <DialogoAccion
      titulo={suspendida ? "Levantar suspensión" : "Suspender"}
      descripcion={suspendida ? "Vuelven a entrar con la regla de acceso de siempre." : "Corta el acceso de toda la empresa."}
      guardando={guardando}
      onClose={onClose}
    >
      {!suspendida && <Nota tono="warn">{TEXTO_SUSPENSION}</Nota>}
      <CamposAccion bloqueado={incierto}>
        <Motivo id="suspension-motivo" value={motivo} onChange={setMotivo} />
      </CamposAccion>
      <ErrorAccion error={error} />
      <Botones
        onClose={onClose}
        onConfirm={() => void confirmar()}
        guardando={guardando}
        deshabilitado={!motivo.trim()}
        confirmar={suspendida ? "Levantar suspensión" : "Suspender"}
        peligro={!suspendida}
      />
    </DialogoAccion>
  );
}

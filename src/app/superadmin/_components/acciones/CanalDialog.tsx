"use client";

import { useState } from "react";
import type { ChannelOption } from "@/lib/superadmin/types";
import { cambiarCanal } from "@/services/superadminUnitEconomics";
import { Botones, Campo, CamposAccion, DialogoAccion, ErrorAccion, ESTILO_CAMPO, Nota } from "./ui";
import { useAccion } from "./useAccion";

// FEAT-37 T4-1 — canal por el que llegó un cliente. Alimenta el CAC por canal de Unit Economics. El código de
// partner solo existe con el canal de referidos.

/** Código del canal que lleva código de partner (el mismo que usa ms-subscription). */
export const CANAL_CON_PARTNER = "REFERRAL_PARTNER";
const LARGO_CODIGO_PARTNER = 60;

export function CanalDialog({
  userId,
  actual,
  partnerCode,
  canales,
  onClose,
}: {
  userId: string;
  /** Canal vigente del cliente; null = sin canal. */
  actual: string | null;
  partnerCode: string | null;
  canales: ChannelOption[];
  onClose: () => void;
}) {
  const [canal, setCanal] = useState<string | null>(actual);
  const [codigo, setCodigo] = useState(partnerCode ?? "");

  const conPartner = canal === CANAL_CON_PARTNER;
  const codigoFinal = conPartner ? codigo.trim() || null : null;
  const hayCambio = canal !== null && (canal !== actual || codigoFinal !== (partnerCode?.trim() || null));

  const { ejecutar, guardando, error, incierto } = useAccion(
    (requestId) => cambiarCanal(userId, { requestId, channel: canal ?? "", partnerCode: codigoFinal }),
    "Canal guardado",
  );

  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };

  return (
    <DialogoAccion
      titulo="Canal de adquisición"
      descripcion="Por dónde llegó este cliente. Alimenta el CAC por canal de Unit Economics."
      guardando={guardando}
      onClose={onClose}
    >
      {canales.length === 0 ? (
        <Nota tono="warn">No llegó la lista de canales: cerrá y volvé a abrir la ficha.</Nota>
      ) : (
        <CamposAccion bloqueado={incierto}>
          <fieldset className="m-0 min-w-0 space-y-1.5 border-0 p-0">
            <legend className="mb-1 block font-medium">Canal</legend>
            {canales.map((c) => (
              <label key={c.code} className="flex items-center gap-2">
                <input type="radio" name="canal-adquisicion" checked={canal === c.code} onChange={() => setCanal(c.code)} />
                <span>{c.label}</span>
              </label>
            ))}
          </fieldset>
          {conPartner && (
            <Campo id="canal-partner" label="Código de partner (opcional)">
              <input
                id="canal-partner"
                type="text"
                maxLength={LARGO_CODIGO_PARTNER}
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                className={ESTILO_CAMPO}
              />
            </Campo>
          )}
        </CamposAccion>
      )}
      <ErrorAccion error={error} />
      <Botones onClose={onClose} onConfirm={() => void confirmar()} guardando={guardando} deshabilitado={!hayCambio} confirmar="Guardar" />
    </DialogoAccion>
  );
}

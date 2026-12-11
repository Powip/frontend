"use client";

import { useState } from "react";
import { formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { CANALES_AVISO, conceptoFactura } from "@/lib/superadmin/cobranza";
import type { AvisoCobro, CanalAviso, FacturaSaas } from "@/lib/superadmin/types";
import { anularFactura, marcarAvisado } from "@/services/superadminCobranza";
import { Botones, Campo, CamposAccion, DialogoAccion, ErrorAccion, Motivo, Nota } from "./ui";
import { useAccion } from "./useAccion";

// FEAT-37 T5-5 — las dos acciones de facturas y cobranza. Cada una lleva su requestId (nace al abrir el diálogo) y queda en
// el Historial: anular una factura (`INVOICE_VOIDED`, con el motivo) y «Marcar avisado» (`BILLING_REMINDER_MARKED`, con la
// nota). Los 409 del backend (pagada, anulada, emitida en SUNAT, facturas apagadas, ya marcado) se muestran con su texto.

/** Anula una factura pendiente o vencida. El motivo es obligatorio. */
export function AnularFacturaDialog({ factura, onClose }: { factura: FacturaSaas; onClose: () => void }) {
  const [motivo, setMotivo] = useState("");
  const { ejecutar, guardando, error, incierto } = useAccion(
    (requestId) => anularFactura(factura.id, { requestId, reason: motivo.trim() }),
    `Factura ${factura.number} anulada`,
    undefined,
    "cobranza",
  );
  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };
  return (
    <DialogoAccion
      titulo={`Anular ${factura.number}`}
      descripcion={`${conceptoFactura(factura.kind)} · ${formatSolesDecimales(factura.total)}`}
      guardando={guardando}
      onClose={onClose}
    >
      <Nota>
        La factura deja de contar en «Por cobrar». No cambia la suscripción, los pagos ni el acceso. Queda en el Historial con el
        motivo.
      </Nota>
      <CamposAccion bloqueado={incierto}>
        <Motivo id="anular-factura-motivo" value={motivo} onChange={setMotivo} />
      </CamposAccion>
      <ErrorAccion error={error} />
      <Botones
        onClose={onClose}
        onConfirm={() => void confirmar()}
        guardando={guardando}
        deshabilitado={!motivo.trim()}
        confirmar="Anular factura"
        peligro
      />
    </DialogoAccion>
  );
}

/** «Marcar avisado»: el aviso se dio a mano (WhatsApp, llamada u otro). La nota es opcional. */
export function MarcarAvisadoDialog({ aviso, nombre, onClose }: { aviso: AvisoCobro; nombre: string; onClose: () => void }) {
  const [canal, setCanal] = useState<CanalAviso>("WHATSAPP");
  const [nota, setNota] = useState("");
  const { ejecutar, guardando, error, incierto } = useAccion(
    (requestId) => marcarAvisado(aviso.id, { requestId, channel: canal, note: nota.trim() || null }),
    "Aviso marcado",
    undefined,
    "cobranza",
  );
  const confirmar = async () => {
    if (await ejecutar()) onClose();
  };
  return (
    <DialogoAccion
      titulo="Marcar avisado"
      descripcion={`${nombre} · ${aviso.kindText ?? aviso.kind}`}
      guardando={guardando}
      onClose={onClose}
    >
      <CamposAccion bloqueado={incierto}>
        <fieldset className="flex flex-wrap gap-4">
          <legend className="mb-1 font-medium">Por dónde avisaste</legend>
          {CANALES_AVISO.map((c) => (
            <label key={c.value} className="flex items-center gap-2">
              <input type="radio" name="aviso-canal" checked={canal === c.value} onChange={() => setCanal(c.value)} />
              <span>{c.label}</span>
            </label>
          ))}
        </fieldset>
        <Campo id="aviso-nota" label="Nota (opcional)">
          <textarea
            id="aviso-nota"
            rows={2}
            maxLength={500}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            className="w-full rounded-lg border border-pc-border bg-pc-card px-3 py-2 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-pc-primary"
          />
        </Campo>
      </CamposAccion>
      <Nota>El aviso pasa a «Avisado a mano» y ya no sale por correo. Queda en el Historial con la nota.</Nota>
      <ErrorAccion error={error} />
      <Botones onClose={onClose} onConfirm={() => void confirmar()} guardando={guardando} confirmar="Marcar avisado" />
    </DialogoAccion>
  );
}
